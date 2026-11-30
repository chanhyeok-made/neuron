/**
 * 턴 끝 검사(순수): 에이전트가 이 턴에 고친 파일에 닿는 시험만 골라 턴이 끝날 때 한 번 돌리고, 깨지면 한 번 막아 알린다.
 * 닿는 시험은 셋이다: 고친 시험 파일, 고친 코드 옆의 같은 이름 시험(a.ts → a.test.ts), `@guards <경로>`로 지키는 곳을 적은 시험.
 * 가져오기 그래프로 넓히지 않는다(vitest related): 2026-11-05 한 소비 저장소에서 core 파일 하나에 시험 284개·164초가 걸려 시간 한도(120초)를 넘기고 아무것도 막지 못했다.
 * 가져오기로 멀리 닿는 시험은 CI가 본다. 턴 끝은 빨리 끝나는 가까운 시험만(같은 파일 하나에 16초).
 * "올리기 전에 검사를 돌린다"는 지시 글 한 줄은 기억에 기댄다: 턴 끝에서 바뀐 곳만 돌리면 잊어도 잡힌다(2026-11-05 리서치, Stop 훅에서 바뀐 파일만 모아 검사하는 도구들)
 * @intent rule:dna.checks-guard@1
 */

/** 기본 시간 한도(초): 넘으면 막지 않고 끝낸다(턴 끝을 오래 붙잡지 않는다) */
export const GUARD_TIMEOUT_SEC = 120;
/** 막을 때 싣는 출력의 끝 줄 수 */
export const GUARD_TAIL = 40;

/** 글에서 `@guards` 뒤의 경로들(`dir:` 머리는 걷는다, 주석 닫기·글롭은 뺀다) */
export function guardsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/@guards\s+([^\n]+)/g)) {
    for (const raw of m[1]!.split(/\s+/)) {
      const p = raw.replace(/^dir:/, "").replace(/^\.\//, "").replace(/[`,;)]+$/, "").replace(/\/$/, "");
      if (!p || p === "*/" || /[*<>{}]/.test(p) || !/^[\w.@-][\w./@()+-]*$/.test(p)) continue;
      out.push(p);
    }
  }
  return [...new Set(out)];
}

/** 고친 파일에 닿는 @guards 시험: 지키는 곳이 그 파일이거나 그 파일을 품은 폴더면 고른다. 고친 파일이 그런 시험이면 그것도 */
export function guardTestsFor(edited: readonly string[], tests: readonly { file: string; guards: readonly string[] }[]): string[] {
  const covers = (g: string, p: string) => g === "." || p === g || p.startsWith(`${g}/`);
  return tests.filter((t) => edited.includes(t.file) || edited.some((p) => t.guards.some((g) => covers(g, p)))).map((t) => t.file).sort();
}

/** 고친 코드 옆의 같은 이름 시험(있는 것만): a.ts → a.test.ts·a.spec.ts, 확장자는 같은 것과 그 x 짝(ts↔tsx)까지. 고친 시험 파일은 그대로 */
export function siblingTestsOf(edited: readonly string[], exists: (path: string) => boolean): string[] {
  const out: string[] = [];
  for (const f of edited) {
    if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(f)) { if (exists(f)) out.push(f); continue; }
    const m = /^(.*)\.([cm]?[jt])(sx?)$/.exec(f);
    if (!m) continue;
    for (const kind of ["test", "spec"]) for (const ext of [`${m[2]}s`, `${m[2]}sx`]) { const t = `${m[1]}.${kind}.${ext}`; if (exists(t)) out.push(t); }
  }
  return [...new Set(out)].sort();
}

/** 돌릴 명령(뒤에 시험 파일을 붙인다): 선언(guards.run)이 먼저, 없으면 저장소가 vitest를 쓰면 `vitest run`. 모르면 돌리지 않는다 */
export function guardRunOf(declared: string | undefined, packageJson: string | null): string | null {
  if (declared) return declared;
  try {
    const j = JSON.parse(packageJson ?? "") as Record<string, Record<string, string> | undefined>;
    if (j.devDependencies?.vitest || j.dependencies?.vitest) return "npx vitest run --passWithNoTests";
  } catch {}
  return null;
}

/** 막을 때 알리는 글: 돌린 명령, 출력 끝, 다음에 할 일 */
export function guardReasonOf(command: string, output: string, tail: number): string {
  const lines = output.split("\n").filter((l) => l.trim());
  return `이 턴에 고친 파일에 닿는 시험이 깨졌어요(\`${command}\`). 고치고 끝내요. 일부러 바꾼 것이면 시험도 함께 고쳐요. 이 바뀐 묶음에서 한 번만 알려요.\n${lines.slice(-tail).join("\n")}`;
}

export const GUARD_FUNCTIONS = [guardsOf, guardTestsFor, siblingTestsOf, guardRunOf, guardReasonOf] as const;
