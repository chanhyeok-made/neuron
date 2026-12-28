/**
 * 고친 파일에 닿는 시험 알리기(순수): 에이전트가 파일을 고치면 그 파일에 닿는 시험과 올리기 전에 돌릴 명령을 맥락 창에 한 번 싣는다. 시험은 돌리지 않는다.
 * 닿는 시험은 셋이다: 고친 시험 파일, 고친 코드 옆의 같은 이름 시험(a.ts → a.test.ts), `@guards <경로>`로 지키는 곳을 적은 시험.
 * 가져오기 그래프로 넓히지 않는다(vitest related): 2026-11-05 한 소비 저장소에서 core 파일 하나에 시험 284개·164초가 걸렸다.
 * 예전엔 턴 끝에 이 시험을 돌리고 깨지면 막았다. 2026-12-09~23 재기(guard.tested)로 163번 돌아 막음 10번, 시간 넘김 22번(한 번 120초),
 * 통과 131번(평균 13초)이라 턴 끝을 78분쯤 붙잡았고 막을 것은 검사 바닥(같은 입력이면 다시 안 돎)과 CI가 합치기 전에 막는다.
 * 그래서 턴 끝에서 돌리기를 걷고 고칠 때 알리기만 둔다(설계 문서 8c8464b4 5절, 걸음 3)
 * @intent rule:neuron.checks-guard@1
 */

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

/**
 * 고칠 때 싣는 글: 고친 파일에 닿는 시험과 올리기 전에 돌릴 명령. 명령은 검사 바닥을 선언한 저장소면 그 한 문, 아니면 고른 시험을 붙인 시험 명령이다
 */
export function guardHintOf(rel: string, tests: readonly string[], command: string): string {
  return `\`${rel}\`에 닿는 시험이 있어요: ${tests.map((t) => `\`${t}\``).join(", ")}. 턴 끝에 돌리지 않으니 올리기 전에 \`${command}\`로 돌려요(같은 시험 묶음은 맥락 창에 한 번 알려요)`;
}

export const GUARD_FUNCTIONS = [guardsOf, guardTestsFor, siblingTestsOf, guardRunOf, guardHintOf] as const;
