/**
 * 시험 정리 판정(순수): 시험 결과에서 기준 셋을 판정이 갈리는 말로 낸다. 시험 도구(vitest 등)는 모르고, 어댑터가 낸 결과(TestRun)만 읽는다.
 * - 느린 시험: 기준(1초)을 넘는 시험을 뽑는다. 넘은 시험이 든 파일만 하나씩 차례로 다시 재서, 둘 중 작은 값도 기준을 넘어야 느리다(바쁜 머신·옆 시험이 늘린 시간을 뺀다).
 *   줄일지는 리뷰로 정한다(같은 단언·옛 버그가 그대로 잡혀야 한다)
 * - 홀로 못 선다: 보통 차례에서 통과하고, 정한 씨앗으로 섞으면 깨지고, 같은 씨앗으로 그 파일만 다시 돌려도 또 깨진다.
 *   다시 돌리면 통과하면 차례가 아니라 시간·부하에 기대는 흔들림이다. 보통 차례에서도 깨지는 시험은 판정하지 않는다
 * - 덮는데 못 잡는다(돌연변이 보고서가 있을 때): 덮은 돌연변이가 있는데 하나도 죽이지 못한 시험. 덮은 것이 0이면 측정 밖이라 판정하지 않는다
 * 겹침(다른 시험이 다 잡는다)은 판정이 갈리지 않아 두지 않는다(결정표 칸, 큰 시험에 덮인 단위 시험). 리뷰로 본다.
 * 기준을 정한 곳: 전화 대화 49cbde319d61c7834fad 차례 6·7(2026-11-16 결정: 안 가를 골라 neuron 명령으로 만들어 넘긴다), 문서 64f8ef4b
 * @intent principle:code.decisive-checks@1 principle:meta.measure@3
 */

export type TestOutcome = "passed" | "failed" | "skipped";
/** 시험 하나: 파일(저장소 뿌리에서 본 경로), 이름(묶음 › 시험), 걸린 때 */
export type TestCase = { file: string; name: string; ms: number; outcome: TestOutcome };
export type TestRun = { tests: readonly TestCase[] };
/** 씨앗 하나로 섞어 돌린 것과, 거기서 깨진 파일만 같은 씨앗으로 다시 돌린 것 */
export type ShuffleRun = { seed: number; run: TestRun; again: TestRun | null };

export const AUDIT_DEFAULTS = { overMs: 1_000, seeds: [1, 2] as readonly number[], top: 20 };

export type TestRef = { file: string; name: string };
export type MutationSummary = {
  /** 상태(Killed·Survived·NoCoverage…)마다 돌연변이 수 */
  status: Record<string, number>;
  /** 덮인 돌연변이 가운데 잡은 몫(0~1): 죽음·시간 넘김 / (죽음·시간 넘김·살아남음) */
  coveredScore: number | null;
  tests: number;
  /** 덮는데 하나도 못 잡은 시험 */
  coversNoKill: (TestRef & { covers: number })[];
  /** 덮은 돌연변이가 0인 시험 수(측정 밖: 자식 프로세스·글 읽기·상수 표 등, 판정하지 않는다) */
  unmeasured: number;
};
/** 시험을 돌린 머신의 바쁨: CPU 수와, 돌리는 동안 잰 1분 평균 부하 가운데 가장 큰 값. 부하를 못 재는 곳(Windows 등)은 null */
export type MachineLoad = { cpus: number; load1Max: number | null };
/** 머신이 바빴나: 부하가 CPU 수를 넘으면 시험이 CPU를 기다려 시간이 늘어난다. 못 잰 부하는 바쁘다고 하지 않는다 */
export const busyOf = (m: MachineLoad | null): boolean => m !== null && m.load1Max !== null && m.load1Max > m.cpus;

export type AuditReport = {
  version: 1;
  runner: string;
  tests: number;
  totalMs: number;
  /** ms·list의 ms는 다시 잰 값과 보통 차례 값 가운데 작은 값(다시 재지 않았으면 보통 차례 값) */
  slow: {
    overMs: number; count: number; ms: number; share: number; list: (TestRef & { ms: number })[];
    /** 느린 시험이 든 파일만 하나씩 차례로 다시 잰 것: 다시 잰 파일 수, 다시 재니 기준 아래라 뺀 시험 수. 다시 재지 않았으면 null */
    recheck: { files: number; dropped: number } | null;
  };
  shuffle: {
    seeds: number[];
    /** 섞지 못한 까닭(시험 도구에 씨앗으로 섞는 길이 없을 때). 이때 orderDependent·flaky의 0은 "없다"가 아니라 "재지 않았다"예요 */
    skipped: string | null;
    orderDependent: (TestRef & { seeds: number[] })[];
    flaky: (TestRef & { seeds: number[] })[];
    failingAnyway: TestRef[];
  };
  mutation: MutationSummary | null;
  /** 시험을 돌린 머신의 바쁨(재지 않았으면 null). 바쁘면 시간·느린 시험이 부하에 따라 오르내린다 */
  machine: MachineLoad | null;
};

