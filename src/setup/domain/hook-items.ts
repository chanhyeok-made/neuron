/**
 * 훅을 항목으로(걸음 6a, 순수): neuron 종류 hook(판 1)의 모양, 켜지는 조건(when)의 사실 이름 정본 목록, 판정 8개를 우리 층 항목으로 쓴 값,
 * 항목에서 판정 표를 그리고 승인·pin이 어긋난 항목을 빼는 셈. 설계는 작업 문서 0bf8b7ed(걸음 6 절과 계약 주인 답 반영 절)
 * - 칸은 틀이다(도구·조직 이름을 모른다). 판정 8개의 값(JUDGE_ITEMS)은 우리 층 데이터이고, 나란히 기간 동안 judges.ts JUDGES와 같아야 한다(render diff가 견준다)
 * - when은 모델이 풀지 않는 작은 식이다: 사실 이름(WHEN_FACTS)과 all·any·not만
 * - onFail은 훅 자체가 실패하거나 시간을 넘겼을 때의 동작이고(기본값 없음), 훅이 내는 막음 판정은 mayBlock이 따로 말한다(대화 6fb7923ad9a847cff322 차례 2)
 * - 실행 파일을 부르는 항목(call.command)은 승인과 pin이 맞아야 그려진다. 안 맞으면 그리지 않고, onFail=block이면 세션을 멈출 까닭으로 낸다(조건 1, 대화 630a2a0ffa1e1b0a7581 차례 2)
 * @intent principle:code.policy-as-data@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:code.side-by-side@1
 */
import { type Moment, MOMENTS, type Need, NEEDS } from "../../contracts/harness";
import type { NeuronConfig } from "./config";
import { type JudgeId, type JudgeMade, type JudgeNeed, judgeNeeds, JUDGES } from "./judges";
import type { FileEdit } from "./edit";
import { hookIdOf } from "./hook-dispatch";
import { ignoreSessionFiles } from "./session-files";
import type { Hook } from "./setup";
import { PLACE_DIR } from "../../contracts/place";
import { checkHookApproval, HOOK_APPROVAL_KIND, type HookApproval, type HookPin, REL } from "../../contracts/hook-approval";

export const HOOK_KIND = "hook";
/**
 * 하네스 때가 아닌 자리의 사건(걸음 6d): 이 사건에 단 훅 항목은 하네스 훅 표에 싣지 않고, 자리가 그 사건을 만날 때 꾸러미 안 동작(builtin)으로 부른다.
 * approval-wanted: 실행 파일을 부르는 훅 항목이 아직 사람의 처음 켜기 승인을 받지 못했다(그 항목이 neuron에 있고 승인 기록이 없다)
 */
export const HOOK_EVENTS = ["approval-wanted"] as const;
export type HookEvent = (typeof HOOK_EVENTS)[number];
const isEvent = (m: unknown): m is HookEvent => (HOOK_EVENTS as readonly unknown[]).includes(m);

/**
 * when 식의 사실 이름(정본 목록, 대화 630a2a0ffa1e1b0a7581 차례 2의 조건 3): 선언과 만든 설정에서 나오는 참/거짓 하나씩. 이름을 더하면 여기에만 더한다
 */
