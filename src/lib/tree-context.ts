// What the tutor knows about the student's other pages. The browser sends the notes of every living page;
// the tutor always gets the path and the notes of the pages above the current one, and an index of the
// rest, which it reads with the read_notes tool when relevant.

export type TreeNode = { id: string; parent: string | null; title: string; line: string; summary: string };

function ancestry(tree: TreeNode[], pageId: string): TreeNode[] {
  const byId = new Map(tree.map((n) => [n.id, n]));
  const out: TreeNode[] = [];
  const seen = new Set<string>();
  for (let n = byId.get(pageId); n && !seen.has(n.id); n = n.parent ? byId.get(n.parent) : undefined) {
    seen.add(n.id);
    out.unshift(n);
  }
  return out;
}

export function treeText(tree: TreeNode[], pageId: string): string | null {
  const trail = ancestry(tree, pageId);
  const above = trail.slice(0, -1);
  const onTrail = new Set(trail.map((n) => n.id));
  const others = tree.filter((n) => !onTrail.has(n.id));
  if (!above.length && !others.length) return null;
  return [
    `The student's pages form a tree; each node page grew from handwriting on the page above it. You are on: ${trail.map((n) => n.title).join(" › ")}.`,
    above.length && `Notes of the pages above this one, from the top (id in brackets):\n${above.map((n) => `## ${n.title} [${n.id}]\n${n.summary || n.line || "(no notes yet)"}`).join("\n")}`,
    others.length && `Other pages, which you can read with read_notes (id: title — line):\n${others.map((n) => `- ${n.id}: ${n.title} — ${n.line || "(no notes yet)"}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function readNotes(tree: TreeNode[], id: string): string {
  const n = tree.find((t) => t.id === id);
  if (!n) return `No page with id "${id}".`;
  const parent = n.parent ? tree.find((t) => t.id === n.parent) : undefined;
  return [`# ${n.title}`, parent && `(under "${parent.title}")`, n.summary || n.line || "No notes on this page yet."].filter(Boolean).join("\n");
}