const keyOf = (t: TestRef) => `${t.file}\u0000${t.name}`;
const refOf = (t: TestRef): TestRef => ({ file: t.file, name: t.name });
const failedIn = (run: TestRun) => new Set(run.tests.filter((t) => t.outcome === "failed").map(keyOf));
const byFileName = (a: TestRef, b: TestRef) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name);

/** 같은 씨앗으로 다시 돌릴 파일: 보통 차례에서는 통과했는데 섞어서 깨진 시험의 파일 */
export function filesToRecheck(base: TestRun, shuffled: TestRun): string[] {
  const passed = new Set(base.tests.filter((t) => t.outcome === "passed").map(keyOf));
  return [...new Set(shuffled.tests.filter((t) => t.outcome === "failed" && passed.has(keyOf(t))).map((t) => t.file))].sort();
}

/** 느린 시험을 다시 잴 파일: 보통 차례에서 기준을 넘은 시험(건너뛴 것 빼고)이 든 파일 */
export function slowFilesOf(base: TestRun, overMs: number): string[] {
  return [...new Set(base.tests.filter((t) => t.outcome !== "skipped" && t.ms > overMs).map((t) => t.file))].sort();
}

/** 보고서 하나: 보통 차례 결과(시간도 여기서), 씨앗마다 섞은 결과, 돌연변이 요약 */
export function auditOf(runner: string, base: TestRun, shuffles: readonly ShuffleRun[], opts: { overMs: number; mutation?: MutationSummary | null; shuffleSkipped?: string | null; machine?: MachineLoad | null; slowAgain?: TestRun | null }): AuditReport {
  const ran = base.tests.filter((t) => t.outcome !== "skipped");
  const totalMs = ran.reduce((s, t) => s + t.ms, 0);
  // 다시 재 통과한 시험만 작은 값을 쓴다: 다시 잴 때 깨졌으면(바빠서 한도를 넘는 등) 보통 차례 값을 그대로 둔다
  const again = new Map((opts.slowAgain?.tests ?? []).filter((t) => t.outcome === "passed").map((t) => [keyOf(t), t.ms]));
  const over = ran.filter((t) => t.ms > opts.overMs);
  const slow = over.map((t) => ({ ...t, ms: Math.min(t.ms, again.get(keyOf(t)) ?? t.ms) })).filter((t) => t.ms > opts.overMs).sort((a, b) => b.ms - a.ms);
  const slowMs = slow.reduce((s, t) => s + t.ms, 0);
  const passed = new Set(base.tests.filter((t) => t.outcome === "passed").map(keyOf));
  const order = new Map<string, TestRef & { seeds: number[] }>();
  const flaky = new Map<string, TestRef & { seeds: number[] }>();
  for (const s of shuffles) {
    const again = s.again ? failedIn(s.again) : new Set<string>();
    for (const t of s.run.tests) {
      if (t.outcome !== "failed" || !passed.has(keyOf(t))) continue;
      const into = again.has(keyOf(t)) ? order : flaky;
      const got = into.get(keyOf(t)) ?? { ...refOf(t), seeds: [] };
      got.seeds.push(s.seed);
      into.set(keyOf(t), got);
    }
  }
  // 한 씨앗에서라도 다시 깨졌으면 홀로 못 서는 시험이다(다른 씨앗에서 흔들렸어도)
  for (const k of order.keys()) flaky.delete(k);
  return {
    version: 1,
    runner,
    tests: ran.length,
    totalMs,
    slow: { overMs: opts.overMs, count: slow.length, ms: slowMs, share: totalMs ? slowMs / totalMs : 0, list: slow.map((t) => ({ ...refOf(t), ms: t.ms })), recheck: opts.slowAgain ? { files: new Set(opts.slowAgain.tests.map((t) => t.file)).size, dropped: over.length - slow.length } : null },
    shuffle: {
      seeds: shuffles.map((s) => s.seed),
      skipped: opts.shuffleSkipped ?? null,
      orderDependent: [...order.values()].sort(byFileName),
      flaky: [...flaky.values()].sort(byFileName),
      failingAnyway: base.tests.filter((t) => t.outcome === "failed").map(refOf).sort(byFileName),
    },
    mutation: opts.mutation ?? null,
    machine: opts.machine ?? null,
  };
}

