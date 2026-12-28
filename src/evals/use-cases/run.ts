/**
 * 지시 글 재기 돌리기: 판(재는 글)마다 묶음의 build로 지시 글·가짜 도구를 짓고, 시나리오마다 여러 번 모델과 주고받아(도구 부름은 가짜 도구가 받아 적고 답한다) 채점한다.
 * 모델이 깨지면 그 번만 인프라 실패로 두고 나머지는 이어 간다(돈을 쓴 번을 버리지 않는다). 채점이 던지면 묶음의 탈이라 그 번을 인프라로 두고 까닭을 적는다. 판정·보고서는 domain(reportOf)
 * @intent principle:meta.measure@3 principle:code.contain-failure@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { builtProblems, EVAL_DEFAULTS, type EvalCall, type EvalReport, type EvalRun, type EvalScenario, type EvalSuite, type EvalTool, reportOf, type Transcript, type Usage } from "../domain/eval";
import type { EvalModel, ModelMessage } from "../ports";

export type Variant = { readonly label: string; readonly text: string };

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 시나리오 한 번: 모델이 도구를 그만 부르거나 걸음 상한에 닿을 때까지 */
async function once(model: EvalModel, system: string, tools: readonly EvalTool[], s: EvalScenario): Promise<{ transcript: Transcript | null; usage: Usage[]; infrastructure: string | null }> {
  const usage: Usage[] = [];
  const calls: EvalCall[] = [];
  const messages: ModelMessage[] = [{ role: "user", text: s.says }];
  const shown = tools.map((t) => ({ name: t.name, description: t.description, input: t.input }));
  const max = s.maxSteps ?? EVAL_DEFAULTS.maxSteps;
  let reply = "";
  for (let step = 1; step <= max; step++) {
    let turn;
    try { turn = await model.turn({ system, messages, tools: shown }); } catch (e) { return { transcript: null, usage, infrastructure: `모델 부르기 ${step}번째: ${why(e)}` }; }
    usage.push(turn.usage);
    reply = turn.text;
    if (!turn.calls.length) return { transcript: { calls, reply, steps: step, stop: "end" }, usage, infrastructure: null };
    messages.push({ role: "assistant", text: turn.text, calls: turn.calls });
    for (const c of turn.calls) {
      const tool = tools.find((t) => t.name === c.tool);
      const before = [...calls];
      calls.push({ tool: c.tool, input: c.input });
      let text: string;
      // 없는 도구를 부른 것은 모델의 일이라 채점에 남기고 모델에 알린다
      if (!tool) text = `없는 도구예요: ${c.tool}`;
      else try { text = tool.answer(c.input, before); } catch (e) { return { transcript: null, usage, infrastructure: `가짜 도구 ${c.tool}가 던졌어요: ${why(e)}` }; }
      messages.push({ role: "tool", id: c.id, text });
    }
  }
  return { transcript: { calls, reply, steps: max, stop: "step_limit" }, usage, infrastructure: null };
}

/** 일을 size개씩 나란히 돌린다(차례는 받은 차례 그대로 돌려준다). full이 참이 되면 새 일을 시작하지 않고 도는 일만 끝까지 받는다: 돌려준 수가 적으면 나머지는 돌리지 않은 것이다 */
async function pool<T>(jobs: readonly (() => Promise<T>)[], size: number, full: () => boolean): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => { while (next < jobs.length && !full()) { const i = next++; out[i] = await jobs[i]!(); } }));
  return out;
}

export async function runEval(model: EvalModel, suite: EvalSuite, variants: readonly Variant[], opts: { runs: number; concurrency?: number; only?: readonly string[]; maxUsd?: number; begin?: () => void; say?: (line: string) => void }): Promise<EvalReport> {
  const say = opts.say ?? (() => {});
  const scenarios = suite.scenarios.filter((s) => !opts.only?.length || opts.only.includes(s.id));
  const missing = (opts.only ?? []).filter((id) => !suite.scenarios.some((s) => s.id === id));
  if (missing.length) throw new Error(`묶음에 없는 시나리오예요: ${missing.join(", ")}`);
  if (!variants.length) throw new Error("재는 글이 없어요(--before·--after)");
  // 판마다 build를 먼저 다 돌려 본다: 모양이 틀렸으면 돈을 쓰기 전에 멈춘다
  const built = variants.map((v) => {
    const b = suite.build(v.text);
    const problems = builtProblems(b);
    if (problems.length) throw new Error(`${v.label} 판의 build: ${problems.join("; ")}`);
    return { variant: v, ...b };
  });
  let spent = 0;
  // 번 → 시나리오 → 판 차례: 돈 상한에 닿아 멈춰도 두 판이 고르게 돌아 견줄 수 있다
  const jobs = Array.from({ length: opts.runs }, (_, i) => i).flatMap((i) => scenarios.flatMap((s) => built.map((b) => async (): Promise<EvalRun> => {
    const r = await once(model, b.system, b.tools, s);
    spent += r.usage.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
    let failures: readonly string[] = [];
    let infrastructure = r.infrastructure;
    if (r.transcript) try { failures = s.check(r.transcript); } catch (e) { infrastructure = `채점이 던졌어요: ${why(e)}`; }
    say(`${b.variant.label} ${s.id} #${i + 1}: ${infrastructure ? `인프라 ${infrastructure}` : failures.length ? `실패 ${failures.join("; ")}` : "통과"}`);
    return { variant: b.variant.label, scenario: s.id, run: i + 1, failures, infrastructure, usage: r.usage, transcript: r.transcript };
  })));
  say(`${model.name}로 ${jobs.length}번 돌려요(판 ${variants.length} × 시나리오 ${scenarios.length} × ${opts.runs}번)`);
  // 여기부터 돈을 쓴다
  opts.begin?.();
  const max = opts.maxUsd;
  const results = await pool(jobs, opts.concurrency ?? EVAL_DEFAULTS.concurrency, () => max !== undefined && spent >= max);
  const unrun = jobs.length - results.length;
  return reportOf(suite.about, model.name, opts.runs, variants.map((v) => v.label), scenarios.map((s) => s.id), results, max !== undefined && unrun > 0 ? { maxUsd: max, unrun } : null);
}
