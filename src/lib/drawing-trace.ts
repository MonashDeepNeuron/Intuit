type TraceFields = Record<string, string | number | boolean | null>;

type DrawingTrace = (kind: string, fields?: TraceFields) => void;

declare global {
  interface Window {
    __INTUIT_DRAWING_TRACE__?: DrawingTrace;
  }
}

// Both client builds replace NODE_ENV. The production bundle does not install a recorder.
export function getDrawingTrace(): DrawingTrace | undefined {
  if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
    return window.__INTUIT_DRAWING_TRACE__;
  }
}