export const WHEN_FACTS = {
  /** 세션 메모리 부분이 켜짐(session.memory) */
  memory: (c: NeuronConfig) => !!c.session?.memory,
  /** 받은 작업 요청함이 있음(feedback.inbox) */
  inbox: (c: NeuronConfig) => !!c.feedback?.inbox,
  /** 작업 기록 부분이 켜짐(worklog) */
  worklog: (c: NeuronConfig) => !!c.worklog,
  /** 의도 원천이 있음(하네스 입구, intent) */
  intent: (c: NeuronConfig) => !!c.intent,
  /** 의도 원천에 .dna 문서가 있음(intent.home) */
  "intent-home": (c: NeuronConfig) => !!c.intent?.home,
  /** 닿는 시험 알리기를 끄지 않음(guards !== false). 턴 끝 시험 판정을 걷은 뒤로 이 사실을 쓰는 판정은 없지만, 이름 목록은 neuron에 쓴 항목이 가리킬 수 있어 둔다 */
  guards: (c: NeuronConfig) => c.guards !== false,
  /** 경로 규칙이 하나 이상(만든 설정) */
  "path-rules": (_c: NeuronConfig, m: JudgeMade) => m.pathRules > 0,
  /** 원천에 작업 문서를 쓰는 도구가 붙음(만든 설정) */
  "work-tool": (_c: NeuronConfig, m: JudgeMade) => m.workTool,
  /** 조직 값에 전화망이 있음(만든 설정) */
  phone: (_c: NeuronConfig, m: JudgeMade) => m.phone,
} as const satisfies Record<string, (c: NeuronConfig, m: JudgeMade) => boolean>;
export type WhenFact = keyof typeof WHEN_FACTS;

/** 켜지는 조건: 사실 이름 하나, 모두(all), 하나라도(any), 아님(not). 없으면 늘 켜진다 */
export type When = WhenFact | { all: readonly When[] } | { any: readonly When[] } | { not: When };

export function evalWhen(w: When | undefined, c: NeuronConfig, m: JudgeMade): boolean {
  if (w === undefined) return true;
  if (typeof w === "string") return WHEN_FACTS[w](c, m);
  if ("all" in w) return w.all.every((x) => evalWhen(x, c, m));
  if ("any" in w) return w.any.some((x) => evalWhen(x, c, m));
  return !evalWhen(w.not, c, m);
}

/** 부르는 것: 꾸러미 안의 판정(builtin, 꾸러미 판이 곧 고정) 또는 묶음 안 상대 경로의 실행 파일(설치 뿌리는 그리기가 정한다) */
export type HookCall = { builtin: string } | { command: string; args?: readonly string[] };
/** 실행 파일과 의존 파일의 sha256(묶음 안 상대 경로 → 16진 64자) */
export type { HookPin };

