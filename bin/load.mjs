/**
 * 꾸러미 안의 TypeScript를 같은 스레드에서 바로 읽는다(형만 지운다). tsx의 로더는 다른 스레드에 물어 모듈 318개마다 왕복했고, 명령 하나가 뜨는 시간의 약 60%가 그 기다림이었다
 * (2026-12-27 이 Mac 0.56초 → 0.25초, 전화 대화 541f668c652b1c260997 차례 55). 명령은 세션 훅마다 뜨므로 이 값이 훅마다 든다.
 * 꾸러미 밖의 파일(저장소의 선언 등)을 처음 가져올 때만 tsx와 별칭 로더(alias.mjs)를 붙인다: 그 파일은 tsconfig의 paths나 형만 지워서는 안 되는 글을 쓸 수 있다.
 * 형만 지워 읽을 수 있는 글인지는 형 검사(tsconfig의 erasableSyntaxOnly)가 지킨다
 * @intent principle:code.only-changed@1 principle:code.one-implementation@1
 */
import { existsSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { fileURLToPath } from "node:url";

const OWN = new URL("../", import.meta.url).href;
const ownFile = (url) => url.startsWith(OWN) && !url.slice(OWN.length).includes("node_modules/");
const outside = (url) => url.startsWith("file:") && !url.startsWith(OWN);

/** 형을 지운다. node 22·24가 처음 부를 때 내는 "실험 기능" 알림 하나만 거른다(훅의 stderr는 사람과 모델이 읽는다) */
function strip(source) {
  const warn = process.emitWarning;
  process.emitWarning = (w, ...rest) => (String(w).includes("stripTypeScriptTypes") ? undefined : warn.call(process, w, ...rest));
  try { return nodeModule.stripTypeScriptTypes(source); } finally { process.emitWarning = warn; }
}

/** @param {{ tsconfig?: false }} options tsx에 줄 것: 선언을 데이터로 받으면(--declared) 일터의 tsconfig.json을 읽지 않는다 */
export function load(options) {
  let attached = false;
  const attach = () => {
    attached = true;
    nodeModule.createRequire(import.meta.url)("tsx/esm/api").register(options);
    nodeModule.register("./alias.mjs", import.meta.url);
  };
  // node 22.15 앞에는 같은 스레드 로더가 없다: 모두 tsx로 읽는다
  if (!nodeModule.registerHooks || !nodeModule.stripTypeScriptTypes) return attach();
  nodeModule.registerHooks({
    resolve(specifier, context, next) {
      const from = context.parentURL;
      if (from && ownFile(from) && /^\.\.?\//.test(specifier)) {
        for (const end of ["", ".ts", "/index.ts"]) {
          const url = new URL(specifier + end, from);
          if (url.pathname.endsWith(".ts") && ownFile(url.href) && existsSync(url)) return { url: url.href, format: "module", shortCircuit: true };
        }
      }
      if (!attached && (outside(specifier) || (from && outside(from)))) attach();
      return next(specifier, context);
    },
    load(url, context, next) {
      const path = url.replace(/[?#].*$/, "");
      if (!ownFile(path) || !path.endsWith(".ts")) return next(url, context);
      return { format: "module", shortCircuit: true, source: strip(readFileSync(fileURLToPath(path), "utf8")) };
    },
  });
}