/** 돌연변이 보고서에서 읽는 사실: 시험(id·파일·이름)과 돌연변이마다 상태·덮은 시험·죽인 시험 */
export type MutationFacts = {
  tests: readonly (TestRef & { id: string })[];
  mutants: readonly { status: string; coveredBy: readonly string[]; killedBy: readonly string[] }[];
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === "string");

/**
 * mutation-testing-report-schema(Stryker 등이 내는 표준 보고서)를 들어오는 경계에서 한 번 확인한다. 시험마다 덮고 죽인 것을 알려면 시험별 덮기(perTest)로 잰 보고서여야 한다.
 * 모르는 모양이면 조용히 0으로 세지 않고 까닭을 낸다(principle:data.fail-loudly)
 */
export function mutationFactsOf(report: unknown): { kind: "ok"; facts: MutationFacts } | { kind: "bad"; reason: string } {
  if (!isObj(report) || !isObj(report.files)) return { kind: "bad", reason: "files가 없어요(mutation-testing-report-schema 보고서가 아니에요)" };
  if (!isObj(report.testFiles)) return { kind: "bad", reason: "testFiles가 없어요: 시험마다 덮은 것을 알 수 없어요(Stryker면 coverageAnalysis: \"perTest\"로 다시 재요)" };
  const tests: (TestRef & { id: string })[] = [];
  for (const [file, tf] of Object.entries(report.testFiles)) {
    if (!isObj(tf) || !Array.isArray(tf.tests)) return { kind: "bad", reason: `testFiles["${file}"].tests가 목록이 아니에요` };
    for (const t of tf.tests) {
      if (!isObj(t) || typeof t.id !== "string" || typeof t.name !== "string") return { kind: "bad", reason: `testFiles["${file}"]의 시험에 id·name이 없어요` };
      tests.push({ id: t.id, file, name: t.name });
    }
  }
  const mutants: MutationFacts["mutants"][number][] = [];
  for (const [file, f] of Object.entries(report.files)) {
    if (!isObj(f) || !Array.isArray(f.mutants)) return { kind: "bad", reason: `files["${file}"].mutants가 목록이 아니에요` };
    for (const m of f.mutants) {
      if (!isObj(m) || typeof m.status !== "string") return { kind: "bad", reason: `files["${file}"]의 돌연변이에 status가 없어요` };
      const coveredBy = m.coveredBy ?? [], killedBy = m.killedBy ?? [];
      if (!strings(coveredBy) || !strings(killedBy)) return { kind: "bad", reason: `files["${file}"]의 돌연변이 coveredBy·killedBy가 글자 목록이 아니에요` };
      mutants.push({ status: m.status, coveredBy, killedBy });
    }
  }
  if (mutants.length && !mutants.some((m) => m.coveredBy.length)) return { kind: "bad", reason: "어느 돌연변이에도 coveredBy가 없어요: 시험별 덮기(perTest)로 잰 보고서가 아니에요" };
  return { kind: "ok", facts: { tests, mutants } };
}