/** 종류 hook 항목의 몸(판 1) */
export type HookItem = {
  id: string;
  /** 하네스 때 또는 자리의 사건(HOOK_EVENTS, call은 builtin만) */
  moment: Moment | HookEvent;
  /** 도구 이름 무늬(정규식) */
  match?: string;
  call: HookCall;
  /** call.command면 꼭 */
  pin?: HookPin;
  timeoutSec?: number;
  /** 훅 자체가 실패하거나 시간을 넘겼을 때: block 세션을 멈춤, open 지나감. 기본값 없음 */
  onFail: "block" | "open";
  /** 결과를 기다리지 않음 */
  async?: boolean;
  /** 이 훅이 막음 판정을 낼 수 있나(false인데 막으면 분배기가 막음을 버리고 증거에 남긴다) */
  mayBlock: boolean;
  needs?: readonly Need[];
  /** 판정 id(있으면 결과 모양이 계약: 막음·까닭·풀 길) */
  judge?: string;
  /** 자리 파일을 바꾸는 훅: 같은 때 먼저 혼자 */
  first?: true;
  when?: When;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const SHA = /^[0-9a-f]{64}$/;

function whenErrors(w: unknown, at: string): string[] {
  if (typeof w === "string") return Object.hasOwn(WHEN_FACTS, w) ? [] : [`${at}: 모르는 사실 이름 ${w}(WHEN_FACTS에 없어요)`];
  if (!isObj(w)) return [`${at}: 사실 이름이나 all·any·not이어야 해요`];
  const keys = Object.keys(w);
  if (keys.length !== 1) return [`${at}: all·any·not 가운데 하나만 적어요`];
  const [k] = keys as [string];
  if (k === "not") return whenErrors(w.not, `${at}.not`);
  if ((k === "all" || k === "any") && Array.isArray(w[k]) && (w[k] as unknown[]).length) return (w[k] as unknown[]).flatMap((x, i) => whenErrors(x, `${at}.${k}[${i}]`));
  return [`${at}: all·any는 비지 않은 목록이에요`];
}

/** 바깥(neuron 항목 몸)에서 온 값을 경계에서 한 번 확인한다: 틀리면 까닭 목록, 맞으면 HookItem */
export function checkHookItem(id: string, body: unknown): { ok: true; item: HookItem } | { ok: false; errors: string[] } {
  if (!isObj(body)) return { ok: false, errors: ["몸이 객체가 아니에요"] };
  const e: string[] = [];
  const b = body;
  if (!(MOMENTS as readonly string[]).includes(b.moment as string) && !isEvent(b.moment)) e.push(`moment: ${[...MOMENTS, ...HOOK_EVENTS].join("·")} 가운데 하나`);
  if (b.match !== undefined) { if (typeof b.match !== "string") e.push("match: 글"); else try { new RegExp(b.match); } catch { e.push("match: 정규식이 아니에요"); } }
  const call = b.call;
  const command = isObj(call) && typeof call.command === "string" ? call.command : undefined;
  if (!isObj(call) || (typeof call.builtin !== "string") === (command === undefined)) e.push("call: builtin 또는 command 하나");
  else if (command !== undefined) {
    if (!REL.test(command)) e.push("call.command: 묶음 안 상대 경로");
    if (call.args !== undefined && !(Array.isArray(call.args) && call.args.every((a) => typeof a === "string"))) e.push("call.args: 글 목록");
    if (!isObj(b.pin) || !Object.keys(b.pin).length) e.push("pin: call.command면 꼭(경로 → sha256)");
    else {
      for (const [p, h] of Object.entries(b.pin)) if (!REL.test(p) || typeof h !== "string" || !SHA.test(h)) e.push(`pin.${p}: 상대 경로 → 16진 64자`);
      if (!Object.hasOwn(b.pin, command)) e.push("pin: call.command 파일이 pin에 있어야 해요");
    }
  }
  if (b.timeoutSec !== undefined && !(Number.isInteger(b.timeoutSec) && (b.timeoutSec as number) >= 1 && (b.timeoutSec as number) <= 60)) e.push("timeoutSec: 1~60 정수");
  if (b.onFail !== "block" && b.onFail !== "open") e.push("onFail: block 또는 open(기본값 없음)");
  if (typeof b.mayBlock !== "boolean") e.push("mayBlock: 참/거짓(꼭)");
  if (b.async !== undefined && typeof b.async !== "boolean") e.push("async: 참/거짓");
  if (b.async === true && b.mayBlock === true) e.push("async 훅은 막음을 낼 수 없어요(mayBlock false)");
  if (b.needs !== undefined && !(Array.isArray(b.needs) && b.needs.every((n) => (NEEDS as readonly unknown[]).includes(n)))) e.push(`needs: ${NEEDS.join("·")}`);
  if (b.judge !== undefined && typeof b.judge !== "string") e.push("judge: 글");
  if (b.first !== undefined && b.first !== true) e.push("first: true만");
  if (b.when !== undefined) e.push(...whenErrors(b.when, "when"));
  if (isEvent(b.moment) && command !== undefined) e.push("사건 훅은 꾸러미 안 동작(builtin)만 불러요");
  if (isEvent(b.moment) && b.when !== undefined) e.push("사건 훅은 when을 두지 않아요(사건은 자리마다가 아니라 조직에 한 번 나요)");
  return e.length ? { ok: false, errors: e } : { ok: true, item: { id, ...(b as Omit<HookItem, "id">) } };
}

/**
 * 판정 8개를 우리 층 항목으로(판정 하나의 때마다 항목 하나). 몸은 judges.ts JUDGES의 on·moments를 when 식으로 옮긴 것이다.
 * 부르는 것은 꾸러미 안 판정(builtin)이라 pin·승인이 없다(꾸러미 판이 곧 고정). 판정 훅은 막음을 낸다(mayBlock), 판정이 터지면 지금처럼 지나간다(open)
 */
const JUDGE_WHEN: Record<JudgeId, When> = {
  memory: "memory",
  inbox: "inbox",
  worklog: { all: ["worklog", "work-tool"] },
  "doc-signals": { all: ["work-tool", { any: ["worklog", "intent-home"] }] },
  "one-project": "intent",
  "path-rules": { all: ["intent", "path-rules"] },
  said: { all: ["intent", "phone"] },
  learn: { all: ["intent", "phone"] },
};
/**
 * 막음을 내는 판정의 때(`판정 때`, 나머지는 싣거나 알리기만). 지금 판정 코드가 막는 곳과 같다: 메모리 접기(session fold)·사람 말 알림(said)·남의 자리·안 읽고 고친 경로 규칙,
 * 원천 도구의 끝 훅(worklog stop·docs-stop, 대화 6fb7923ad9a847cff322 차례 2의 mayBlock true). 6a 판은 판정 단위로 셋만 적어 끝 훅 넷이 빠졌다: 그림자 견줌(hook.judged)이 다름으로 센다
 */
const JUDGE_BLOCKS: ReadonlySet<string> = new Set(["memory stop", "worklog stop", "doc-signals stop", "one-project before-edit", "one-project stop", "path-rules stop", "said stop", "learn stop"]);

export const judgeItemId = (judge: JudgeId, moment: Moment) => `hook:judge.${judge}.${moment}`;
export const JUDGE_ITEMS: readonly HookItem[] = (Object.keys(JUDGES) as JudgeId[]).flatMap((judge) =>
  JUDGES[judge].moments.map((moment): HookItem => ({ id: judgeItemId(judge, moment), moment, call: { builtin: judge }, onFail: "open", mayBlock: JUDGE_BLOCKS.has(`${judge} ${moment}`), judge, when: JUDGE_WHEN[judge] })),
);

export { checkHookApproval, HOOK_APPROVAL_KIND, type HookApproval };
/** 그리지 않은 항목과 까닭. stop이면 세션을 분명히 멈춘다(onFail=block), 아니면 시작 증거에만 적는다 */
export type HookExcluded = { item: string; why: "not_approved" | "pin_mismatch"; stop: boolean };

/** 하네스 훅 표에 싣는 항목(하네스 때에 단 것) */
export type DrawnHook = HookItem & { moment: Moment };

const samePin = (a: HookPin, b: HookPin) => { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]); };

