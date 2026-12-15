import type { ContextCount } from "../components/context-ring";
import type { Notes } from "./pages";
import type { TutorResult, TutorService } from "./tutor-service";

export function createWebTutor(request: typeof fetch = (...args) => fetch(...args)): TutorService {
  const post = (route: "tutor" | "context" | "notes" | "pictures" | "changes", body: object) =>
    request(`/api/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  return {
    mode: "web",
    async ask(body) {
      const response = await post("tutor", body);
      const data = (await response.json()) as TutorResult & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
      return data;
    },
    async count(body) {
      const response = await post("context", body);
      return response.ok ? ((await response.json()) as ContextCount) : null;
    },
    async writeNotes(body) {
      const response = await post("notes", body);
      return response.ok ? ((await response.json()) as { notes: Notes }).notes : null;
    },
    async savePicture(pageId, picture) {
      await post("pictures", { pageId, picture });
    },
    async syncChange(pageId, change) {
      await post("changes", { pageId, change });
    },
  };
}

export const webTutor = createWebTutor();
