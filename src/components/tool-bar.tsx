"use client";

import { Eraser, Eye, Hand, Highlighter, LassoSelect, MousePointer2, PenLine, Trash2, Type, Undo2 } from "lucide-react";
import type { Tool } from "@/lib/marks";

const TOOLS: { tool: Tool; label: string; icon: React.ReactNode }[] = [
  { tool: "select", label: "Select pictures", icon: <MousePointer2 /> },
  { tool: "pen", label: "Pen", icon: <PenLine /> },
  { tool: "highlighter", label: "Highlighter", icon: <Highlighter /> },
  { tool: "text", label: "Text", icon: <Type /> },
  { tool: "eraser", label: "Eraser", icon: <Eraser /> },
  { tool: "lasso", label: "Lasso a part to ask about (hold Space)", icon: <LassoSelect /> },
  { tool: "hand", label: "Move around", icon: <Hand /> },
];

export function ToolBar({
  tool,
  onTool,
  onCheck,
  checking,
  onUndo,
  canUndo,
  onClear,
  canClear,
}: {
  tool: Tool;
  onTool: (t: Tool) => void;
  onCheck: () => void;
  checking: boolean;
  onUndo: () => void;
  canUndo: boolean;
  onClear: () => void;
  canClear: boolean;
}) {
  return (
    <nav
      aria-label="Tools"
      className="neu absolute left-4 top-1/2 flex max-h-[calc(100dvh-10rem)] -translate-y-1/2 flex-col gap-1 overflow-y-auto rounded-3xl p-1.5 text-graphite"
    >
      {TOOLS.map((t) => (
        <ToolButton key={t.tool} label={t.label} active={tool === t.tool} onClick={() => onTool(t.tool)}>
          {t.icon}
        </ToolButton>
      ))}
      <Divider />
      <ToolButton label="Check my page" onClick={onCheck} disabled={checking}>
        <Eye />
      </ToolButton>
      <Divider />
      <ToolButton label="Undo (Ctrl or ⌘ + Z)" onClick={onUndo} disabled={!canUndo}>
        <Undo2 />
      </ToolButton>
      <ToolButton label="Clear page" onClick={onClear} disabled={!canClear}>
        <Trash2 />
      </ToolButton>
    </nav>
  );
}

export function ToolButton({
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
