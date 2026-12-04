"use client";

import { ArrowUp, AudioLines, Eraser, Eye, FileUp, Hand, LassoSelect, Loader2, Mic, PenLine, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Board, type BoardHandle, type Mark, type Pt, type Tool } from "@/components/board";
import { type Change, diffStrokes, studentMarks } from "@/lib/changes";
import { filesToPictures, placePictures } from "@/lib/import";
import { createRecognizer, speak, stopSpeaking, unlockSpeech } from "@/lib/voice";
import type { TutorReply } from "./api/tutor/route";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Turn = { role: "user" | "assistant"; content: string };
type Spend = { turnUsd: number; spentUsd: number; capUsd: number; model: string };
// Post the change once the pen has rested this long, so a word in progress is not posted letter by letter.
const SETTLE_MS = 1500;

const STATUS: Record<Phase, string> = {
  idle: "",
  listening: "Listening",
  thinking: "Looking at your page",
  speaking: "Speaking",
};

export default function Home() {
  const board = useRef<BoardHandle>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [past, setPast] = useState<Mark[][]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [phase, setPhase] = useState<Phase>("idle");
  // pinned: the reply is also shown in a note beside the writing, so the bottom caption is for screen readers only.
  const [caption, setCaption] = useState<{ who: "you" | "tutor"; text: string; pinned?: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [spend, setSpend] = useState<Spend | null>(null);
  const [canListen, setCanListen] = useState(true);
  const [lasso, setLasso] = useState<Pt[] | null>(null);
  const history = useRef<Turn[]>([]);
  const recognizer = useRef<ReturnType<typeof createRecognizer>>(null);
  const heard = useRef("");
  const seen = useRef(new Map<string, Mark>()); // student strokes the tutor has already been sent
  const [pending, setPending] = useState<Change | null>(null);

  const marksRef = useRef<Mark[]>([]);
  const [started, setStarted] = useState(false);
  const commit = (next: Mark[]) => {
    const prev = marksRef.current;
    setPast((p) => [...p.slice(-50), prev]);
    marksRef.current = next;
    setMarks(next);
  };
  const undo = () => {
    if (!past.length) return;
    marksRef.current = past[past.length - 1];
    setMarks(marksRef.current);
    setPast((p) => p.slice(0, -1));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement).closest("input, textarea")) return; // text boxes undo their own typing
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [past]); // eslint-disable-line react-hooks/exhaustive-deps -- undo only reads past and refs

  async function addFiles(files: File[]) {
    if (!files.length) return;
    setError("");
    setImporting(true);
    try {
      const { pictures, notes } = await filesToPictures(files);
      if (pictures.length) commit([...marksRef.current, ...placePictures(pictures, board.current!.visible())]);
      if (notes.length) setError(notes.join(" "));
    } finally {
      setImporting(false);
    }
  }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return; // plain text: leave it to whatever text box is focused
      e.preventDefault();
      void addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- addFiles only uses refs and state setters

  // Sends the server everything changed since the tutor last looked (or null). Free: no model call.
  async function syncChange() {
    const change = diffStrokes(seen.current, marksRef.current);
    setPending(change);
    // A failed post loses nothing: the change is recomputed from the strokes on the next sync.
    await fetch("/api/changes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ change }),
    }).catch(() => {});
  }
  useEffect(() => {
    const t = setTimeout(() => void syncChange(), SETTLE_MS);
    return () => clearTimeout(t);
  }, [marks]);

  async function ask(said: string) {
    unlockSpeech();
    stopSpeaking();
    setError("");
    setStarted(true);
    setPhase("thinking");
    setCaption(said ? { who: "you", text: said } : null);
    try {
      await syncChange(); // include strokes from the last moments, before the settle timer fires
      const looked = studentMarks(marksRef.current);
      const snap = await board.current!.snapshot(lasso);
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          said,
          image: snap.image,
          focus: snap.focus,
          width: snap.width,
          height: snap.height,
          view: snap.view,
          history: history.current,
        }),
      });
      const data = (await res.json()) as TutorReply & { spend: Spend; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");

      setSpend(data.spend);
      seen.current = looked;
      void syncChange(); // the tutor has seen them: clears the change, keeping strokes drawn while it was thinking
      const drawn: Mark[] = data.draw.map((d, i) => ({
        id: crypto.randomUUID(),
        by: "tutor",
        kind: d.kind,
        pts: d.points.map(snap.toWorld),
        text: d.text,
        delay: i * 110,
        s: snap.unit,
      }));
      if (data.about) {
        const at = snap.toWorld(data.about);
        drawn.push({ id: crypto.randomUUID(), by: "tutor", kind: "note", pts: [at], text: data.say, delay: 0, s: snap.unit });
      }
      if (drawn.length) commit([...marksRef.current, ...drawn]); // no empty undo step when the tutor only talks
      history.current = [
        ...history.current,
        { role: "user" as const, content: `${lasso ? "(about the part I circled) " : ""}${said || "(asked you to look)"}` },
        { role: "assistant" as const, content: data.say },
      ].slice(-8);
      setLasso(null);
      setCaption({ who: "tutor", text: data.say, pinned: !!data.about });
      setPhase("speaking");
      speak(data.say, () => setPhase((p) => (p === "speaking" ? "idle" : p)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  function toggleMic() {
    unlockSpeech();
    if (phase === "listening") return recognizer.current?.stop();
    if (phase === "thinking") return;
    stopSpeaking();
    heard.current = "";
    const r = createRecognizer(
      (text) => {
        heard.current = text;
        setCaption({ who: "you", text });
      },
      (err) => {
        const said = heard.current.trim();
        if (said) return void ask(said);
        setPhase("idle");
        if (err === "not-allowed") setError("Microphone access is blocked. Allow it in the browser's site settings.");
        else if (err && err !== "no-speech" && err !== "aborted") setError(`Couldn't hear you (${err}). Try again or type below.`);
      },
    );
    if (!r) return setCanListen(false);
    recognizer.current = r;
    setError("");
    setCaption(null);
    setPhase("listening");
    r.start();
  }

  const empty = marks.length === 0 && !started && phase === "idle";

  return (
    <main
      className="fixed inset-0 overflow-hidden bg-paper"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void addFiles([...e.dataTransfer.files]);
      }}
    >
      <Board
        ref={board}
        marks={marks}
        tool={tool}
        onCommit={commit}
        lasso={lasso}
        onLasso={setLasso}
        popover={
          <LassoAsk
            busy={phase === "thinking"}
            listening={phase === "listening"}
            canListen={canListen}
            onAsk={(q) => void ask(q)}
            onMic={toggleMic}
            onClose={() => setLasso(null)}
          />
        }
      />

      {empty && (
        <div className="pointer-events-none absolute inset-x-6 top-[30%] text-center text-tutor">
          <p className="font-hand text-4xl text-balance sm:text-5xl">What do you want to learn?</p>
          <p className="mx-auto mt-4 max-w-md text-lg text-graphite-soft text-pretty">
            Tap the mic and say it. Write on the page any time; I can see what you write.
          </p>
        </div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-[max(1rem,env(safe-area-inset-top))] px-5">
        <p aria-live="polite" className="flex h-9 items-center gap-2 text-sm font-bold text-graphite-soft">
          {phase !== "idle" && <span className="size-2 rounded-full bg-tutor" />}
          {STATUS[phase] ||
            (importing ? "Adding files" : pending && <span className="tabular-nums">{pendingLabel(pending)}</span>)}
        </p>
        {spend && (
          <p
            className="rounded-full bg-paper-hi/90 px-3 py-1.5 text-xs text-graphite-soft tabular-nums shadow-[0_1px_3px_rgb(27_34_30/0.15)]"
            title={`Model: ${spend.model}. Budget resets when the server restarts.`}
          >
            Last reply ${spend.turnUsd.toFixed(3)} · ${spend.spentUsd.toFixed(2)} of ${spend.capUsd.toFixed(2)} demo budget
          </p>
        )}
      </header>

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex w-full max-w-2xl flex-col gap-2">
          {error ? (
            <p role="alert" className="rounded-2xl bg-paper-hi px-5 py-3 text-center text-alert shadow-float">
              {error}
            </p>
          ) : (
            caption && (
              <p
                className={
                  caption.pinned
                    ? "sr-only"
                    : `rounded-2xl bg-paper-hi/95 px-5 py-3 text-center text-lg leading-snug text-pretty shadow-float ${
                        caption.who === "tutor" ? "text-tutor" : "text-graphite"
                      }`
                }
              >
                <span className="sr-only">{caption.who === "tutor" ? "Tutor: " : "You: "}</span>
                {caption.who === "you" && <span className="mr-2 text-graphite-soft">You</span>}
                {caption.text}
              </p>
            )
          )}
          {(phase === "idle" || phase === "speaking") && !lasso && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim()) void ask(typed.trim());
                setTyped("");
              }}
            >
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                aria-label={started ? "Type a reply" : "Type a question"}
                placeholder={
                  started ? "Type a reply" : canListen ? "Or type a question" : "Voice isn't supported in this browser. Type a question"
                }
                className="h-12 w-full rounded-2xl bg-paper-hi/95 px-5 text-base text-graphite shadow-float placeholder:text-graphite-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tutor"
              />
            </form>
          )}
        </div>

        <nav
          aria-label="Tools"
          className="flex items-center gap-1 rounded-full bg-dock p-1.5 text-dock-fg shadow-float sm:gap-1.5 sm:p-2"
        >
          <ToolButton label="Pen" active={tool === "pen"} onClick={() => setTool("pen")}>
            <PenLine />
          </ToolButton>
          <ToolButton label="Eraser" active={tool === "eraser"} onClick={() => setTool("eraser")}>
            <Eraser />
          </ToolButton>
          <ToolButton label="Lasso a part to ask about" active={tool === "lasso"} onClick={() => setTool("lasso")}>
            <LassoSelect />
          </ToolButton>
          <ToolButton label="Move around" active={tool === "hand"} onClick={() => setTool("hand")} className="max-sm:hidden">
            <Hand />
          </ToolButton>
          <ToolButton
            label="Add images or PDFs. You can also paste or drop them on the page"
            onClick={() => fileInput.current!.click()}
            disabled={importing}
          >
            <FileUp />
          </ToolButton>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => {
              void addFiles([...(e.target.files ?? [])]);
              e.target.value = ""; // so choosing the same file again still fires
            }}
          />

          <button
            type="button"
            onClick={toggleMic}
            disabled={phase === "thinking" || !canListen}
            aria-label={
              phase === "listening" ? "Stop and send" : phase === "speaking" ? "Interrupt and talk" : "Talk to the tutor"
            }
            aria-pressed={phase === "listening"}
            className="relative mx-1.5 grid size-16 cursor-pointer place-items-center rounded-full bg-tutor text-white transition-[transform,background-color] duration-150 ease-out hover:bg-tutor-deep active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 sm:mx-2"
          >
            {phase === "listening" && <span className="listening-ring absolute inset-0 rounded-full border-2 border-tutor" />}
            {phase === "thinking" ? (
              <Loader2 className="size-7 animate-spin motion-reduce:animate-none" />
            ) : phase === "speaking" ? (
              <AudioLines className="size-7" />
            ) : (
              <Mic className="size-7" />
            )}
          </button>

          <ToolButton label="Check my page" onClick={() => void ask("")} disabled={phase === "thinking"}>
            <Eye />
          </ToolButton>
          <ToolButton label="Undo" onClick={undo} disabled={!past.length}>
            <Undo2 />
          </ToolButton>
          <ToolButton label="Clear page" onClick={() => commit([])} disabled={!marks.length} className="max-sm:hidden">
            <Trash2 />
          </ToolButton>
        </nav>
      </div>
    </main>
  );
}

