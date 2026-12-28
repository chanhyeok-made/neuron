/**
 * 지시 글 재기(neuron eval)의 계약과 판정(순수): 시나리오 묶음의 모양, 그 모양 확인, 통과율의 95% 구간(wilson), 전·뒤 판을 나란히 놓은 보고서.
 * 틀은 무엇을 재는지 모른다: 재는 글(지시 글 한 곳, 도구 설명 하나)을 어디에 넣을지, 가짜 도구가 무엇을 돌려줄지, 무엇이 통과인지는 묶음(끼울 자리)이 정한다.
 * 본보기: stablyai/orca e955bff src/cli/bot-orchestration-eval/(채점은 실패 까닭 목록, 인프라 실패는 세지 않는다, wilson 구간, 비용 합계)
 * 조정 전화 대화 25eb664a00d61493f95b 차례 1(orca에서 가져올 것 3)
 * @intent principle:meta.measure@3 principle:meta.quality-over-cost@1 principle:code.decisive-checks@1 principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */

/** 모델이 부른 도구 하나: 가짜 도구가 받아 적는다 */
export type EvalCall = { readonly tool: string; readonly input: Readonly<Record<string, unknown>> };

/** 시나리오 한 번이 남긴 것: 도구 부름(차례대로), 모델의 마지막 말, 모델을 부른 수, 어떻게 끝났나 */
export type Transcript = {
  readonly calls: readonly EvalCall[];
  readonly reply: string;
  readonly steps: number;
  /** end: 모델이 도구를 더 부르지 않고 끝냄 · step_limit: 걸음 상한에 닿음 */
  readonly stop: "end" | "step_limit";
};

/**
 * 가짜 도구(끼울 자리, 도구의 주인이 낸다): 모델에 보일 이름·설명·입력 모양과, 부름을 받아 돌려줄 글.
 * 틀이 부름을 받아 적고(Transcript.calls), answer는 돌려줄 글만 짓는다. 바깥에 아무것도 쓰지 않는다
 */
export type EvalTool = {
  readonly name: string;
  readonly description: string;
  /** 입력 모양(JSON Schema 객체) */
  readonly input: Readonly<Record<string, unknown>>;
  /** 부름 하나에 돌려줄 글. before는 이 부름 앞의 부름들(같은 번) */
  readonly answer: (input: Readonly<Record<string, unknown>>, before: readonly EvalCall[]) => string;
};

/** 시나리오 하나(끼울 자리): 사람이 하는 말, 채점(빈 목록이 통과, 아니면 실패 까닭), 걸음 상한 */
export type EvalScenario = {
  readonly id: string;
  readonly says: string;
  readonly check: (t: Transcript) => readonly string[];
  /** 모델을 부를 수 상한(기본 EVAL_DEFAULTS.maxSteps) */
  readonly maxSteps?: number;
};

/**
 * 시나리오 묶음(묶음 파일의 default export). 재는 글 하나를 받아 모델이 받을 지시 글과 도구를 짓는다(build).
 * 몇 번 돌리나·어느 모델은 우리 층의 값이라 묶음이 기본값을 두고 명령의 --runs·--model이 이긴다
 */
export type EvalSuite = {
  /** 무엇을 재나 한 줄 */
  readonly about: string;
  readonly build: (text: string) => { readonly system: string; readonly tools: readonly EvalTool[] };
  readonly scenarios: readonly EvalScenario[];
  readonly runs?: number;
  readonly model?: string;
  /** 재기 한 번에 쓸 돈의 상한($). 명령의 --max-usd가 이긴다(기본 EVAL_DEFAULTS.maxUsd) */
  readonly maxUsd?: number;
};

export const EVAL_DEFAULTS = { runs: 3, maxSteps: 6, concurrency: 4, maxUsd: 1 } as const;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** 묶음 파일이 낸 값의 모양 문제(들어오는 경계에서 한 번). 빈 목록이면 EvalSuite다 */
export function suiteProblems(x: unknown): string[] {
  if (!isObj(x)) return ["묶음 파일의 default export가 객체가 아니에요"];
  const out: string[] = [];
  if (typeof x.about !== "string" || !x.about) out.push("about(무엇을 재나 한 줄)이 없어요");
  if (typeof x.build !== "function") out.push("build(재는 글 → { system, tools })가 함수가 아니에요");
  if (x.runs !== undefined && !(Number.isInteger(x.runs) && (x.runs as number) > 0)) out.push("runs는 1 이상의 정수예요");
  if (x.model !== undefined && (typeof x.model !== "string" || !x.model)) out.push("model은 빈 글이 아니어야 해요");
  if (x.maxUsd !== undefined && !(typeof x.maxUsd === "number" && Number.isFinite(x.maxUsd) && x.maxUsd > 0)) out.push("maxUsd는 0보다 큰 수예요");
  if (!Array.isArray(x.scenarios) || !x.scenarios.length) out.push("scenarios가 비었어요(하나 이상)");
  else {
    const ids = new Set<string>();
    x.scenarios.forEach((s, i) => {
      if (!isObj(s) || typeof s.id !== "string" || !s.id) { out.push(`scenarios[${i}]: id가 없어요`); return; }
      if (ids.has(s.id)) out.push(`scenarios[${i}]: id ${s.id}가 겹쳐요`);
      ids.add(s.id);
      if (typeof s.says !== "string" || !s.says) out.push(`${s.id}: says(사람이 하는 말)가 없어요`);
      if (typeof s.check !== "function") out.push(`${s.id}: check가 함수가 아니에요`);
      if (s.maxSteps !== undefined && !(Number.isInteger(s.maxSteps) && (s.maxSteps as number) > 0)) out.push(`${s.id}: maxSteps는 1 이상의 정수예요`);
    });
  }
  return out;
}

