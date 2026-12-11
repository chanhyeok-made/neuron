/**
 * 새 그리기 나란히(걸음 2): 같은 선언과 같은 compose를 두 원천으로 돌려 파일마다 견준다. 지금 길은 이 저장소의 원천 포트, 새 길은 neuron 원천 어댑터다.
 * 그리는 코드는 하나라서(모듈 17개·하네스 어댑터 그대로) 다름은 입력(원천에서 읽은 문서)의 다름뿐이다. 막는 판정(JUDGES)은 판정마다 훅을 따로 견준다(걸음 2 기준: 판정 결과도 비교).
 * 견줄 두 쪽이 모두 비어 있지 않아야 뜻이 있다: 어느 쪽이든 못 읽은 문서가 있으면 견주지 않고 그 목록을 돌려준다(빈 견줌을 같음으로 세지 않는다)
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:code.one-implementation@1
 */
import type { ToolSpec } from "../../contracts/tool";
import { compose } from "../compose";
import type { DnaConfig } from "../domain/config";
import { planEdits } from "../domain/edit";
import { unreadable } from "../domain/facts";
import { compareJudgeTables, compareToolHooks, JUDGE_ITEMS, judgeTableOfItems, type JudgeTableDiff, type ToolHookDiff } from "../domain/hook-items";
import { worklogPackOf } from "../modules/worklog";
import { type JudgeId, judgeNeeds, JUDGES } from "../domain/judges";
import type { Hook } from "../domain/setup";
import type { DnaModule } from "../domain/module";
import { judgeMadeOf, MODULES } from "../modules";
import type { DocSource, Ports } from "../ports";
import { gatherFacts } from "./facts";

/** 파일 하나의 다름: 한쪽에만 있는 줄 수와 처음 다른 줄(사람이 읽을 첫 실마리) */
export type FileDiff = { path: string; onlyNow: number; onlyNeuron: number; first?: { now?: string; neuron?: string } };
/** 판정 하나의 다름: 그 판정의 훅(때·명령·기다림) 가운데 한쪽에만 있는 것 */
export type JudgeDiff = { judge: JudgeId; onlyNow: string[]; onlyNeuron: string[] };
export type RenderDiff =
  | { ok: true; files: number; same: number; differ: FileDiff[]; onlyNow: string[]; onlyNeuron: string[]; judges: number; judgeDiffer: JudgeDiff[]; hookItems?: JudgeTableDiff; toolHooks?: ToolHookDiff }
  | { ok: false; unreadNow: string[]; unreadNeuron: string[] };

/**
 * 그린 것: 파일들(경로 → 글, 지금 파일을 모르는 것으로 두고(새로 짓는 꼴) 판 표시는 빼서 두 길이 같은 바탕에서 견준다)과 판정마다의 훅.
 * 훅은 고른 하네스의 파일로도 나오지만, 판정으로 따로 견주어 고르지 않은 하네스에 실릴 훅까지 본다
 */
export type Drawn = { files: ReadonlyMap<string, string>; judges: ReadonlyMap<JudgeId, readonly string[]>; hookItems?: JudgeTableDiff };
/** 순수: 자리와 서버(POST /v1/renders)가 같은 함수로 그린다(principle:code.one-implementation) */
export function drawn(c: DnaConfig, facts: Parameters<typeof compose>[1], d: Draw = { modules: MODULES }): Drawn {
  const made = compose(c, facts, d.modules, d.agents);
  const files = new Map(planEdits(made.edits, () => null, null).filter((ch) => ch.kind !== "delete").map((ch) => [ch.path, ch.text]));
  const line = (h: Hook) => `${h.event} ${h.run}${h.async ? " async" : ""}${h.timeoutSec ? ` ${h.timeoutSec}s` : ""}`;
  const judges = new Map((Object.keys(JUDGES) as JudgeId[]).map((j) => [j, made.setup.hooks.filter((h) => h.judge === j).map(line)]));
  // 걸음 6a 나란히: 판정 8개를 항목(when 식)으로 그린 표와 모듈 표(JUDGES.on)를 같은 선언·만든 설정에 견준다
  const m = judgeMadeOf(c, made.setup);
  const hookItems = compareJudgeTables(judgeNeeds({ config: c, made: m }), judgeTableOfItems(JUDGE_ITEMS, c, m));
  return { files, judges, hookItems };
}

/** 한쪽에만 있는 것(여러 벌 집합) */
const minus = (a: readonly string[], b: readonly string[]) => { const left = [...b]; return a.filter((x) => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; }); };

/** 두 글의 줄 다름(차례 무시 여러 벌 집합): 한쪽에만 있는 줄 수와 처음 다른 줄 */
export function lineDiff(path: string, now: string, neuron: string): FileDiff {
  const count = (t: string) => t.split("\n").reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>());
  const a = count(now), b = count(neuron);
  let onlyNow = 0, onlyNeuron = 0;
  for (const [l, n] of a) onlyNow += Math.max(0, n - (b.get(l) ?? 0));
  for (const [l, n] of b) onlyNeuron += Math.max(0, n - (a.get(l) ?? 0));
  const x = now.split("\n"), y = neuron.split("\n");
  const i = x.findIndex((l, k) => l !== y[k]);
  const at = i < 0 ? (x.length !== y.length ? Math.min(x.length, y.length) : -1) : i;
  return { path, onlyNow, onlyNeuron, ...(at >= 0 ? { first: { now: x[at], neuron: y[at] } } : {}) };
}

