"use client";

import { createClientUuid } from "@/lib/client-uuid";
import { ArrowUp, AudioLines, Files, Loader2, Mic, SquarePlus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board, type BoardHandle, SourceLinks } from "@/components/board";
import { Breadcrumb } from "@/components/breadcrumb";
import { type ContextCount, ContextRing, type Spend } from "@/components/context-ring";
import { FILE_DRAG, FilesPanel, PANEL_W, SLIDE } from "@/components/files-panel";
import { ToolBar, ToolButton } from "@/components/tool-bar";
import { diffStrokes, studentMarks } from "@/lib/changes";
import { placePictures, readFiles, type PdfResourceUrls } from "@/lib/import";
import type { Mark, Pt, Source, Tool } from "@/lib/marks";
import type { TreeNode } from "@/lib/tree-context";
import { ROOT, alive, loopStrokes, path, withNode } from "@/lib/nodes";
import { notesStale, writtenFrom } from "@/lib/notes";
import type { Picture } from "@/lib/page-pictures";
import { newFile, newPage, type Page, undo as undoPage, undoFile, withFileMarks, withFiles, withMarks } from "@/lib/pages";
import { recentTurns } from "@/lib/tutor-body";
import { createRecognizer, speak, stopSpeaking, unlockSpeech } from "@/lib/voice";
import type { TutorService } from "@/lib/tutor-service";

type Phase = "idle" | "listening" | "thinking" | "speaking";
// Post the change once the pen has rested this long, so a word in progress is not posted letter by letter.
const SETTLE_MS = 1500;

const STATUS: Record<Phase, string> = {
  idle: "",
  listening: "Listening",
  thinking: "Looking at your page",
  speaking: "Speaking",
};

