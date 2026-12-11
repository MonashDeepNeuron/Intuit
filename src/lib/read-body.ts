// A route's JSON body, read with a size limit so an oversized request is cut off instead of held in memory.
export type BodyResult = { ok: true; value: unknown } | { ok: false; status: 400 | 413; error: string };

const tooLarge = { ok: false, status: 413, error: "That request is too large." } as const;

export async function readJson(req: Request, maxBytes: number): Promise<BodyResult> {
  const declared = Number(req.headers.get("content-length"));
  if (declared > maxBytes) return tooLarge;
  if (!req.body) return { ok: false, status: 400, error: "Missing request body." };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    if (read > maxBytes) {
      await reader.cancel().catch(() => {});
      return tooLarge;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(read);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, status: 400, error: "The request isn't valid JSON." };
  }
}
