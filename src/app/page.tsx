"use client";

import { StudyCanvas } from "@/components/study-canvas";
import { webTutor } from "@/lib/web-tutor";

export default function Home() {
  return <StudyCanvas tutor={webTutor} />;
}
