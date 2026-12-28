/**
 * 지시 글이 가리키는 것이 저장소에 있나(순수): 백틱 안의 저장소 경로, `npm run <이름>`, `node|sh|bash|tsx <파일>`.
 * 지시 글은 원천에서 만들어지고 코드는 따로 움직여서, 파일을 옮기거나 지우면 지시 글만 옛 자리를 가리킨 채 남는다(2026-11-05 한 소비 저장소에서 둘 찾음).
 * 확실한 것만 본다: 첫 마디가 이 저장소에 있는 경로만(다른 저장소·기기의 경로는 보지 않는다), 글롭·자리표시(<id>)는 보지 않는다
 * @intent rule:neuron.checks-guard@1 rule:neuron.fix-generator@1
 */

export type Ref = { kind: "path" | "script" | "file"; ref: string };
export type Exists = { file(path: string): boolean; dir(path: string): boolean; script(name: string): boolean };

/** 설치·빌드가 만드는 폴더: 저장소에 없어도 틀린 게 아니다 */
const INSTALLED = new Set(["node_modules", "dist", "build", ".next", ".turbo"]);
const PATHLIKE = /^\.?[\w@-][\w.@()+-]*(?:\/[\w.@()+-]+)+\/?$/;

/** 글에서 확인할 가리킴(같은 것은 한 번) */
export function refsIn(text: string): Ref[] {
  const out = new Map<string, Ref>();
  const add = (r: Ref) => out.set(`${r.kind}:${r.ref}`, r);
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    const span = m[1]!.trim();
    for (const s of span.matchAll(/\bnpm run ([\w:.-]+)/g)) add({ kind: "script", ref: s[1]! });
    for (const s of span.matchAll(/(?:^|\s)(?:node|sh|bash|tsx)\s+(\.?[\w./-]+\.(?:mjs|cjs|js|ts|sh))\b/g)) add({ kind: "file", ref: s[1]!.replace(/^\.\//, "") });
    if (PATHLIKE.test(span) && !/^https?:/.test(span)) add({ kind: "path", ref: span.replace(/^\.\//, "") });
  }
  return [...out.values()];
}

/**
 * 저장소 파일 목록(루트 기준, 실제 글자 그대로)으로 Exists를 만든다: 파일 시스템에 묻지 않아 대소문자를 무시하는 기기(macOS)에서도
 * `Packages/x`가 `packages/`에 붙지 않는다(2026-11-05 Mac 러너에서만 없는 가리킴이 나와 리눅스와 결과가 갈린 일)
 */
export function existsIn(paths: readonly string[], scripts: readonly string[]): Exists {
  const files = new Set(paths);
  const dirs = new Set(paths.flatMap((p) => p.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))));
  const names = new Set(scripts);
  return { file: (x) => files.has(x), dir: (x) => dirs.has(x), script: (n) => names.has(n) };
}

/** 없는 가리킴. 경로는 첫 마디가 저장소에 있을 때만 본다 */
export function missingRefs(refs: readonly Ref[], has: Exists): Ref[] {
  return refs.filter((r) => {
    if (r.kind === "script") return !has.script(r.ref);
    const p = r.ref.replace(/\/$/, "");
    const top = p.split("/")[0]!;
    if (INSTALLED.has(top)) return false;
    if (!has.dir(top) && !has.file(top)) return false;
    return !has.file(p) && !has.dir(p);
  });
}