/**
 * 그리기(순수): 켜진 항목 가운데 그릴 것과 뺀 것. builtin은 늘 그린다. command는 사람이 한 번은 켰고(처음 켜기, 어느 pin이든) 지금 pin과 같은 승인이 있어야 그린다.
 * 사람 승인이 없으면 not_approved(주인 에이전트 승인만으로는 처음 켜지 못한다), 있는데 지금 pin의 승인이 없으면 pin_mismatch
 */
export function drawHookItems(items: readonly HookItem[], c: NeuronConfig, m: JudgeMade, approvals: readonly HookApproval[]): { drawn: DrawnHook[]; excluded: HookExcluded[] } {
  const drawn: DrawnHook[] = [], excluded: HookExcluded[] = [];
  for (const it of items) {
    // 사건 훅(6d)은 하네스 훅 표에 싣지 않는다: 자리가 그 사건을 만날 때 부른다
    if (isEvent(it.moment) || !evalWhen(it.when, c, m)) continue;
    if ("builtin" in it.call) { drawn.push(it as DrawnHook); continue; }
    const mine = approvals.filter((a) => a.item === it.id);
    const why = !mine.some((a) => a.by.as === "person") ? "not_approved" : mine.some((a) => samePin(a.pin, it.pin ?? {})) ? null : "pin_mismatch";
    if (why) excluded.push({ item: it.id, why, stop: it.onFail === "block" }); else drawn.push(it as DrawnHook);
  }
  return { drawn, excluded };
}

