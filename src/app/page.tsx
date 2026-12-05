"use client";

import { ArrowUp, AudioLines, Eraser, Eye, FileUp, Hand, Highlighter, Type, LassoSelect, Loader2, Mic, MousePointer2, PenLine, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Board, type BoardHandle, type Mark, type Pt, type Tool } from "@/components/board";
import { type Change, diffStrokes, studentMarks } from "@/lib/changes";
import { filesToPictures, placePictures } from "@/lib/import";
import { newPage, type Page, undo as undoPage, withMarks } from "@/lib/pages";
import { createRecognizer, speak, stopSpeaking, unlockSpeech } from "@/lib/voice";
import type { TutorReply } from "./api/tutor/route";

type Phase = "idle" | "listening" | "thinking" | "speaking";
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
  // Every page has its own marks, undo, conversation and seen strokes. Stage 1 has one page; stage 3 adds
  // node pages. Async work (a tutor reply, an import) names the page it started on and lands there.
  const [start] = useState(() => newPage("main")); // a fixed id: random ones would differ between server and browser
  const [pages, setPages] = useState<Record<string, Page>>(() => ({ [start.id]: start }));
  const pagesRef = useRef(pages);
  const currentId = start.id;
  const page = pages[currentId];
  const current = () => pagesRef.current[currentId];
  const updatePage = (id: string, fn: (p: Page) => Page) => {
    const p = pagesRef.current[id];
    if (!p) return;
    pagesRef.current = { ...pagesRef.current, [id]: fn(p) };
    setPages(pagesRef.current);
  };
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
  const recognizer = useRef<ReturnType<typeof createRecognizer>>(null);
  const heard = useRef("");
  const [pending, setPending] = useState<Change | null>(null);

  const [started, setStarted] = useState(false);
  const commit = (next: Mark[]) => updatePage(currentId, (p) => withMarks(p, next));
  const undo = () => updatePage(currentId, undoPage);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement).closest("input, textarea")) return; // text boxes undo their own typing
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- undo only reads refs

  async function addFiles(files: File[]) {
    if (!files.length) return;
    setError("");
    setImporting(true);
    const id = currentId;
    try {
      const area = board.current!.visible();
      const { pictures, notes } = await filesToPictures(files);
      if (pictures.length) updatePage(id, (p) => withMarks(p, [...p.marks, ...placePictures(pictures, area)]));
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
    const { seen, marks } = current();
    const change = diffStrokes(seen, marks);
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
  }, [page.marks]); // eslint-disable-line react-hooks/exhaustive-deps -- syncChange only reads refs

  async function ask(said: string) {
    unlockSpeech();
    stopSpeaking();
    setError("");
    setStarted(true);
    setPhase("thinking");
    setCaption(said ? { who: "you", text: said } : null);
    const id = currentId;
    try {
      await syncChange(); // include strokes from the last moments, before the settle timer fires
      const looked = studentMarks(current().marks);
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
          history: current().turns,
        }),
      });
      const data = (await res.json()) as TutorReply & { spend: Spend; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");

      setSpend(data.spend);
      updatePage(id, (p) => ({ ...p, seen: looked }));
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
      if (drawn.length) updatePage(id, (p) => withMarks(p, [...p.marks, ...drawn])); // no empty undo step when the tutor only talks
      updatePage(id, (p) => ({
        ...p,
        turns: [
          ...p.turns,
          { role: "user", content: `${lasso ? "(about the part I circled) " : ""}${said || "(asked you to look)"}` },
          { role: "assistant", content: data.say },
        ],
      }));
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
        marks={page.marks}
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


      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-end gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] max-sm:pt-16">
        {spend && (
          <p
            className="neu pointer-events-auto rounded-full px-4 py-2 text-xs text-graphite-soft tabular-nums"
            title={`Model: ${spend.model}. Budget resets when the server restarts.`}
          >
            Last reply ${spend.turnUsd.toFixed(3)} · ${spend.spentUsd.toFixed(2)} of ${spend.capUsd.toFixed(2)} demo budget
          </p>
        )}
      </header>

      <nav
        aria-label="Tools"
        className="neu absolute left-4 top-1/2 flex max-h-[calc(100dvh-10rem)] -translate-y-1/2 flex-col gap-1 overflow-y-auto rounded-3xl p-1.5 text-graphite"
      >
        <ToolButton label="Select" active={tool === "select"} onClick={() => setTool("select")}>
          <MousePointer2 />
        </ToolButton>
        <ToolButton label="Pen" active={tool === "pen"} onClick={() => setTool("pen")}>
          <PenLine />
        </ToolButton>
        <ToolButton label="Highlighter" active={tool === "highlighter"} onClick={() => setTool("highlighter")}>
          <Highlighter />
        </ToolButton>
        <ToolButton label="Text" active={tool === "text"} onClick={() => setTool("text")}>
          <Type />
        </ToolButton>
        <ToolButton label="Eraser" active={tool === "eraser"} onClick={() => setTool("eraser")}>
          <Eraser />
        </ToolButton>
        <ToolButton label="Lasso a part to ask about" active={tool === "lasso"} onClick={() => setTool("lasso")}>
          <LassoSelect />
        </ToolButton>
        <ToolButton label="Move around" active={tool === "hand"} onClick={() => setTool("hand")}>
          <Hand />
        </ToolButton>
        <Divider />
        <ToolButton label="Check my page" onClick={() => void ask("")} disabled={phase === "thinking"}>
          <Eye />
        </ToolButton>
        <Divider />
        <ToolButton label="Undo" onClick={undo} disabled={!page.past.length}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Clear page" onClick={() => commit([])} disabled={!page.marks.length}>
          <Trash2 />
        </ToolButton>
      </nav>

      <div className="neu absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1 text-graphite">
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
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <p aria-live="polite" className="flex items-center gap-2 text-sm font-bold text-graphite-soft empty:hidden">
          {phase !== "idle" && <span className="size-2 rounded-full bg-primary" />}
          {STATUS[phase] ||
            (importing ? "Adding files" : pending && <span className="tabular-nums">{pendingLabel(pending)}</span>)}
        </p>
        <div className="flex w-full max-w-2xl flex-col gap-2">
          {error ? (
            <p role="alert" className="neu pointer-events-auto rounded-2xl px-5 py-3 text-center text-alert">
              {error}
            </p>
          ) : (
            caption && (
              <p
                className={
                  caption.pinned
                    ? "sr-only"
                    : `neu pointer-events-auto rounded-2xl px-5 py-3 text-center text-lg leading-snug text-pretty ${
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
          <form
            className="neu pointer-events-auto flex items-center gap-2 rounded-full p-1.5 outline-primary focus-within:outline-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim() && phase !== "thinking") {
                void ask(typed.trim());
                setTyped("");
              }
            }}
          >
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label={started ? "Type a reply" : "Type a question"}
              placeholder={
                started ? "Type a reply" : canListen ? "Or type a question" : "Voice isn't supported in this browser. Type a question"
              }
              className="neu-in h-12 min-w-0 flex-1 rounded-full px-5 text-base text-graphite placeholder:text-graphite-soft focus-visible:outline-none"
            />
            <button
              type="button"
              onClick={toggleMic}
              disabled={phase === "thinking" || !canListen}
              aria-label={
                phase === "listening" ? "Stop and send" : phase === "speaking" ? "Interrupt and talk" : "Talk to the tutor"
              }
              aria-pressed={phase === "listening"}
              className="relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-on-primary neu-sm transition-[transform,background-color] duration-150 ease-out hover:bg-primary-deep active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {phase === "listening" && <span className="listening-ring absolute inset-0 rounded-full border-2 border-primary" />}
              {phase === "thinking" ? (
                <Loader2 className="size-6 animate-spin motion-reduce:animate-none" />
              ) : phase === "speaking" ? (
                <AudioLines className="size-6" />
              ) : (
                <Mic className="size-6" />
              )}
            </button>
          </form>
        </div>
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
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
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
      className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl transition-colors duration-150 ease-out [&_svg]:size-5 ${
        active ? "neu-in text-primary" : "hover:text-primary"
      } disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <hr className="mx-2 border-graphite/10" />;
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
      className="neu flex w-[min(22rem,calc(100vw-2rem))] items-center gap-1 rounded-2xl p-1.5 outline-primary focus-within:outline-2"
    >
      <input
        autoFocus
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        disabled={busy}
        aria-label="Your question about the circled part"
        placeholder="Ask about this part"
        className="neu-in h-11 min-w-0 flex-1 rounded-xl px-3 text-base text-graphite placeholder:text-graphite-soft focus-visible:outline-none"
      />
      {canListen && (
        <button
          type="button"
          onClick={onMic}
          disabled={busy}
          aria-label={listening ? "Stop and send" : "Ask out loud"}
          aria-pressed={listening}
          className={`${iconButton} ${listening ? "bg-primary text-on-primary" : "text-graphite-soft hover:bg-graphite/5"}`}
        >
          <Mic />
        </button>
      )}
      <button
        type="submit"
        disabled={busy || !question.trim()}
        aria-label="Ask"
        className={`${iconButton} bg-primary text-on-primary hover:bg-primary-deep`}
      >
        {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ArrowUp />}
      </button>
      <button type="button" onClick={onClose} aria-label="Cancel" className={`${iconButton} text-graphite-soft hover:bg-graphite/5`}>
        <X />
      </button>
    </form>
  );
}
