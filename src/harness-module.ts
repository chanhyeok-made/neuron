/**
 * 계약: 바깥 하네스 모듈(HarnessModule). 다른 조직이 꾸러미를 다시 굽지 않고 하네스를 끼우는 꼴이다: 조직 값 harnesses가 모듈을 가리키고,
 * 문(src/frame.ts openDoor)이 조립을 받은 뒤 모듈마다 가져와(loadHarnessModules) 여기서 모양·계약 판을 보고 조립의 하네스 표 뒤에 붙인다(withHarnessModules, 순수).
 * 모듈은 꾸러미 이름을 가져오지 않아도 된다: 문이 of(door)에 틀의 문을 넘긴다(꾸러미 이름이 바뀌어도 모듈이 깨지지 않게, 타입만 가져오는 것은 돌 때 지워진다).
 * 글로 실리는 함수(script.functions, 번역)는 스스로 완결돼야 한다: 훅 때는 prepare가 입구 스크립트에 글로 실은 함수만 돌고 모듈은 다시 읽지 않는다.
 * 그 가운데 판정이 딱 갈리는 것(이름 있는 function 모양, 이름 겹침)은 받을 때 멈추고, 바깥 이름에 기대는지는 받을 때 가르지 않는다(까닭은 docs/harness-adapter.md "바깥 하네스 모듈").
 * 조정 대화 6480ba3499862d705631 차례 14·15
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:meta.versioned@2
 */
import type { Assembly, InstalledHarnesses } from "./assembly";
import { HARNESS_ID } from "./contracts/harness";
import type { HarnessProbe } from "./contracts/selftest";
import type { AgentAdapter } from "./setup/domain/agent";
import type { HarnessScript } from "./setup/domain/script";

/**
 * 하네스 모듈 계약의 판: 모듈이 맞춰 지은 판(contract)이 이것과 다르면 문이 까닭을 말하고 멈춘다.
 * 올리는 때: 모듈이 내는 모양(HarnessProbe·HarnessScript·HarnessRuntime·AgentAdapter, of가 받는 문의 이름)이 옛 모듈을 깨게 바뀔 때. 칸을 더하기만 하면(안 줘도 되는 칸) 올리지 않는다
 */
export const HARNESS_MODULE_CONTRACT = 1;

/** 모듈이 하네스 하나에 내는 것: 점검(probe), 입구 스크립트 몫(script), 지시 글·훅 파일 어댑터(agents, 어댑터 id → 어댑터, 다른 어댑터의 serves에 기대면 비워도 된다) */
export type HarnessParts = { readonly probe: HarnessProbe; readonly script: HarnessScript; readonly agents?: Readonly<Record<string, AgentAdapter>> };

/** 하네스 모듈의 기본 내보내기(export default): 맞춰 지은 계약 판과, 틀의 문(꾸러미의 "./frame" 길이 내는 것 그대로)을 받아 하네스 몫을 내는 함수 */
export type HarnessModule<Door = unknown> = { readonly contract: number; readonly of: (door: Door) => HarnessParts };