/** 판정 표(항목 쪽): 그린 항목에서 판정마다 때를 모은다. judges.ts의 judgeNeeds(모듈 쪽)와 같은 모양이라 render diff가 견준다 */
export function judgeTableOfItems(items: readonly HookItem[], c: NeuronConfig, m: JudgeMade): JudgeNeed[] {
  const out = new Map<string, Moment[]>();
  for (const it of drawHookItems(items, c, m, []).drawn) if (it.judge) out.set(it.judge, [...(out.get(it.judge) ?? []), it.moment]);
  return [...out].filter(([j]) => Object.hasOwn(JUDGES, j)).map(([judge, moments]) => ({ judge: judge as JudgeId, moments }));
}

/** 판정 표 하나의 다름: 한쪽에만 켜진 판정의 때 */
export type JudgeTableDiff = { onlyModules: string[]; onlyItems: string[] };
export function compareJudgeTables(modules: readonly JudgeNeed[], items: readonly JudgeNeed[]): JudgeTableDiff {
  const flat = (t: readonly JudgeNeed[]) => new Set(t.flatMap((n) => n.moments.map((m) => `${n.judge} ${m}`)));
  const a = flat(modules), b = flat(items);
  return { onlyModules: [...a].filter((x) => !b.has(x)).sort(), onlyItems: [...b].filter((x) => !a.has(x)).sort() };
}

/**
 * 그림자 표(걸음 6b): 자리 분배기가 훅을 돌린 뒤 옛 표(모듈 훅)의 판정과 새 표(그린 항목)의 판정을 견주려고 읽는 파일. 세울 때 만들고 커밋하지 않는다.
 * 훅 이름(hookIdOf) → 그 훅의 판정·때와 맞는 항목(없으면 null)·그 항목이 막을 수 있나.
 * 싣는 것은 판정 표(judgeNeeds)가 켠 판정의 그 때 훅뿐이다: 항목 표가 덮겠다고 한 자리만 견준다. 판정 이름을 달았어도 판정이 꺼졌거나(경로 규칙 0인 자리의 경로 규칙 훅)
 * 판정의 때가 아닌 훅(메모리 옮겨 적기·원천 도구의 도구 앞뒤 훅)은 판정 없는 훅처럼 싣지 않는다. 그런 훅은 아직 항목이 아니고, 옛 표를 걷기(걸음 8) 전에 따로 덮는다
 * (12-11 실측: agent.paths가 경로 규칙 0인 자리에서 늘 다름으로 세졌다, 대화 63f5be317c5ed412f6fe 차례 180)
 */
export const HOOK_SHADOW_FILE = `${PLACE_DIR}/hook-shadow.json`;
export type ShadowRow = { judge: string; moment: Moment; item: string | null; mayBlock: boolean };
/** tool: 도구 묶음 줄을 실었나(items 그 묶음의 항목 수) 못 실었나(missed 까닭). 자리가 받으려 하지 않았으면 없다 */
export type ShadowTable = { rev: 1; hooks: Record<string, ShadowRow[]>; tool?: { items: number } | { missed: string } };

/**
 * 도구 묶음 훅의 그림자 줄(걸음 6c 나머지): 자리가 neuron에서 받은 도구 훅 항목을 승인·pin으로 그린 것(toolItemsOf)을 넘기면, 묶음 훅마다 같은 줄(때·부르는 것·무늬·기다림·시간)의
 * 그린 항목을 찾아 한 줄 더 싣는다. 판정 이름이 없는 묶음 훅은 판정 TOOL_JUDGE로 싣는다(분배기는 판정 줄이 있는 훅만 견준다). 묶음의 항목이 하나도 없으면(도구가 아직 내지 않음) 싣지 않는다
 */
export const TOOL_JUDGE = "tool";
export type ToolShadow = { pack: ToolPack; drawn: readonly HookItem[] };

