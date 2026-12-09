/**
 * 이미지 묶음(npm run build:server → server/dist/main.js): server/src/main.ts를 한 파일로 묶는다.
 * 서버 그리기가 여는 입구 고르기(server/src/door-entry.ts)는 실행 때 문 고르기로 TS 입구를 가져오는데, 묶은 한 파일은 그것을 가져오지 못한다.
 * 그래서 묶을 때 같은 문 고르기(src/door.ts)로 입구를 골라, 그 포트를 고른 입구를 바로 가져오는 모듈로 바꿔 끼운다(고르는 판단은 하나, 실행 때와 묶을 때 같은 함수)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import { build } from "esbuild";
import { join } from "node:path";
import { doorAt, PACKAGE_ROOT } from "../../src/door";

const pick = doorAt(PACKAGE_ROOT);
if (!pick.ok) throw new Error(pick.message);
const entry = join(PACKAGE_ROOT, pick.door.entry);

const r = await build({
  entryPoints: [join(PACKAGE_ROOT, "server/src/main.ts")],
  bundle: true, platform: "node", format: "esm", target: "node22", outfile: join(PACKAGE_ROOT, "server/dist/main.js"),
  external: ["pg-native"], metafile: true, logLevel: "warning",
  // 묶은 CommonJS(pg 등)가 부르는 require를 단다. 묶인 원본도 createRequire를 가져오므로 머리의 이름은 겹치지 않게 짓는다
  banner: { js: 'import { createRequire as __bannerRequire } from "node:module"; const require = __bannerRequire(import.meta.url);' },
  plugins: [{
    name: "picked-door",
    setup(b) {
      b.onResolve({ filter: /\/door-entry$/ }, (a) => (a.importer.endsWith(join("server", "src", "render.ts")) ? { path: "picked", namespace: "picked-door" } : undefined));
      b.onLoad({ filter: /.*/, namespace: "picked-door" }, () => ({
        contents: `import entry from ${JSON.stringify(entry)};\nexport async function pickedEntry() { return entry; }\n`, resolveDir: PACKAGE_ROOT, loader: "ts",
      }));
    },
  }],
});
const bytes = Object.values(r.metafile!.outputs).reduce((n, o) => n + o.bytes, 0);
console.log(`server/dist/main.js ${(bytes / 1024 / 1024).toFixed(2)}MiB (입구 ${pick.door.entry})`);
