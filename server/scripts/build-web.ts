/**
 * 웹 묶음(npm run build:web → server/web/dist/app.js·app.css): server/web/src의 React 화면(Astryx·Hairline 부품)을 한 파일씩으로 묶는다.
 * 묶음은 만든 파일이라 저장소에 두지 않는다(.gitignore). 서버 이미지(Dockerfile)·시험(vitest 전역 준비)·화면 점검이 먼저 이것을 돌린다.
 * 꾸밈은 CSS 파일 하나로 낸다: CSP가 style-src 'self'라 <style>을 넣는 길(묶지 않은 테마·주입 CSS)은 막힌다.
 * @intent principle:data.fail-loudly@1
 */
import { build } from "esbuild";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const SRC = join(ROOT, "server/web/src"), OUT = join(ROOT, "server/web/dist");
const r = await build({
  entryPoints: [{ in: join(SRC, "main.tsx"), out: "app" }, { in: join(SRC, "app.css"), out: "app" }],
  outdir: OUT, bundle: true, format: "esm", target: "es2022", platform: "browser",
  jsx: "automatic", minify: true, legalComments: "linked", metafile: true, logLevel: "warning",
  define: { "process.env.NODE_ENV": '"production"' },
  // 글꼴은 싣지 않는다(Emer 토큰의 글꼴 이름을 쓴다). 남은 참조가 있으면 묶음이 멈추지 않게 파일로 둔다
  loader: { ".woff2": "file", ".woff": "file", ".svg": "file", ".png": "file" },
});
const outs = Object.entries(r.metafile!.outputs).map(([p, o]) => `${p.replace(/^.*server\/web\//, "")} ${(o.bytes / 1024).toFixed(0)}KiB`);
console.log(outs.join("\n"));