/** 가져온 모듈 하나(가리킴과 그 모듈의 기본 내보내기) */
export type LoadedHarnessModule = { readonly from: string; readonly value: unknown };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isFn = (x: unknown): x is (...a: never[]) => unknown => typeof x === "function";
/** 번역(factsOf·outputOf)은 입구가 바로 부르는 이름 있는 함수, 나머지 실을 함수는 async·생성기도 된다(옮겨도 이름이 남는 모양) */
const NAMED = /^function [A-Za-z_$][\w$]*\s*\(/;
const NAMED_ANY = /^(async\s+)?function\s*\*?\s*[A-Za-z_$][\w$]*\s*\(/;

/** 하네스 몫의 모양(순수): 틀이 부르는 칸만 본다. 틀리면 까닭들 */
function partsProblems(p: unknown): string[] {
  if (!isObj(p)) return ["of(door)가 { probe, script, agents? }를 내지 않았어요"];
  const out: string[] = [];
  const probe = p.probe, script = p.script;
  if (!isObj(probe) || typeof probe.id !== "string" || typeof probe.bin !== "string" || typeof probe.binEnv !== "string" || !isFn(probe.launch) || !Array.isArray(probe.instructionFiles) || !isFn(probe.userHooks) || !isFn(probe.hookInput) || !isFn(probe.hookOutput) || !Array.isArray(probe.requires)) out.push("probe가 HarnessProbe 모양이 아니에요(id·bin·binEnv·launch·instructionFiles·userHooks·hookInput·hookOutput·requires)");
  const h = isObj(script) ? script.harness : undefined;
  if (!isObj(script) || !isObj(h) || typeof h.id !== "string" || !isFn(h.factsOf) || !isFn(h.outputOf) || !isObj(script.conf) || !Array.isArray(script.functions) || !script.functions.every(isFn) || typeof script.runtime !== "string") out.push("script가 HarnessScript 모양이 아니에요(harness{id·factsOf·outputOf}·conf·functions·runtime)");
  else {
    if (!new RegExp(HARNESS_ID).test(h.id)) out.push(`하네스 id(${h.id})가 ${HARNESS_ID} 모양이 아니에요`);
    if (isObj(probe) && probe.id !== h.id) out.push(`probe.id(${String(probe.id)})와 script.harness.id(${h.id})가 달라요`);
    // 입구 설정(C)에는 하네스마다 제 id 칸 하나만 더한다: 다른 칸은 틀의 설정(C.files 등)이나 다른 하네스 칸을 덮는다
    const extra = Object.keys(script.conf as object).filter((k) => k !== h.id);
    if (extra.length) out.push(`script.conf에는 하네스 id 칸(${h.id}) 하나만 둬요: ${extra.join(", ")}`);
    // 입구 스크립트에는 이름으로 실린다: 화살표·메서드 모양은 옮기면 이름이 없거나 문법이 틀린다(harnessTableFunctions와 같은 판정을 모든 실을 함수에)
    const unnamed = [...[h.factsOf, h.outputOf].filter((f) => !NAMED.test(String(f))), ...(script.functions as unknown[]).filter((f) => isFn(f) && !NAMED_ANY.test(String(f)))].map((f) => (f as { name?: string }).name || "(이름 없음)");
    if (unnamed.length) out.push(`입구 스크립트에 실을 함수는 이름 있는 function 모양이어야 해요: ${[...new Set(unnamed)].join(", ")}`);
  }
  if (p.agents !== undefined && (!isObj(p.agents) || !Object.values(p.agents).every((a) => isObj(a) && typeof a.id === "string" && Array.isArray(a.serves) && isFn(a.edits)))) out.push("agents가 어댑터 id → AgentAdapter(id·serves·edits) 모양이 아니에요");
  return out;
}

/**
 * 조립의 하네스 표 뒤에 바깥 모듈의 하네스를 붙인다(순수, 판정은 경계에서 한 번): 계약 판·모양을 보고, 하네스 id·어댑터 id·실을 함수 이름이 이미 있으면 멈춘다(덮어쓰지 않는다).
 * door는 of에 넘길 틀의 문. 틀리면 가리킴마다의 까닭(사람이 읽을 글)
 */
export function withHarnessModules(a: Assembly, mods: readonly LoadedHarnessModule[], door: unknown): { ok: true; assembly: Assembly } | { ok: false; error: string } {
  if (!mods.length) return { ok: true, assembly: a };
  let hs: InstalledHarnesses = a.harnesses;
  const bad: string[] = [];
  for (const m of mods) {
    const v = m.value;
    if (!isObj(v) || typeof v.contract !== "number" || !isFn(v.of)) { bad.push(`${m.from}: 기본 내보내기가 { contract, of(door) } 모양이 아니에요`); continue; }
    if (v.contract !== HARNESS_MODULE_CONTRACT) { bad.push(`${m.from}: 하네스 모듈 계약 판 ${v.contract}에 맞춰 지었는데 이 꾸러미는 판 ${HARNESS_MODULE_CONTRACT}이에요(그 판의 계약 글 docs/harness-adapter.md "바깥 하네스 모듈"에 맞춰 모듈을 고쳐요)`); continue; }
    let parts: unknown;
    try { parts = (v.of as (d: unknown) => unknown)(door); } catch (e) { bad.push(`${m.from}: of(door)가 멈췄어요(${(e as Error)?.message ?? e})`); continue; }
    const probs = partsProblems(parts);
    if (probs.length) { bad.push(...probs.map((x) => `${m.from}: ${x}`)); continue; }
    const p = parts as HarnessParts, id = p.script.harness.id;
    if (hs.scripts.some((s) => s.harness.id === id) || hs.probes.some((x) => x.id === id)) { bad.push(`${m.from}: 하네스 id ${id}가 이미 있어요(덮어쓰지 않아요)`); continue; }
    // 같은 함수(틀의 받침 factsOfClaudeShape 등)를 여러 하네스가 같이 싣는 것은 된다: 다른 함수가 같은 이름일 때만 멈춘다(입구의 다른 함수와의 겹침은 prepare의 embedFunctions가 멈춘다)
    const had = new Map(hs.scripts.flatMap((s) => [s.harness.factsOf, s.harness.outputOf, ...s.functions]).map((f) => [f.name, f] as const));
    const clash = [p.script.harness.factsOf, p.script.harness.outputOf, ...p.script.functions].filter((f) => had.has(f.name) && had.get(f.name) !== f).map((f) => f.name);
    if (clash.length) { bad.push(`${m.from}: 입구 스크립트에 실을 함수 이름이 다른 하네스와 겹쳐요(${[...new Set(clash)].join(", ")}): 하네스마다 다른 이름을 둬요`); continue; }
    const agents = p.agents ?? {};
    const taken = Object.keys(agents).filter((k) => k in hs.agents);
    if (taken.length) { bad.push(`${m.from}: 어댑터 id ${taken.join(", ")}가 이미 있어요(덮어쓰지 않아요)`); continue; }
    if (hs.scripts.some((s) => Object.keys(s.conf).includes(id))) { bad.push(`${m.from}: 입구 설정 칸 ${id}를 다른 하네스가 이미 써요`); continue; }
    const all = { ...hs.agents, ...agents };
    // 이 하네스를 섬기는 어댑터가 없으면 지시 글이 하나도 서지 않는다(세울 것이 없는 하네스): 받을 때 멈춘다
    if (!Object.values(all).some((x) => x.serves.includes(id))) { bad.push(`${m.from}: 하네스 ${id}를 섬기는 어댑터가 없어요(agents에 serves가 ${id}를 품은 어댑터를 둬요)`); continue; }
    hs = { probes: [...hs.probes, p.probe], scripts: [...hs.scripts, p.script], agents: all };
  }
  return bad.length ? { ok: false, error: `조직 값 harnesses의 하네스 모듈을 끼우지 못했어요: ${bad.join("; ")}` } : { ok: true, assembly: { ...a, harnesses: hs } };
}
