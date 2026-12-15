import type { TutorService } from "./tutor-service";

export const mockTutor: TutorService = {
  mode: "mock",
  async ask(body, focusPoint) {
    const say = focusPoint
      ? "What is the first step you can explain in the circled area?"
      : body.said.trim()
        ? "What have you tried so far, and what does that tell you?"
        : "Choose one part of your work and explain how you got there.";
    return { say, about: focusPoint ?? null, draw: [], sources: [] };
  },
  async count() {
    return null;
  },
  async writeNotes({ title, titleOnly, history }) {
    return {
      title: title ?? "Study node",
      line: !titleOnly && history.length ? "Offline practice" : "",
      summary: "",
    };
  },
  async savePicture() {},
  async syncChange() {},
};
