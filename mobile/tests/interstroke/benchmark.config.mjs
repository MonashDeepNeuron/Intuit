import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = process.env.INTUIT_BENCH_REPO ?? fileURLToPath(new URL("../../../", import.meta.url));
const requireFromRepo = createRequire(join(repo, "package.json"));
const { default: original } = await import(pathToFileURL(join(repo, "mobile/vite.config.mts")).href);

const config = {
  ...original,
  resolve: { ...original.resolve, alias: [
    { find:/^react-dom\/client$/, replacement:requireFromRepo.resolve("react-dom/profiling") },
    ...original.resolve.alias,
  ] },
  plugins: [...original.plugins, {
    name:"interstroke-benchmark-only",
    enforce:"pre",
    transform(code,id) {
      const file=id.replaceAll("\\","/");
      if (file.endsWith("/src/components/use-canvas.tsx")) {
        const signature="  return {\n    svgRef,";
        if (!code.includes(signature)) throw new Error("Canvas instrumentation signature changed");
        const wrapper=[
          "  const benchmarkPointer = (action, run) => (ev) => {",
          "    const bench = globalThis.__interstroke;",
          "    if (!bench?.enabled) return run(ev);",
          "    const start = performance.now();",
          "    const oldMode = g.current.mode;",
          "    try { return run(ev); } finally {",
          "      const end = performance.now();",
          "      const state = g.current;",
          "      bench.handlers.push({ action, id: ev.nativeEvent.benchStroke, input: ev.pointerType, start, end, oldMode, mode:state.mode, tracked:state.pointers.has(ev.pointerId), points:state.stroke.length, first:state.stroke[0] });",
          "    }",
          "  };",
          "",
        ].join("\n");
        const updated=code.replace(signature,wrapper+signature)
          .replace('{ onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel }',
            '{ onPointerDown:benchmarkPointer("down",onPointerDown), onPointerMove:benchmarkPointer("move",onPointerMove), onPointerUp:benchmarkPointer("up",onPointerUp), onPointerCancel:benchmarkPointer("cancel",onPointerCancel), onLostPointerCapture:benchmarkPointer("lost",onPointerCancel) }');
        if(!updated.includes('benchmarkPointer("down"')) throw new Error("Canvas handler signature changed");
        return updated;
      }
      if (file.endsWith("/mobile/main.tsx")) {
        return 'import { Profiler as BenchProfiler } from "react";\n' + code.replace('.render(<MobileApp />)',
          '.render(<BenchProfiler id="canvas" onRender={(id,phase,duration,_base,start,commit)=>globalThis.__interstroke?.render(phase,duration,start,commit)}><MobileApp /></BenchProfiler>)');
      }
      if (file.endsWith("/react-dom/cjs/react-dom-profiling.profiling.js")) {
        const signature="function logCommitPhase(startTime, endTime, errors, abortedViewTransition) {";
        if(!code.includes(signature)) throw new Error("React profiling signature changed");
        return code.replace(signature,signature+"\n  globalThis.__interstroke?.commit(startTime,endTime);");
      }
      return null;
    },
  }],
};

export default config;
