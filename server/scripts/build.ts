/**
 * 이미지 묶음(npm run build:server → server/dist/main.js): server/src/main.ts를 한 파일로 묶는다.
 * 그리기(server/src/render.ts·door-entry.ts가 가져오는 꾸러미 src)는 묶지 않고, 실행 때 자리의 명령 dna와 같은 로더(tsx)로 원본을 가져온다.
 * 까닭: 훅 스크립트는 함수 글(Function.prototype.toString)로 옮겨 그리므로 글이 옮긴 도구를 따른다. 묶으면 이름이 바뀌고(readVersion2) 줄 모양이 달라
 * 스테이징 render diff --server가 .neuron/*.mjs 5개에서 달랐다(2026-12-09). 자리와 같은 길로 옮겨야 같은 그림이 나온다(그리는 함수는 하나, principle:code.one-implementation)
 * 묶은 파일과 원본은 같은 깊이(server/dist·server/src)라 "../../src/…"는 그대로 꾸러미 src를 가리킨다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import { build } from "esbuild";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
/** 그리기 쪽(과 원천 요청 길의 엔진 싣기 store-entry): 여기서 가져오는 꾸러미 src는 묶지 않는다 */
const RENDER_SIDE = [join("server", "src", "render.ts"), join("server", "src", "door-entry.ts"), join("server", "src", "store-entry.ts")];

const r = await build({
  entryPoints: [join(ROOT, "server/src/main.ts")],
  bundle: true, platform: "node", format: "esm", target: "node22", outfile: join(ROOT, "server/dist/main.js"),
  external: ["pg-native"], metafile: true, logLevel: "warning",
  // 묶은 CommonJS(pg 등)가 부르는 require를 단다. 묶인 원본도 createRequire를 가져오므로 머리의 이름은 겹치지 않게 짓는다.
  // tsx를 로더로 붙인다(이미지의 node_modules/tsx, 꾸러미의 dependencies): 그리기 쪽 원본(.ts)을 자리와 같이 옮긴다
  banner: { js: 'import { createRequire as __bannerRequire } from "node:module"; const require = __bannerRequire(import.meta.url); import { register as __tsxRegister } from "tsx/esm/api"; __tsxRegister();' },
  plugins: [{
    name: "render-side-at-runtime",
    setup(b) {
      b.onResolve({ filter: /^\.\.\/\.\.\/src\// }, (a) => (RENDER_SIDE.some((f) => a.importer.endsWith(f)) ? { path: a.path, external: true } : undefined));
    },
  }],
});
const outputs = Object.values(r.metafile!.outputs);
const bytes = outputs.reduce((n, o) => n + o.bytes, 0);
// 그리기 쪽이 묶음에 들어오면 다시 글이 달라진다: 분명히 멈춘다
const leaked = outputs.flatMap((o) => Object.keys(o.inputs)).filter((p) => p.startsWith("src/setup/") || p.startsWith("src/our/"));
if (leaked.length) throw new Error(`그리기 쪽 원본이 묶음에 들어왔어요(실행 때 tsx로 가져와야 해요): ${leaked.slice(0, 5).join(", ")}`);
console.log(`server/dist/main.js ${(bytes / 1024 / 1024).toFixed(2)}MiB (그리기는 실행 때 tsx로)`);