/** build가 지은 것의 모양 문제(재는 글마다 한 번, 돌리기 전에) */
export function builtProblems(x: unknown): string[] {
  if (!isObj(x)) return ["build가 객체를 돌려주지 않았어요"];
  const out: string[] = [];
  if (typeof x.system !== "string") out.push("build의 system이 글이 아니에요");
  if (!Array.isArray(x.tools)) return [...out, "build의 tools가 배열이 아니에요"];
  const names = new Set<string>();
  x.tools.forEach((t, i) => {
    if (!isObj(t) || typeof t.name !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(t.name)) { out.push(`tools[${i}]: name은 영문·숫자·_-로 64자까지예요`); return; }
    if (names.has(t.name)) out.push(`tools[${i}]: 이름 ${t.name}이 겹쳐요`);
    names.add(t.name);
    if (typeof t.description !== "string") out.push(`${t.name}: description이 글이 아니에요`);
    if (!isObj(t.input) || t.input.type !== "object") out.push(`${t.name}: input은 type이 object인 JSON Schema예요`);
    if (typeof t.answer !== "function") out.push(`${t.name}: answer가 함수가 아니에요`);
  });
  return out;
}

/** 모델 한 번 부름의 쓴 양. costUsd는 공급자가 알려 준 돈이고, 알려 주지 않으면 null(짐작하지 않는다) */
export type Usage = { readonly inputTokens: number; readonly outputTokens: number; readonly costUsd: number | null };

/** 시나리오 한 번의 결과: 채점 실패 까닭(빈 목록이 통과), 인프라 실패(모델·도구 부르기가 깨짐: 세지 않는다), 쓴 양의 합 */
export type EvalRun = {
  readonly variant: string;
  readonly scenario: string;
  readonly run: number;
  readonly failures: readonly string[];
  readonly infrastructure: string | null;
  readonly usage: readonly Usage[];
  readonly transcript: Transcript | null;
};

/** 통과율의 95% Wilson 구간(정수 %). 돌린 수가 적으면 넓다 */
export function wilson(passed: number, total: number): [number, number] {
  if (total === 0) return [0, 100];
  const z = 1.96;
  const p = passed / total;
  const center = p + (z * z) / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
  const scale = 1 + (z * z) / total;
  // 0 둘레의 반올림이 -0을 내지 않게 0~100으로 묶는다
  return [Math.max(0, Math.round((100 * (center - margin)) / scale)), Math.min(100, Math.round((100 * (center + margin)) / scale))];
}

/** 칸 하나(한 판의 한 시나리오, 또는 합계): 채점한 수·통과 수·구간·인프라에 잃은 수 */
export type Rate = { readonly passed: number; readonly graded: number; readonly low: number; readonly high: number; readonly infrastructure: number };

export function rateOf(runs: readonly EvalRun[]): Rate {
  const graded = runs.filter((r) => !r.infrastructure);
  const passed = graded.filter((r) => !r.failures.length).length;
  const [low, high] = wilson(passed, graded.length);
  return { passed, graded: graded.length, low, high, infrastructure: runs.length - graded.length };
}

/** 쓴 양의 합. 돈은 모든 부름이 알려 준 때만 합이고, 하나라도 모르면 모른 부름 수를 함께 낸다(0으로 메우지 않는다) */
export type Spent = { readonly calls: number; readonly inputTokens: number; readonly outputTokens: number; readonly costUsd: number; readonly costUnknown: number };

export function spentOf(runs: readonly EvalRun[]): Spent {
  const all = runs.flatMap((r) => r.usage);
  return {
    calls: all.length,
    inputTokens: all.reduce((s, u) => s + u.inputTokens, 0),
    outputTokens: all.reduce((s, u) => s + u.outputTokens, 0),
    costUsd: all.reduce((s, u) => s + (u.costUsd ?? 0), 0),
    costUnknown: all.filter((u) => u.costUsd === null).length,
  };
}