export function StudyCanvas({ tutor, mobile = false, pdfResources }: {
  tutor: TutorService;
  mobile?: boolean;
  pdfResources?: PdfResourceUrls;
}) {
  const board = useRef<BoardHandle>(null);
  // Every page has its own marks, undo, conversation, seen strokes, files and view: the main page, and a page
  // per node. Async work (a tutor reply, an import) names the page it started on and lands there.
  // The main page's id is fixed: random ones would differ between server and browser.
  const [pages, setPages] = useState<Record<string, Page>>(() => ({ [ROOT]: newPage(ROOT) }));
  const pagesRef = useRef(pages);
  const [currentId, setCurrentId] = useState(ROOT);
  // Handlers registered once (keys, paste) read the current page from here.
  const currentRef = useRef(currentId);
  const page = pages[currentId];
  const current = () => pagesRef.current[currentRef.current];
  const updatePage = (id: string, fn: (p: Page) => Page) => {
    const p = pagesRef.current[id];
    if (!p) return;
    pagesRef.current = { ...pagesRef.current, [id]: fn(p) };
    setPages(pagesRef.current);
  };
  const [tool, setTool] = useState<Tool>("pen");
  // The Files column, and the file open in its window (on the current page). While a file is open, its
  // window has the keyboard's undo and the lasso is off.
  const [filesOpen, setFilesOpen] = useState(false);
  const [openFileId, setOpenFileId] = useState<string | null>(null);
  // A file only counts as open while the panel shows it: collapsed, the canvas has the keys and the lasso back.
  const openFile = filesOpen ? page.files.find((f) => f.id === openFileId) : undefined;
  const openRef = useRef<string | null>(null);
  useEffect(() => {
    openRef.current = openFile?.id ?? null;
  });
  const closeFile = useCallback(() => setOpenFileId(null), []);
  const openFileWindow = (id: string) => {
    setOpenFileId(id);
    setLasso(null);
    if (tool === "lasso") setTool("pen");
  };
  // Holding Space lassos: the tool before it comes back on release.
  const beforeSpace = useRef<Tool | null>(null);
  const toolRef = useRef(tool);
  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement).closest("input, textarea, [contenteditable]");
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e) || openRef.current) return;
      e.preventDefault(); // no page scroll, and no "click" on a focused button
      if (e.repeat || beforeSpace.current) return;
      beforeSpace.current = toolRef.current;
      setTool("lasso");
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !beforeSpace.current) return;
      e.preventDefault();
      setTool(openRef.current && beforeSpace.current === "lasso" ? "pen" : beforeSpace.current); // no lasso in a file window
      beforeSpace.current = null;
    };
    // Switching windows mid-hold would otherwise leave the lasso on.
    const blur = () => up(new KeyboardEvent("keyup", { code: "Space" }));
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const [phase, setPhase] = useState<Phase>("idle");
  // pinned: the reply is also shown in a note beside the writing, so the bottom caption is for screen readers only.
  const [caption, setCaption] = useState<{ who: "you" | "tutor"; text: string; pinned?: boolean; sources?: Source[] } | null>(null);
  const [importing, setImporting] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [spend, setSpend] = useState<Spend | null>(null);
  const [voiceAvailable, setCanListen] = useState(true);
  const canListen = tutor.mode === "web" && voiceAvailable;
  const [lasso, setLasso] = useState<Pt[] | null>(null);
  const recognizer = useRef<ReturnType<typeof createRecognizer>>(null);
  const heard = useRef("");
  const [count, setCount] = useState<ContextCount | null | "error">(null);
  const countSeq = useRef(0);

  const [started, setStarted] = useState(false);
  const commit = (next: Mark[]) => updatePage(currentRef.current, (p) => withMarks(p, next));
  // Undo (button or keys) acts on the open file window, otherwise on the page.
  const undo = () => {
    const file = openRef.current;
    updatePage(currentRef.current, (p) => (file ? undoFile(p, file) : undoPage(p)));
  };

  // Page notes, written by Claude in the background, are what the tutor on other pages knows about a page.
  // The snapshot is taken at once, so call this while the page is on screen.
  // The last whole-page picture of each page, for rewriting the notes of a page that isn't on screen (a reply
  // that lands after the student has moved on).
  const pictures = useRef<Record<string, Picture | null>>({});
  async function refreshNotes(id: string) {
    const p = pagesRef.current[id];
    if (tutor.mode === "mock" || !p || !notesStale(p)) return;
    const from = writtenFrom(p);
    try {
      let image: string | undefined;
      if (id === currentRef.current) {
        // The whole page, so notes and the tutor on other pages see all of it, not just what's on screen.
        const whole = board.current!.pagePicture();
        const view = board.current!.snapshot(null);
        const picture = await whole;
        pictures.current[id] = picture;
        void tutor.savePicture(id, picture).catch(() => {});
        image = picture?.image ?? (await view).image;
      } else {
        image = pictures.current[id]?.image; // off screen: the page as last seen, with the newer conversation
        if (!image) return; // never pictured: its next visit writes the notes
      }
      const notes = await tutor.writeNotes({
        image,
        title: p.parent ? (p.notes?.title ?? null) : null,
        parentTitle: p.parent ? (pagesRef.current[p.parent]?.notes?.title ?? null) : null,
        history: recentTurns(p.turns).slice(-40),
      });
      if (notes) updatePage(id, (q) => ({ ...q, notes, notesFor: from }));
    } catch {
      // Notes are a nicety: the next change or visit tries again.
    }
  }

  // Opens another page of the tree. The lasso, the open file and any reply on screen belong to the page left.
  function goTo(id: string) {
    if (id === currentRef.current || !pagesRef.current[id]) return;
    void refreshNotes(currentRef.current); // snapshots the page being left before it goes
    currentRef.current = id;
    setCurrentId(id);
    setLasso(null);
    setOpenFileId(null);
    setCaption(null);
    setError("");
    countSeq.current++; // a count still running belongs to the page left
    setCount(null);
  }
  // The pen strokes wholly inside the lasso become a node: a link to a new blank page under this one.
  const nodeIds = lasso ? loopStrokes(page.marks, lasso) : [];
  function makeNode() {
    if (!nodeIds.length) return;
    const id = createClientUuid();
    const parent = currentRef.current;
    // The node's title is its handwriting, read from a close-up of the loop.
    const titleRequest = { titleOnly: true, title: null, parentTitle: null, history: [] };
    const title = tutor.mode === "mock"
      ? tutor.writeNotes(titleRequest)
      : board.current!.snapshot(lasso).then((snap) => snap.focus ? tutor.writeNotes({ ...titleRequest, image: snap.focus }) : null);
    pagesRef.current = { ...pagesRef.current, [id]: newPage(id, parent) };
    commit(withNode(current().marks, nodeIds, id));
    setLasso(null);
    void title
      .then((notes) => notes && updatePage(id, (p) => ({ ...p, notes: { line: "", summary: "", ...p.notes, title: notes.title } })))
      .catch(() => {});
  }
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

  // Adds files to the page's list. Dropped from the computer onto the page (at), they are placed there too.
  async function addFiles(files: File[], at?: Pt) {
    if (!files.length) return;
    setError("");
    setImporting(true);
    const id = currentRef.current;
    const area = board.current!.visible();
    try {
      const read = await readFiles(files, pdfResources);
      const items = read.files.map((f) => newFile(f.name, f.pdf, f.pictures));
      if (items.length) updatePage(id, (p) => withFiles(p, items));
      if (items.length && at) {
        const placed = placePictures(items.flatMap((f) => f.pictures), at, area);
        updatePage(id, (p) => withMarks(p, [...p.marks, ...placed]));
      }
      if (read.notes.length) setError(read.notes.join(" "));
    } finally {
      setImporting(false);
    }
  }
  // A file dragged from the column onto the page: its clean pictures, without the file window's marks.
  function placeFile(fileId: string, at: Pt) {
    const file = current().files.find((f) => f.id === fileId);
    if (!file) return;
    commit([...current().marks, ...placePictures(file.pictures, at, board.current!.visible())]);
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
  }, [pdfResources]); // eslint-disable-line react-hooks/exhaustive-deps -- addFiles otherwise only uses refs and state setters

  // Sends the server everything changed on a page since the tutor last looked (or null). Free: no model call.
  async function syncChange(pageId = currentRef.current) {
    const p = pagesRef.current[pageId];
    if (!p || tutor.mode === "mock") return;
    const change = diffStrokes(p.seen, p.marks);
    // A failed post loses nothing: the change is recomputed from the strokes on the next sync.
    await tutor.syncChange(pageId, change).catch(() => {});
  }
  // The notes of every living page, for the tutor's view of the tree.
  const treeNow = (): TreeNode[] =>
    Object.values(pagesRef.current)
      .filter((p) => alive(pagesRef.current, p.id))
      .map((p) => ({
        id: p.id,
        parent: p.parent,
        title: p.notes?.title || (p.parent ? "Untitled node" : "Main"),
        line: p.notes?.line ?? "",
        summary: p.notes?.summary ?? "",
      }));
  // Counts what the next question would use, for the context ring. Free: no model call. Only the
  // latest count is kept, so a slow one can't overwrite a newer one.
  async function recount() {
    const seq = ++countSeq.current;
    // Everything is read from the page now on screen before any wait: the student may change page meanwhile.
    const pageId = currentRef.current;
    const history = recentTurns(current().turns);
    const tree = treeNow();
    try {
      const snap = await board.current!.snapshot(lasso);
      const data = await tutor.count({
        said: "",
        image: snap.image,
        focus: snap.focus,
        width: snap.width,
        height: snap.height,
        view: snap.view,
        history,
        pageId,
        tree,
      });
      if (seq === countSeq.current) setCount(data ?? "error");
    } catch {
      if (seq === countSeq.current) setCount("error");
    }
  }
  // Recount once the page settles, after each reply (turns change) and when a part is circled.
  useEffect(() => {
    if (tutor.mode === "mock") return;
    const t = setTimeout(() => void syncChange().then(recount), SETTLE_MS);
    return () => clearTimeout(t);
  }, [page.marks, page.turns, lasso]); // eslint-disable-line react-hooks/exhaustive-deps -- syncChange and recount only read refs and the lasso

  async function ask(said: string) {
    if (tutor.mode === "web") {
      unlockSpeech();
      stopSpeaking();
    }
    setError("");
    setStarted(true);
    setPhase("thinking");
    setCaption(said ? { who: "you", text: said } : null);
    // The question is about the page on screen now. Read it, and start its snapshot (which copies the page at
    // once), before any wait: the student may change page while this runs, and the answer lands here.
    const id = currentRef.current;
    const asked = current();
    const looked = studentMarks(asked.marks);
    const history = recentTurns(asked.turns);
    const tree = treeNow();
    const snapping = board.current!.snapshot(lasso, tutor.mode === "web");
    snapping.catch(() => {}); // a failure is reported where it is awaited
    try {
      await syncChange(id); // include strokes from the last moments, before the settle timer fires
      const snap = await snapping;
      const data = await tutor.ask({
        said,
        image: snap.image,
        focus: snap.focus,
        width: snap.width,
        height: snap.height,
        view: snap.view,
        history,
        pageId: id,
        tree,
      }, snap.focusPoint);

      setSpend(data.spend ?? null);
      updatePage(id, (p) => ({ ...p, seen: looked }));
      void syncChange(id); // the tutor has seen them: clears the change, keeping strokes drawn while it was thinking
      const drawn: Mark[] = data.draw.map((d, i) => ({
        id: createClientUuid(),
        by: "tutor",
        kind: d.kind,
        pts: d.points.map(snap.toWorld),
        text: d.text,
        delay: i * 110,
        s: snap.unit,
      }));
      if (data.about) {
        const at = snap.toWorld(data.about);
        drawn.push({ id: createClientUuid(), by: "tutor", kind: "note", pts: [at], text: data.say, delay: 0, s: snap.unit, sources: data.sources });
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
      if (currentRef.current === id) {
        setLasso(null);
        setCaption({ who: "tutor", text: data.say, pinned: !!data.about, sources: data.sources });
      }
      if (tutor.mode === "web") {
        setTimeout(() => void refreshNotes(id), 800); // once the reply's marks are drawn
        setPhase("speaking");
        speak(data.say, () => setPhase((p) => (p === "speaking" ? "idle" : p)));
      } else {
        setPhase("idle");
      }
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
      className="study-canvas fixed inset-0 overflow-hidden bg-paper"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        e.preventDefault();
        const at = board.current!.toWorld(e.clientX, e.clientY);
        const fileId = e.dataTransfer.getData(FILE_DRAG);
        if (fileId) placeFile(fileId, at);
        else void addFiles([...e.dataTransfer.files], at);
      }}
    >
      <Board
        key={currentId}
        ref={board}
        initialView={page.view}
        onLeave={(view) => updatePage(page.id, (p) => ({ ...p, view }))}
        onOpenNode={goTo}
        crumbs={<Breadcrumb pages={pages} trail={path(pages, currentId)} onGo={goTo} />}
        marks={page.marks}
        tool={tool}
        onCommit={commit}
        lasso={lasso}
        onLasso={setLasso}
        paused={!!openFile}
        popover={
          <LassoAsk
            focusInput={!mobile}
            busy={phase === "thinking"}
            listening={phase === "listening"}
            canListen={canListen}
            onAsk={(q) => void ask(q)}
            onNode={nodeIds.length ? makeNode : undefined}
            onMic={toggleMic}
            onClose={() => setLasso(null)}
          />
        }
      />


      {/* The ring and the Files button sit just left of the Files panel while it is open. */}
      <div
        className={`absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 flex flex-col items-center gap-4 transition-[right] ${SLIDE}`}
        style={filesOpen ? { right: `calc(${PANEL_W} + 1rem)` } : undefined}
      >
        {tutor.mode === "web"
          ? <ContextRing count={count} spend={spend} />
          : <span className="neu rounded-full px-3 py-2 text-xs font-semibold">Offline Mock Tutor</span>}
        <div className="neu rounded-full p-1 text-graphite">
          <ToolButton
            label={`${filesOpen ? "Collapse" : "Open"} files (${page.files.length})`}
            active={filesOpen}
            badge={page.files.length}
            onClick={() => setFilesOpen((o) => !o)}
          >
            <Files />
          </ToolButton>
        </div>
      </div>

      <FilesPanel
          shown={filesOpen}
          files={page.files}
          busy={importing}
          onAdd={(files) => void addFiles(files)}
          onCollapse={() => setFilesOpen(false)}
          open={page.files.find((f) => f.id === openFileId)}
          onOpen={openFileWindow}
          onPlace={mobile ? (id) => {
            const area = board.current!.visible();
            placeFile(id, { x: (area.x0 + area.x1) / 2, y: area.y0 + (area.y1 - area.y0) / 4 });
            setFilesOpen(false);
          } : undefined}
          onBack={closeFile}
          tool={tool}
          onCommitFile={(marks) => openFile && updatePage(currentRef.current, (p) => withFileMarks(p, openFile.id, marks))}
          onUndoFile={undo}
        />

      <ToolBar
        tool={tool}
        onTool={setTool}
        onCheck={() => void ask("")}
        checking={phase === "thinking"}
        onUndo={undo}
        canUndo={openFile ? openFile.past.length > 0 : page.past.length > 0}
        onClear={() => commit([])}
        canClear={!openFile && page.marks.length > 0}
        off={openFile ? ["lasso"] : []}
      />

      {/* The conversation box centres in the space left of the Files panel while it is open. */}
      <div
        className={`study-conversation ${filesOpen ? "study-files-open" : ""} pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-[padding] ${SLIDE}`}
        style={filesOpen ? { paddingRight: `calc(${PANEL_W} + 1rem)`, paddingLeft: "6rem" } : undefined}
      >
        <p aria-live="polite" className="flex items-center gap-2 text-sm font-bold text-graphite-soft empty:hidden">
          {phase !== "idle" && <span className="size-2 rounded-full bg-primary" />}
          {STATUS[phase] || (importing ? "Adding files" : "")}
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
                <SourceLinks sources={caption.sources} />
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
                started ? "Type a reply" : tutor.mode === "mock" ? "Type a question" : canListen ? "Or type a question" : "Voice isn't supported in this browser. Type a question"
              }
              className="neu-in h-12 min-w-0 flex-1 rounded-full px-5 text-base text-graphite placeholder:text-graphite-soft focus-visible:outline-none"
            />
            {tutor.mode === "mock" ? (
              <button type="submit" disabled={phase === "thinking" || !typed.trim()} aria-label="Send question" className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-on-primary disabled:opacity-40">
                <ArrowUp className="size-6" />
              </button>
            ) : (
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
            )}
          </form>
        </div>
      </div>
    </main>
  );
}

function LassoAsk({
  focusInput,
  busy,
  listening,
  canListen,
  onAsk,
  onNode,
  onMic,
  onClose,
}: {
  focusInput: boolean;
  busy: boolean;
  listening: boolean;
  canListen: boolean;
  onAsk: (question: string) => void;
  onNode?: () => void; // missing when the loop holds no pen writing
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
      className="study-lasso-ask neu flex w-[min(22rem,calc(100vw-2rem))] items-center gap-1 rounded-2xl p-1.5 outline-primary focus-within:outline-2"
    >
      <input
        autoFocus={focusInput}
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
      <button
        type="button"
        onClick={onNode}
        disabled={!onNode}
        aria-label="Make a node: turn the circled writing into a link to its own page"
        title={onNode ? "Make a node" : "Circle some pen writing to make a node"}
        className={`${iconButton} text-graphite-soft hover:bg-graphite/5 hover:text-primary`}
      >
        <SquarePlus />
      </button>
      <button type="button" onClick={onClose} aria-label="Cancel" className={`${iconButton} text-graphite-soft hover:bg-graphite/5`}>
        <X />
      </button>
    </form>
  );
}
