/**
 * 형 지우기와, 미리 지워 둔 글(dist/plain.json). 명령 하나가 모듈 300여 개의 형을 뜰 때마다 다시 지웠고, 그것이 뜨는 시간의 거의 절반이었다
 * (2026-12-27 이 Mac 약 250ms → 140ms, 전화 대화 541f668c652b1c260997 차례 55). 꾸러미를 쌀 때(package.json prepack)와 시험을 시작할 때(vitest.plain.ts) 한 번 짓는다.
 * 원본의 지문이 맞는 글만 쓴다: 지은 뒤 고친 파일과 지어 두지 않은 저장소는 그 자리에서 지운다(옛 글이 돌 길이 없다)
 * @intent principle:code.only-changed@1 principle:code.one-implementation@1
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FILE = "dist/plain.json";
const hashOf = (source) => createHash("sha1").update(source).digest("base64");

/** 형을 지운다. node 22·24가 처음 부를 때 내는 "실험 기능" 알림 하나만 거른다(훅의 stderr는 사람과 모델이 읽는다) */
export function strip(source) {
  const warn = process.emitWarning;
  process.emitWarning = (w, ...rest) => (String(w).includes("stripTypeScriptTypes") ? undefined : warn.call(process, w, ...rest));
  try { return nodeModule.stripTypeScriptTypes(source); } finally { process.emitWarning = warn; }
}

/** 지어 둔 글(꾸러미 뿌리에서 본 길 → [원본 지문, 형을 지운 글]). 없거나 깨졌으면 빈 것: 그때는 모두 그 자리에서 지운다 */
function plainAt(root) {
  try { return JSON.parse(readFileSync(join(root, FILE), "utf8")) ?? {}; } catch { return {}; }
}

/** 원본 글 → 형을 지운 글. 지어 둔 것의 지문이 원본과 맞으면 그것을 쓴다 */
export function plainReader(root = ROOT) {
  const plain = plainAt(root);
  return (path, source) => {
    const made = Object.hasOwn(plain, path) ? plain[path] : undefined;
    return made?.[0] === hashOf(source) ? made[1] : strip(source);
  };
}

/** src 아래의 .ts(시험은 빼고)를 짓는다. 지문이 같은 것은 다시 지우지 않는다. 함께 도는 다른 시험이 반쪽 글을 읽지 않게 옆에 쓰고 바꿔 놓는다 */
export function writePlain(root = ROOT) {
  const before = plainAt(root), next = {};
  let made = 0;
  for (const name of readdirSync(join(root, "src"), { recursive: true }).map((n) => `src/${String(n).replaceAll("\\", "/")}`).sort()) {
    if (!name.endsWith(".ts") || name.endsWith(".test.ts") || name.endsWith(".d.ts")) continue;
    const source = readFileSync(join(root, name), "utf8"), hash = hashOf(source);
    if (Object.hasOwn(before, name) && before[name][0] === hash) { next[name] = before[name]; continue; }
    next[name] = [hash, strip(source)];
    made++;
  }
  const total = Object.keys(next).length;
  if (made || total !== Object.keys(before).length || !existsSync(join(root, FILE))) {
    const tmp = join(root, `${FILE}.${process.pid}`);
    mkdirSync(dirname(tmp), { recursive: true });
    writeFileSync(tmp, JSON.stringify(next));
    renameSync(tmp, join(root, FILE));
  }
  return { made, total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { made, total } = writePlain();
  process.stderr.write(`${FILE}: ${total}개 가운데 ${made}개를 새로 지었어요\n`);
}