export function shadowTableOf(hooks: readonly Hook[], drawn: readonly HookItem[], needs: readonly JudgeNeed[], tool?: ToolShadow): ShadowTable {
  const judged = new Set(needs.flatMap((n) => n.moments.map((m) => `${n.judge} ${m}`)));
  const out: Record<string, ShadowRow[]> = {};
  for (const h of hooks) {
    if (!h.judge || !judged.has(`${h.judge} ${h.event}`)) continue;
    const it = drawn.find((i) => i.judge === h.judge && i.moment === h.event);
    (out[hookIdOf(h.run)] ??= []).push({ judge: h.judge, moment: h.event, item: it?.id ?? null, mayBlock: it?.mayBlock ?? false });
  }
  if (tool) {
    const left = tool.drawn.map((i) => ({ i, line: itemLineOf(i, tool.pack.dir) }));
    for (const h of hooks) {
      const p = packHookOf(h, tool.pack);
      if (!p) continue;
      const k = left.findIndex((x) => x.line === packLineOf(p));
      const it = k < 0 ? undefined : left.splice(k, 1)[0]!.i;
      (out[hookIdOf(h.run)] ??= []).push({ judge: h.judge ?? TOOL_JUDGE, moment: h.event, item: it?.id ?? null, mayBlock: it?.mayBlock ?? false });
    }
  }
  return { rev: 1, hooks: out };
}

/** 그림자 표 파일 고치기: 하네스 입구(intent)가 있는 자리만(분배기가 그 입구다). 세션 파일이라 .gitignore에 더한다. tool은 자리가 neuron에서 받은 도구 훅 항목과 그 묶음 */
export function hookShadowEdits(c: NeuronConfig, hooks: readonly Hook[], m: JudgeMade, tool?: { items: readonly ItemLike[] | { missed: string }; pack: ToolPack | null }): FileEdit[] {
  if (!c.intent) return [];
  const got = tool?.pack ? tool.items : undefined;
  const t = got && !("missed" in got) ? toolItemsOf(got, tool!.pack!, c, m) : null;
  const table: ShadowTable = {
    ...shadowTableOf(hooks, drawHookItems(JUDGE_ITEMS, c, m, []).drawn, judgeNeeds({ config: c, made: m }), t && t.items ? { pack: tool!.pack!, drawn: t.drawn } : undefined),
    ...(got ? { tool: "missed" in got ? { missed: got.missed } : { items: t!.items } } : {}),
  };
  return [ignoreSessionFiles("hook-shadow", [HOOK_SHADOW_FILE]), { path: HOOK_SHADOW_FILE, by: "hook-shadow", what: "훅 그림자 표(옛 표와 항목 표의 판정 견주기, 걸음 6b·6c)", at: "session", serves: "guard", next: () => JSON.stringify(table, null, 2) + "\n" }];
}

/**
 * 도구 묶음 훅 나란히(걸음 6c, 순수): 지금 길(묶음의 hooks.json을 packHooks로 옮긴 훅)과 새 길(도구가 neuron에 낸 종류 hook 항목 + 승인 기록을 그린 것)을 견준다.
 * 묶음의 항목은 call.command가 그 묶음의 파일인 것이다(도구 이름을 모른다). 묶음 자리(dir)는 그리기가 정한다(항목은 상대 경로만 적는다, 대화 6fb7923ad9a847cff322 차례 2).
 * 견주는 칸은 두 길이 다 가진 것(때·부르는 것·무늬·기다림·시간)이고, 새 칸(onFail·mayBlock)은 항목에만 있어 견주지 않는다.
 * 묶음의 항목이 하나도 없으면 도구가 아직 내지 않은 것이다: items 0으로 알리고 다름으로 세지 않는다(빈 견줌을 같음으로도 세지 않는다)
 */