export function mutationSummaryOf(facts: MutationFacts): MutationSummary {
  const status: Record<string, number> = {};
  const covers = new Map<string, number>(), kills = new Map<string, number>();
  for (const m of facts.mutants) {
    status[m.status] = (status[m.status] ?? 0) + 1;
    for (const id of new Set(m.coveredBy)) covers.set(id, (covers.get(id) ?? 0) + 1);
    if (m.status === "Killed") for (const id of new Set(m.killedBy)) kills.set(id, (kills.get(id) ?? 0) + 1);
  }
  const caught = (status.Killed ?? 0) + (status.Timeout ?? 0), seen = caught + (status.Survived ?? 0);
  return {
    status,
    coveredScore: seen ? caught / seen : null,
    tests: facts.tests.length,
    coversNoKill: facts.tests.filter((t) => (covers.get(t.id) ?? 0) > 0 && !kills.get(t.id)).map((t) => ({ ...refOf(t), covers: covers.get(t.id)! })).sort(byFileName),
    unmeasured: facts.tests.filter((t) => !covers.get(t.id)).length,
  };
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const line = (t: TestRef) => `${t.file} › ${t.name}`;

/** 사람이 읽는 글: 기준마다 센 수와 목록(느린 시험은 top개까지, all이면 다) */
export function renderAudit(r: AuditReport, opts: { top: number; all: boolean }): string {
  const out: string[] = [];
  out.push(`시험 ${r.tests}개 · 시간 합 ${sec(r.totalMs)} (${r.runner})${r.machine ? ` · 머신 부하 최고 ${r.machine.load1Max === null ? "못 잼" : r.machine.load1Max.toFixed(1)}, CPU ${r.machine.cpus}개` : ""}`);
  if (busyOf(r.machine)) out.push("머신이 바빴어요(부하가 CPU 수를 넘음): 시험이 CPU를 기다려 시간이 늘어나요. 시간 합과 느린 시험은 한가할 때 다시 재서 봐요.");
  out.push("");
  out.push(`느린 시험(${sec(r.slow.overMs)} 넘음): ${r.slow.count}개, ${sec(r.slow.ms)}(시간의 ${pct(r.slow.share)})`);
  if (r.slow.recheck) out.push(`  느린 시험이 든 파일 ${r.slow.recheck.files}개를 하나씩 차례로 다시 쟀어요: ${r.slow.recheck.dropped}개는 다시 재니 기준 아래라 뺐어요(바쁜 머신·옆 시험에 늘어난 것). 시간은 둘 중 작은 값이에요.`);
  const shown = opts.all ? r.slow.list : r.slow.list.slice(0, opts.top);
  for (const t of shown) out.push(`  ${sec(t.ms).padStart(7)}  ${line(t)}`);
  if (shown.length < r.slow.list.length) out.push(`  …${r.slow.list.length - shown.length}개 더(--all)`);
  if (r.slow.count) out.push("  줄일지는 리뷰로 정해요: 단언이 보지 않는 일(진짜 원천, 쓰지 않는 자식 프로세스, 큰 반복)을 덜어도 같은 단언과 옛 버그가 그대로 잡혀야 해요.");
  out.push("");
  const seeds = r.shuffle.seeds.join("·");
  if (r.shuffle.skipped) out.push(`홀로 못 서는 시험: 재지 않았어요(${r.shuffle.skipped}). 0개가 아니라 모르는 거예요.`);
  else if (!r.shuffle.seeds.length) out.push("홀로 못 서는 시험: 재지 않았어요(--seeds none). 0개가 아니라 모르는 거예요.");
  else out.push(`홀로 못 서는 시험(씨앗 ${seeds}로 섞으면 깨지고, 같은 씨앗으로 다시 돌려도 깨짐): ${r.shuffle.orderDependent.length}개`);
  for (const t of r.shuffle.orderDependent) out.push(`  씨앗 ${t.seeds.join("·")}  ${line(t)}`);
  if (r.shuffle.orderDependent.length) out.push(`  고쳐요: 시험마다 제 상태를 두고 시작해요. 같은 차례는 같은 씨앗으로 그 파일만 다시 돌려 봐요(${r.runner}).`);
  if (r.shuffle.flaky.length) {
    out.push(`흔들린 시험(섞어서 깨졌지만 같은 씨앗으로 다시 돌리면 통과: 차례가 아니라 시간·부하에 기대요): ${r.shuffle.flaky.length}개`);
    for (const t of r.shuffle.flaky) out.push(`  씨앗 ${t.seeds.join("·")}  ${line(t)}`);
  }
  if (r.shuffle.failingAnyway.length) {
    out.push(`보통 차례에서도 깨지는 시험(판정하지 않아요): ${r.shuffle.failingAnyway.length}개`);
    for (const t of r.shuffle.failingAnyway) out.push(`  ${line(t)}`);
  }
  out.push("");
  if (!r.mutation) out.push("덮는데 못 잡는 시험: 재지 않았어요(돌연변이 보고서를 --mutation <파일>로 주면 더해요. Stryker의 mutation-testing-report, 시험별 덮기 perTest).");
  else {
    const m = r.mutation;
    out.push(`덮는데 못 잡는 시험(돌연변이를 덮는데 하나도 못 죽임): ${m.coversNoKill.length}개 · 잰 시험 ${m.tests}개, 덮인 돌연변이를 잡은 몫 ${m.coveredScore === null ? "없음" : pct(m.coveredScore)}`);
    for (const t of m.coversNoKill) out.push(`  덮음 ${t.covers}  ${line(t)}`);
    if (m.coversNoKill.length) out.push("  지우거나 단언을 고쳐요: 그 시험이 지키는 행동이 바뀌어도 깨지지 않아요.");
    if (m.unmeasured) out.push(`  측정 밖(덮은 돌연변이 0, 판정하지 않음): ${m.unmeasured}개. 자식 프로세스로 도는 코드·글을 읽는 검사·상수 표가 여기 들어요.`);
  }
  out.push("");
  out.push("겹침(다른 시험이 다 잡는다)은 판정이 갈리지 않아 세지 않아요. 리뷰로 봐요.");
  return out.join("\n");
}