/** 그리는 것: 모듈과 하네스 어댑터(기본은 조립의 것, 시험은 작은 것) */
export type Draw = { modules: readonly DnaModule[]; agents?: Parameters<typeof compose>[3] };

/**
 * neuron 길의 원천: 문서 읽기(read·stamps)만 neuron에서, 키 사실(키 모습·남은 날·이름·고칠 수 있나·놓인 공간)은 지금 원천 키에서.
 * 견주는 것은 문서 입력이고, 키 사실은 에이전트가 계속 쓰는 원천 키의 것이라 두 길이 같다. 키 사실까지 neuron에서 찾으면 없는 것을 다름으로 센다
 * (2026-12-09 선언 없는 자리 셋에서 키가 가리키는 제품 공간 줄이 neuron 쪽에만 빠졌다, 대화 fef971cb6daa4f9d804d 차례 4)
 */
export function neuronPath(now: DocSource | null, neuron: DocSource): DocSource {
  if (!now) return neuron;
  const from = <S extends DocSource, K extends keyof DocSource>(s: S, k: K): Partial<DocSource> => (s[k] ? { [k]: (s[k] as (...a: unknown[]) => unknown).bind(s) } : {});
  return { read: neuron.read.bind(neuron), ...from(neuron, "stamps"), ...from(now, "whoami"), ...from(now, "daysLeft"), ...from(now, "keyName"), ...from(now, "writable"), ...from(now, "space") } as DocSource;
}

/** neuron 항목 읽기(걸음 6c 도구 훅 나란히): 주면 도구 묶음 훅을 neuron의 종류 hook 항목과 견준다 */
export type NeuronItems = () => Promise<readonly { id: string; kind: string; body: unknown }[]>;

export async function renderDiff(c: DnaConfig, p: Ports, neuron: DocSource, tools: readonly ToolSpec[] = [], d: Draw = { modules: MODULES }, items?: NeuronItems): Promise<RenderDiff> {
  const [fNow, fNeuron] = await Promise.all([gatherFacts(c, p, d.modules, tools), gatherFacts(c, { ...p, docs: (s) => neuronPath(p.docs(s), neuron) }, d.modules, tools)]);
  const unreadNow = unreadable(fNow), unreadNeuron = unreadable(fNeuron);
  if (unreadNow.length || unreadNeuron.length) return { ok: false, unreadNow, unreadNeuron };
  const r = compareDrawn(drawn(c, fNow, d), drawn(c, fNeuron, d));
  const pack = items ? worklogPackOf(c) : null;
  if (!pack || !items) return r;
  // 지금 길의 묶음 훅(packHooks가 옮긴 것)과 도구가 낸 항목을 견준다. 그리는 코드는 하나라 지금 길의 compose를 다시 쓴다
  const made = compose(c, fNow, d.modules, d.agents);
  // 세션 프로젝트 자리에서만 도는 훅(scope project)은 그리기가 문(gate)을 앞에 붙인다: 문은 항목이 아니라 그리기 몫이라 떼고 견준다
  const packHooks = made.setup.hooks.flatMap((h) => { const at = h.by === "worklog" ? h.run.indexOf(`${pack.dir}/`) : -1; return at < 0 ? [] : [{ ...h, run: h.run.slice(at) }]; });
  return { ...r, toolHooks: compareToolHooks(packHooks, await items(), pack, c, judgeMadeOf(c, made.setup)) };
}

/** 두 그린 것의 견줌(순수): 파일마다 줄 다름, 판정마다 훅 다름. 지금 길과 neuron 길(자리에서 그린 것이든 서버가 그린 것이든)을 같은 셈으로 센다 */
export function compareDrawn(now: Drawn, neu: Drawn): Extract<RenderDiff, { ok: true }> {
  const a = now.files, b = neu.files;
  const differ: FileDiff[] = [];
  let same = 0;
  for (const [path, text] of a) {
    const t = b.get(path);
    if (t === undefined) continue;
    if (t === text) same++; else differ.push(lineDiff(path, text, t));
  }
  const judgeDiffer = [...now.judges].flatMap(([judge, x]): JudgeDiff[] => {
    const y = neu.judges.get(judge) ?? [];
    const onlyNow = minus(x, y), onlyNeuron = minus(y, x);
    return onlyNow.length || onlyNeuron.length ? [{ judge, onlyNow, onlyNeuron }] : [];
  });
  return { ok: true, files: a.size, same, differ, onlyNow: [...a.keys()].filter((k) => !b.has(k)), onlyNeuron: [...b.keys()].filter((k) => !a.has(k)), judges: now.judges.size, judgeDiffer, ...(now.hookItems ? { hookItems: now.hookItems } : {}) };
}
