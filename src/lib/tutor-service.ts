import type { ContextCount, Spend } from "../components/context-ring";
import type { Change } from "./changes";
import type { Pt } from "./marks";
import type { Picture } from "./page-pictures";
import type { Notes, Turn } from "./pages";
import type { TutorReply } from "./reply";
import type { TutorBody } from "./tutor-body";

export type NotesRequest = {
  image?: string;
  title?: string | null;
  parentTitle?: string | null;
  titleOnly?: boolean;
  history: Turn[];
};

export type TutorResult = TutorReply & { spend?: Spend };

export type TutorService = {
  mode: "web" | "mock";
  ask(body: TutorBody, focusPoint?: Pt): Promise<TutorResult>;
  count(body: TutorBody): Promise<ContextCount | null>;
  writeNotes(body: NotesRequest): Promise<Notes | null>;
  savePicture(pageId: string, picture: Picture | null): Promise<void>;
  syncChange(pageId: string, change: Change | null): Promise<void>;
};
