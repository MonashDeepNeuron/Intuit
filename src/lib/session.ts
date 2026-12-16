// Which browser a request comes from: a random id in an httpOnly cookie. It isn't a login. It keeps one
// browser's pages, pictures and changes apart from another's on the server. src/proxy.ts sets it when the page
// loads; a route that finds none makes one and sets it on its answer.
export const SESSION_COOKIE = "intuit_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Session = { id: string; fresh: boolean };

export const validSessionId = (id: string | undefined): id is string => !!id && ID.test(id);

export function sessionFrom(req: Request): Session {
  const cookies = req.headers.get("cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    const value = rest.join("=");
    if (name === SESSION_COOKIE && validSessionId(value)) return { id: value, fresh: false };
  }
  return { id: crypto.randomUUID(), fresh: true };
}

export const cookieOptions = (secure: boolean) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
  secure,
});

export function setCookieHeader(id: string, secure: boolean) {
  return `${SESSION_COOKIE}=${id}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

// The route's JSON answer, setting the cookie when the request came without one.
export function json(body: unknown, session: Session, req: Request, init: ResponseInit = {}) {
  const res = Response.json(body, init);
  if (session.fresh) res.headers.append("Set-Cookie", setCookieHeader(session.id, new URL(req.url).protocol === "https:"));
  return res;
}