// "2 new strokes, 1 erased · sent with your next question", leaving out whichever count is zero.
function pendingLabel({ added, erased }: Change) {
  const noun = (n: number) => (n === 1 ? "stroke" : "strokes");
  const parts = [];
  if (added.length) parts.push(`${added.length} new ${noun(added.length)}`);
  if (erased.length) parts.push(`${erased.length} ${added.length ? "" : `${noun(erased.length)} `}erased`);
  return `${parts.join(", ")} · sent with your next question`;
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  className = "",
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`grid size-11 cursor-pointer place-items-center rounded-full transition-colors duration-150 ease-out sm:size-12 [&_svg]:size-5 ${
        active ? "bg-paper text-graphite" : "hover:bg-white/10"
      } disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${className}`}
    >
      {children}
    </button>
  );
}

function LassoAsk({
  busy,
  listening,
  canListen,
  onAsk,
  onMic,
  onClose,
}: {
  busy: boolean;
  listening: boolean;
  canListen: boolean;
  onAsk: (question: string) => void;
  onMic: () => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState("");
  const iconButton =
    "grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-5";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (question.trim()) onAsk(question.trim());
      }}
      className="flex w-[min(22rem,calc(100vw-2rem))] items-center gap-1 rounded-2xl bg-paper-hi p-1.5 shadow-float outline-tutor focus-within:outline-2"
    >
      <input
        autoFocus
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        disabled={busy}
        aria-label="Your question about the circled part"
        placeholder="Ask about this part"
        className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-graphite placeholder:text-graphite-soft focus-visible:outline-none"
      />
      {canListen && (
        <button
          type="button"
          onClick={onMic}
          disabled={busy}
          aria-label={listening ? "Stop and send" : "Ask out loud"}
          aria-pressed={listening}
          className={`${iconButton} ${listening ? "bg-tutor text-white" : "text-graphite-soft hover:bg-graphite/5"}`}
        >
          <Mic />
        </button>
      )}
      <button
        type="submit"
        disabled={busy || !question.trim()}
        aria-label="Ask"
        className={`${iconButton} bg-tutor text-white hover:bg-tutor-deep`}
      >
        {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ArrowUp />}
      </button>
      <button type="button" onClick={onClose} aria-label="Cancel" className={`${iconButton} text-graphite-soft hover:bg-graphite/5`}>
        <X />
      </button>
    </form>
  );
}