/** 두 칸이 갈렸나: 채점한 수가 있고 두 구간이 겹치지 않을 때만(겹치면 돌린 수로는 가르지 못한다) */
export const apart = (a: Rate, b: Rate): boolean => a.graded > 0 && b.graded > 0 && (a.high < b.low || b.high < a.low);

export type EvalReport = {
  readonly about: string;
  readonly model: string;
  readonly runs: number;
  /** 판 이름(차례대로: 전, 뒤) */
  readonly variants: readonly string[];
  readonly rows: readonly { readonly scenario: string; readonly rates: readonly Rate[]; readonly apart: boolean }[];
  readonly total: { readonly rates: readonly Rate[]; readonly apart: boolean };
  readonly spent: { readonly byVariant: readonly Spent[]; readonly all: Spent };
  /** 돈 상한에 닿아 돌리지 않은 번의 수와 그 상한. null이면 다 돌렸다 */
  readonly capped: { readonly maxUsd: number; readonly unrun: number } | null;
  readonly results: readonly EvalRun[];
};

export function reportOf(about: string, model: string, runs: number, variants: readonly string[], scenarios: readonly string[], results: readonly EvalRun[], capped: EvalReport["capped"] = null): EvalReport {
  const pick = (v: string, s?: string) => results.filter((r) => r.variant === v && (s === undefined || r.scenario === s));
  const rowOf = (s?: string) => {
    const rates = variants.map((v) => rateOf(pick(v, s)));
    return { rates, apart: rates.length === 2 && apart(rates[0]!, rates[1]!) };
  };
  return {
    about, model, runs, variants,
    rows: scenarios.map((s) => ({ scenario: s, ...rowOf(s) })),
    total: rowOf(),
    spent: { byVariant: variants.map((v) => spentOf(pick(v))), all: spentOf(results) },
    capped,
    results,
  };
}

/** 고정폭 터미널에서 보이는 너비: 한글·한자·전각은 두 칸 */
const widthOf = (s: string) => [...s].reduce((n, ch) => n + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1), 0);
const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - widthOf(s)));
const cell = (r: Rate) => `${r.passed}/${r.graded} [${r.low}-${r.high}%]${r.infrastructure ? ` 인프라 ${r.infrastructure}` : ""}`;
const money = (s: Spent) => `$${s.costUsd.toFixed(4)}${s.costUnknown ? ` + 모름 ${s.costUnknown}번` : ""}`;
const spentLine = (label: string, s: Spent) => `${label}: 부름 ${s.calls}번, 토큰 들어감 ${s.inputTokens} · 나옴 ${s.outputTokens}, 돈 ${money(s)}`;

/** 사람이 읽는 보고서: 시나리오마다 판을 나란히(통과/채점 [95% 구간]), 갈린 줄에 표시, 쓴 양, 실패와 인프라 까닭 */
export function renderReport(r: EvalReport): string {
  const width = Math.max(8, ...r.rows.map((x) => widthOf(x.scenario))) + 2;
  const colW = Math.max(...r.variants.map(widthOf), 22) + 2;
  const head = `${pad("", width)}${r.variants.map((v) => pad(v, colW)).join("")}`;
  const line = (name: string, rates: readonly Rate[], isApart: boolean) => `${pad(name, width)}${rates.map((x) => pad(cell(x), colW)).join("")}${isApart ? "갈림" : ""}`.trimEnd();
  const failed = r.results.filter((x) => !x.infrastructure && x.failures.length).map((x) => `- ${x.variant} ${x.scenario} #${x.run}: ${x.failures.join("; ")}`);
  const broken = r.results.filter((x) => x.infrastructure).map((x) => `- ${x.variant} ${x.scenario} #${x.run}: ${x.infrastructure}`);
  return [
    `지시 글 재기: ${r.about}`,
    `모델 ${r.model}, 시나리오마다 판마다 ${r.runs}번. 칸은 통과/채점 [95% 구간]이고, "갈림"은 두 구간이 겹치지 않는 줄이에요`,
    "",
    head.trimEnd(),
    ...r.rows.map((x) => line(x.scenario, x.rates, x.apart)),
    line("합계", r.total.rates, r.total.apart),
    "",
    ...r.variants.map((v, i) => spentLine(v, r.spent.byVariant[i]!)),
    spentLine("모두", r.spent.all),
    ...(r.capped ? [`돈 상한 $${r.capped.maxUsd}에 닿아 ${r.capped.unrun}번을 돌리지 않았어요: 칸마다 채점한 수가 다를 수 있어요`] : []),
    ...(failed.length ? ["", "실패:", ...failed] : []),
    ...(broken.length ? ["", "인프라(채점하지 않음):", ...broken] : []),
  ].join("\n");
}