export type ToolHookDiff = { items: number; same: number; onlyPack: string[]; onlyItems: string[]; excluded: HookExcluded[]; invalid: string[] };
export type ItemLike = { id: string; kind: string; body: unknown };
/** 도구 묶음: 지금 길에서 그 묶음 훅을 낸 모듈(by), 설치 자리(dir), 묶음 파일(files) */
export type ToolPack = { by: string; dir: string; files: readonly string[] };
/** neuron에서 도구 훅 항목을 읽을 때의 종류: 훅 항목과 승인 기록 */
/** 처음 켜기 허락을 부탁한 기록(걸음 6d, 항목마다 하나): 여러 자리가 같은 항목을 거듭 부탁하지 않게 */
export const HOOK_ASK_KIND = "hook-approval-ask";
export const TOOL_HOOK_KINDS: readonly string[] = [HOOK_KIND, HOOK_APPROVAL_KIND, HOOK_ASK_KIND];
const TOOL_MOMENTS: readonly string[] = ["before-tool", "after-tool"];
const hookLine = (moment: string, run: string, async: boolean | undefined, timeoutSec: number | undefined, match: string | undefined) =>
  `${moment} ${run}${async ? " async" : ""}${timeoutSec ? ` ${timeoutSec}s` : ""}${match !== undefined ? ` [${match}]` : ""}`;
/** 지금 길의 묶음 훅(그 모듈이 낸 훅 가운데 묶음 자리를 부르는 것). 세션 프로젝트 자리에서만 도는 훅은 그리기가 문(gate)을 앞에 붙인다: 문은 항목이 아니라 그리기 몫이라 뗀다 */
export function packHookOf(h: Hook, pack: ToolPack): Hook | null {
  const at = h.by === pack.by ? h.run.indexOf(`${pack.dir}/`) : -1;
  return at < 0 ? null : { ...h, run: h.run.slice(at) };
}
const packLineOf = (h: Hook) => hookLine(h.event, h.run, h.async, h.timeoutSec, h.tools);
const itemLineOf = (i: HookItem, dir: string) => {
  const call = i.call as { command: string; args?: readonly string[] };
  return hookLine(i.moment, [`${dir}/${call.command}`, ...(call.args ?? [])].join(" "), i.async, i.timeoutSec, i.match ?? (TOOL_MOMENTS.includes(i.moment) ? ".*" : undefined));
};

/** 묶음의 항목(call.command가 묶음 파일인 hook)과 그 승인을 경계에서 확인하고 그린다(순수). items는 묶음의 항목 수(0이면 도구가 아직 내지 않음) */
export function toolItemsOf(items: readonly ItemLike[], pack: Pick<ToolPack, "files">, c: NeuronConfig, m: JudgeMade): { items: number; drawn: HookItem[]; excluded: HookExcluded[]; invalid: string[] } {
  const invalid: string[] = [], mine: HookItem[] = [], approvals: HookApproval[] = [];
  for (const x of items) {
    if (x.kind === HOOK_KIND) {
      const call = isObj(x.body) && isObj(x.body.call) ? x.body.call : null;
      if (!call || typeof call.command !== "string" || !pack.files.includes(call.command)) continue;
      const r = checkHookItem(x.id, x.body);
      if (r.ok) mine.push(r.item); else invalid.push(`${x.id}: ${r.errors.join(", ")}`);
    } else if (x.kind === HOOK_APPROVAL_KIND) {
      const r = checkHookApproval(x.body);
      if (r.ok) approvals.push(r.approval); else invalid.push(`${x.id}: ${r.errors.join(", ")}`);
    }
  }
  const d = drawHookItems(mine, c, m, approvals.filter((a) => mine.some((i) => i.id === a.item)));
  return { items: mine.length, drawn: d.drawn, excluded: d.excluded, invalid };
}

export function compareToolHooks(hooks: readonly Hook[], items: readonly ItemLike[], pack: ToolPack, c: NeuronConfig, m: JudgeMade): ToolHookDiff {
  const t = toolItemsOf(items, pack, c, m);
  if (!t.items) return { items: 0, same: 0, onlyPack: [], onlyItems: [], excluded: [], invalid: t.invalid };
  const a = hooks.flatMap((h) => { const p = packHookOf(h, pack); return p ? [packLineOf(p)] : []; });
  const left = t.drawn.map((i) => itemLineOf(i, pack.dir));
  const onlyPack = a.filter((x) => { const k = left.indexOf(x); if (k < 0) return true; left.splice(k, 1); return false; });
  return { items: t.items, same: a.length - onlyPack.length, onlyPack, onlyItems: left, excluded: t.excluded, invalid: t.invalid };
}
