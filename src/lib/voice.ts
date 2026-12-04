// Browser speech in and out. Chrome and Safari (incl. iPad) support both; Firefox has no recognition.

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function createRecognizer(onText: (text: string) => void, onEnd: (error?: string) => void) {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.lang = navigator.language || "en-AU";
  r.interimResults = true;
  r.continuous = false;
  let error: string | undefined;
  r.onresult = (e) => onText(Array.from(e.results, (res) => res[0].transcript).join(""));
  r.onerror = (e) => (error = e.error);
  r.onend = () => onEnd(error);
  return r;
}

let voice: SpeechSynthesisVoice | undefined;
function pickVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const preferred = ["Google UK English Female", "Karen", "Samantha", "Daniel", "Google US English"];
  return preferred.map((n) => voices.find((v) => v.name.includes(n))).find(Boolean) ?? voices[0];
}

// iOS only lets speech start from a user gesture, so call this on the first tap.
export function unlockSpeech() {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

export function speak(text: string, onDone: () => void) {
  if (!("speechSynthesis" in window)) return onDone();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  voice ??= pickVoice();
  if (voice) u.voice = voice;
  u.rate = 1.02;
  u.onend = u.onerror = () => onDone();
  speechSynthesis.speak(u);
}

export const stopSpeaking = () => "speechSynthesis" in window && speechSynthesis.cancel();
