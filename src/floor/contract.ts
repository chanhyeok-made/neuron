/**
 * 검사 바닥의 끼울 자리(순수, 모양만): 검사 하나의 선언. 어느 원칙을 검사로 삼나·무엇을 세나는 쓰는 저장소가 선언에 적고(우리 층), 돌리는 틀은 src/floor가 한다.
 * 검사 바닥은 neuron 안에 있지만 따로 선 단위다(꾸러미 neuron-floor, 문 neuron-floor·선언 floor.json): 지시 글 생성기·훅·의도 사본을 모르고, neuron을 깔지 않은 저장소에서도 돈다.
 * neuron은 같은 틀을 제 문(neuron floor·선언의 floor)으로 부를 뿐이다(조정 대화 12572f49e544c7dd7e87 차례 2).
 * 검사는 두 종류다.
 * - 세는 검사(count): 파일에서 어긋남을 센다. 기준 판(합치려는 가지의 갈래 커밋)에서 같은 선언으로 센 수보다 늘 때만 막는다.
 *   기준선은 저장하지 않고 기준 판에서 센다(principle:data.facts-only): 줄인 PR이 합쳐지면 다음 PR의 기준 판이 곧 낮은 기준선이고, 올리는 길(손으로 고칠 파일·명령)이 없다.
 *   막는 글이 그 자리에서 왜 막는지·근거·대신 쓸 것을 보여 주게 세 칸은 꼭 적는다(비면 선언이 실패한다).
 * - 돌리는 검사(run): 명령 하나(형 검사·시험 등). 0으로 끝나면 통과.
 *   준비 안 됨은 어긋남과 갈라 보인다(처음 들인 저장소에서 node_modules 없는 일터의 형 검사·시험이 어긋남처럼 읽혔다, 조정 대화 12572f49e544c7dd7e87 차례 8):
 *   needs에 적은 경로가 없으면 돌리지 않고, 명령을 찾지 못하면(셸의 126·127) 돌린 뒤에, 둘 다 '준비 안 됨'으로 막는다. 막기는 같고(통과라고 하지 않는다) 글이 다르다.
 * 두 종류 모두 닿는 경로(paths)로 고르고(바뀐 경로가 닿지 않으면 돌지 않는다), 같은 입력으로 통과한 검사는 다시 돌지 않는다.
 * 시험을 묶음으로 나눈 저장소가 묶음을 검사로 옮길 수 있게(대화 31e27099cb0f41227508 차례 3) 고르기와 차례를 선언으로 말한다:
 * 공용 파일(always)·어느 검사에도 닿지 않는 경로(unclaimed)가 바뀌면 모두, 경로의 빼기("!"), 다른 검사가 골리면 같이(with), 앞 검사가 지나야 돈다(after)
 * 본보기: stablyai/orca(MIT) 머리 e955bff의 config/*-baseline.txt(줄어들기만 하는 기준선)와 config/scripts/preflight/changed-checks(바뀐 경로로 고르기·통과 적기). 생각만 가져왔다:
 * orca는 기준선을 파일에 저장하고 --prune으로 내리는데, 여기서는 기준 판에서 세어 저장할 것이 없다
 * @intent principle:meta.check-over-memory@2 principle:code.decisive-checks@1 principle:data.facts-only@3 rule:neuron.abstract-first@1
 */

/** 세는 검사가 세는 법: files(글롭)에 든 파일의 줄마다 pattern(정규식)이 맞으면 어긋남 하나. 바로 윗줄이 unlessAbove에 맞으면 세지 않는다(까닭을 단 자리) */
export type FloorCount = {
  files: readonly string[];
  pattern: string;
  unlessAbove?: string;
};

type FloorCheckBase = {
  /** 이 검사에 닿는 경로(글롭, "!" 앞머리는 빼기: 빼기 아닌 글롭 하나에 맞고 빼기에 맞지 않으면 닿는다). 바뀐 경로가 하나라도 닿으면 고른다. 세는 검사는 비우면 count.files */
  paths?: readonly string[];
  /** 이 검사들이 골리면 이 검사도 고른다(끌기, 끌린 검사가 또 끈다). 기대는 쪽이 바뀌면 기대는 검사도 도는 묶음 사이 */
  with?: readonly string[];
  /** 이 검사들 뒤에 돈다. 그 가운데 하나라도 막히거나 돌지 않고 멈췄으면 이 검사는 돌지 않는다(skipped). 고르지는 않는다(고르기는 paths·with) */
  after?: readonly string[];
  /** 왜 깨지나(이 검사가 막는 까닭, 한두 문장) */
  why?: string;
  /** 근거 주소(원칙·규칙 문서, http(s)) */
  link?: string;
  /** 대신 쓸 것(막혔을 때 고치는 길) */
  instead?: string;
};
export type FloorCountCheck = FloorCheckBase & { count: FloorCount; run?: undefined };
export type FloorRunCheck = FloorCheckBase & {
  run: string;
  /** 돌기 전에 있어야 하는 것: 저장소 뿌리에서 본 경로(파일·폴더, 무시하는 파일도 된다) → 그것을 만드는 명령. 하나라도 없으면 돌리지 않고 '준비 안 됨'으로 막고 그 명령을 보인다(예: { "node_modules": "npm ci" }) */
  needs?: Readonly<Record<string, string>>;
  /** true면 이 명령이 기준 판(NEURON_FLOOR_BASE·갈래 커밋)을 읽어 견준다: 통과 기록의 입력에 기준 판을 넣어, 파일이 같아도 기준 판이 바뀌면 다시 돈다(제보 12d12d3d) */
  base?: true;
  /** 이 명령의 답을 바꾸는 환경 변수 이름(예: 시험을 나눠 도는 묶음 번호): 그 값을 통과 기록의 입력에 넣어, 일부만 돈 통과가 다른 값의 통과로 쓰이지 않게 한다. 값은 지문으로만 남는다 */
  env?: readonly string[];
  /** 세션(--ci·--all이 아닐 때)에서 바뀐 것에 닿는 시험만 도는 좁은 길. 없으면 늘 run 전체 */
  narrow?: FloorNarrow;
  count?: undefined;
};
/**
 * 좁게 돌리기: 고른 검사 안에서도 바뀐 것에 닿는 시험만 돈다. 전체(run)는 CI가 한 번 돈다(대화 f63084588937f5c4a2f6 차례 1).
 * 어느 시험이 닿나는 이 명령이 정한다: 저장소마다 시험이 파일에 기대는 길(가져오기·글로 읽기·띄우기)이 달라 틀은 모른다. 명령은 기준 판부터 바뀐 것 모두(커밋하지 않은 것·새 파일·지운 파일까지)를 본다.
 * 명령이 정하지 못하면 FLOOR_UNSURE로 끝난다: 통과도 막힘도 아닌 모름이라 run 전체를 돈다(안 닿음으로 치지 않는다). 기준 판을 모르거나 선언 파일이 바뀌었으면 묻지 않고 전체를 돈다.
 * 좁은 통과는 전체 통과로 적지 않는다: 지문에 검사의 입력(선언, 고르게 하는 모든 파일의 내용, env 값)과 기준 커밋, 일터의 모든 파일 내용이 들어 그 셋이 모두 같을 때만 이어받는다
 */
export type FloorNarrow = {
  /** 좁게 도는 명령. 뒤에 기준 판의 커밋을 붙여 돌린다(예: "node ci/touched-tests.mjs unit" → "node ci/touched-tests.mjs unit <커밋>") */
  run: string;
};
/** 좁은 명령이 닿는 시험을 정하지 못했다는 끝 코드(sysexits의 EX_TEMPFAIL: 시험 도구가 막힘으로 쓰는 1과 겹치지 않는다) */
export const FLOOR_UNSURE = 75;
export type FloorCheck = FloorCountCheck | FloorRunCheck;

/** 검사를 여러 일(job)에 나눌 때 이 판이 맡는 검사(문의 --only·--except): only(이것만)나 except(이것 빼고) 가운데 하나 */
export type FloorScope = { only: readonly string[] } | { except: readonly string[] };

/** 선언의 floor 칸: 검사 id → 검사 */
export type FloorDecl = {
  checks: Readonly<Record<string, FloorCheck>>;
  /** 바뀌면 모든 검사를 고르는 경로(글롭, "!" 빼기): 잠금 파일·설정·워크플로처럼 모두에 닿는 공용 파일. 선언 파일은 문이 늘 더한다 */
  always?: readonly string[];
  /** 모르는 경로(가져가는 검사의 경로에도, always·quiet에도 닿지 않는 경로)가 바뀌었을 때 고를 것. 없으면 고르지 않는다 */
  unclaimed?: FloorUnclaimed;
};

/** 모르는 경로 판정: 이 칸이 있을 때만 쓰는 값이라 한 칸에 모은다(by·quiet만 따로 적어 뜻 없이 두는 일이 없게) */
export type FloorUnclaimed = {
  /** 모르는 경로가 바뀌면 무엇을 고르나: all 모두(지금은 이것 하나) */
  select: "all";
  /** 경로를 가져가는 것으로 세는 검사 id(없으면 모든 검사). 무엇이 바뀌든 도는 검사(paths "**")나 넓은 글롭의 검사(타입 검사·세는 검사)를 빼서 그 검사가 모르는 경로를 가리지 않게 */
  by?: readonly string[];
  /** 알지만 아무것도 고르지 않는 경로(글롭, "!" 빼기): 바뀌어도 모르는 경로로 세지 않는다. 고르기는 그대로라, 이 경로에 닿는 검사는 골린다 */
  quiet?: readonly string[];
};

/**
 * 검사별 결과(--report <파일>이 쓰는 JSON): CI가 검사마다 상태(커밋 상태·묶음 상태 등)를 따로 남기는 데 읽는다. 쓰는 저장소의 워크플로가 읽는 계약이라 칸을 바꾸면 v를 올린다.
 * result: pass 돌아 통과 · fail 어긋남(센 수가 늘었거나 명령이 실패) · unready 준비 안 됨(막는다) · untouched 바뀐 경로가 닿지 않아 돌지 않음 · cached 같은 입력으로 지난번에 통과
 *   · skipped 골랐지만 앞 검사(after)가 막혀 돌지 않음(통과가 아니다. 막는 것은 그 앞 검사라 ok는 이미 false)
 * 막는 것은 fail·unready뿐이다(ok는 그 둘이 없을 때 true). 돌지 않은 검사(untouched·cached·skipped)도 빠짐없이 싣는다: 읽는 쪽이 "없으니 통과"로 짐작하지 않게
 * v2: skipped를 더했다(v1에는 없던 값이라 v1을 읽는 쪽이 모르는 값을 통과로 읽지 않게 판을 올렸다)
 * v3: elsewhere(이 판이 맡지 않은 검사: --only·--except로 검사를 여러 일(job)에 나눴다)와 scope를 더했다(대화 07f4fd45f9c0afa1d6cb 차례 1).
 *   나눈 일의 결과는 검사마다 elsewhere가 아닌 칸을 모아 합친다. 어느 일에서도 elsewhere뿐인 검사는 돌지 않은 것이라 통과로 읽지 않는다
 */
export type FloorReportCheck =
  | { result: "pass" | "fail"; kind: "count"; now: number; base: number | null }
  /** narrow: 좁게 돌았으면(--ci에는 없다) true. 이 칸이 있는 pass는 전체 통과가 아니다 */
  | { result: "pass" | "fail"; kind: "run"; code: number; ms: number; narrow?: true }
  | { result: "unready"; kind: "run"; missing: readonly string[]; code: number | null }
  | { result: "untouched" | "cached"; kind: "count" | "run" }
  | { result: "skipped"; kind: "count" | "run"; after: readonly string[] }
  | { result: "elsewhere"; kind: "count" | "run" };
export type FloorReport = {
  v: 3;
  ok: boolean;
  /** 견준 기준 판(커밋 sha). 없으면 null */
  base: string | null;
  /** 모든 검사를 골랐나(all), 바뀐 경로로 골랐나(changed) */
  select: "all" | "changed";
  /** 바뀐 경로의 수(select가 all이면 null) */
  changed: number | null;
  /** 이 판이 맡은 검사 id(--only·--except로 나눴을 때, 앞 검사 after까지). 나누지 않았으면 null */
  scope: readonly string[] | null;
  checks: Readonly<Record<string, FloorReportCheck>>;
};

/**
 * 고를 검사(--plan이 stdout에 쓰는 JSON): 같은 인자로 돌면 돌릴 검사를 돌리지 않고 알린다. 쓰는 저장소의 워크플로가 나눈 일을 준비(의존 깔기·짓기) 앞에서 끝낼지 정하는 데 읽는 계약이라 칸을 바꾸면 v를 올린다(대화 a07fbe2ba4fc5cc19175 차례 1).
 * run: 이 판이 맡은 검사 가운데 고른 것(도는 차례, 앞 검사 after가 먼저). 비면 이 판은 아무것도 돌리지 않는다.
 * 통과 기록(--ci가 아닐 때의 cached)과 needs는 보지 않는다: run에 든 검사도 돌 때 cached·unready일 수 있다. 빈 run만 "돌 것 없음"으로 읽는다.
 * 견줄 것을 모르면 짐작해 빼지 않는다: 기준 판이 지금 커밋 자신이면 모두 고르고(why self-base), 기준 판이 없으면 일터의 모든 파일을 바뀐 것으로 본다(돌 때와 같다)
 */
export type FloorPlan = {
  v: 1;
  /** 견준 기준 판(커밋 sha). 없으면 null */
  base: string | null;
  /** 모든 검사를 골랐나(all), 바뀐 경로로 골랐나(changed) */
  select: "all" | "changed";
  /** 바뀐 경로로 고르라 했는데 모두 고른 까닭: self-base 기준 판이 지금 커밋 자신. 아니면 null */
  why: "self-base" | null;
  /** 바뀐 경로의 수(select가 all이면 null) */
  changed: number | null;
  /** 이 판이 맡은 검사 id(--only·--except, 앞 검사 after까지). 나누지 않았으면 null */
  scope: readonly string[] | null;
  /** 돌릴 검사 id(도는 차례) */
  run: readonly string[];
};

/** 검사 id의 모양: 소문자·숫자·마디 사이 - . */
export const FLOOR_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const LINK = /^https?:\/\/\S+$/;

const regexProblem = (v: unknown, at: string): string | null => {
  if (typeof v !== "string" || !v) return `${at}는 빈 글이 아닌 정규식이에요`;
  try { new RegExp(v); return null; } catch (e) { return `${at}가 정규식이 아니에요: ${(e as Error).message}`; }
};
const globsProblem = (v: unknown, at: string): string | null => {
  if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === "string" && x.trim() && x !== "!")) return `${at}는 빈 글 없는 글롭 목록이에요(하나 이상)`;
  return v.some((x: string) => !x.startsWith("!")) ? null : `${at}에 빼기("!")가 아닌 글롭이 하나는 있어야 해요(빼기만으로는 아무것도 닿지 않아요)`;
};

/** after를 따라 돌아오는 고리(있으면 그 길, 없으면 null) */
function afterCycle(checks: Readonly<Record<string, { after?: unknown }>>): string[] | null {
  const state = new Map<string, 1 | 2>(), path: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return [...path.slice(path.indexOf(id)), id];
    state.set(id, 1); path.push(id);
    const after = checks[id]?.after;
    for (const a of Array.isArray(after) ? after : []) if (typeof a === "string" && a in checks) { const c = visit(a); if (c) return c; }
    path.pop(); state.set(id, 2);
    return null;
  };
  for (const id of Object.keys(checks)) { const c = visit(id); if (c) return c; }
  return null;
}

/** needs의 모양: 저장소 뿌리 아래 경로(앞 /·.. 마디 없이) → 빈 글이 아닌 명령 */
function needsProblems(v: unknown, at: string): string[] {
  if (!v || typeof v !== "object" || Array.isArray(v) || !Object.keys(v).length) return [`${at}는 { "<경로>": "<만드는 명령>" }이에요(하나 이상)`];
  const out: string[] = [];
  for (const [p, by] of Object.entries(v as Record<string, unknown>)) {
    if (!p.trim() || p.startsWith("/") || p.split(/[\\/]/).includes("..")) out.push(`${at}["${p}"]: 경로는 저장소 뿌리 아래예요(앞 /·.. 없이)`);
    if (typeof by !== "string" || !by.trim()) out.push(`${at}["${p}"]: 그 경로를 만드는 명령을 적어요(없을 때 막는 글에 보여요)`);
  }
  return out;
}

/** narrow의 모양: 모르는 칸도 막는다(잘못 적은 칸이 조용히 버려지지 않게) */
function narrowProblems(v: unknown, at: string): string[] {
  const n = v as Partial<FloorNarrow> & Record<string, unknown>;
  if (!n || typeof n !== "object" || Array.isArray(n)) return [`${at}는 { run }이에요`];
  const out = Object.keys(n).filter((k) => k !== "run").map((k) => `${at}.${k}는 모르는 칸이에요(run만 적어요)`);
  if (typeof n.run !== "string" || !n.run.trim()) out.push(`${at}.run은 빈 글이 아닌 명령이에요(뒤에 기준 커밋이 붙어요)`);
  return out;
}

/** 검사가 닿는 경로(세는 검사는 비우면 count.files) */
function unclaimedProblems(u: unknown, checks: Readonly<Record<string, unknown>>): string[] {
  const v = u as Partial<FloorUnclaimed> & Record<string, unknown>;
  if (!v || typeof v !== "object" || Array.isArray(v)) return ['floor.unclaimed는 { select: "all", by?, quiet? }예요(없으면 모르는 경로로 고르지 않아요)'];
  const out: string[] = [];
  if (v.select !== "all") out.push('floor.unclaimed.select는 "all"(모두)이에요');
  for (const k of Object.keys(v)) if (!["select", "by", "quiet"].includes(k)) out.push(`floor.unclaimed.${k}는 모르는 칸이에요(select·by·quiet)`);
  if (v.by !== undefined) {
    if (!Array.isArray(v.by) || !v.by.length || !v.by.every((x) => typeof x === "string")) out.push("floor.unclaimed.by는 검사 id 목록이에요(하나 이상)");
    else for (const x of v.by) if (!(x in checks)) out.push(`floor.unclaimed.by의 ${x}는 floor.checks에 없는 검사예요`);
  }
  if (v.quiet !== undefined) { const p = globsProblem(v.quiet, "floor.unclaimed.quiet"); if (p) out.push(p); }
  // 빼기 없는 "**"를 가져가는 검사가 있으면 모르는 경로가 생기지 않아 이 칸이 한 번도 켜지지 않는다(대화 56b67d4025c5ced44396 차례 7)
  const by = Array.isArray(v.by) ? v.by.filter((x) => typeof x === "string" && x in checks) : Object.keys(checks);
  for (const id of by) {
    const c = checks[id];
    if (!c || typeof c !== "object") continue;
    const paths = floorPaths(c as FloorCheck);
    if (Array.isArray(paths) && paths.includes("**") && !paths.some((g) => typeof g === "string" && g.startsWith("!"))) out.push(`floor.unclaimed: ${id}의 paths "**"가 모든 경로를 가져가 모르는 경로가 생기지 않아요. by에 경로를 가져갈 검사만 적어 ${id}를 빼요`);
  }
  return out;
}

export const floorPaths = (c: FloorCheck): readonly string[] => c.paths ?? c.count?.files ?? [];

/** 제 문(neuron-floor)이 읽는 선언 파일(저장소 뿌리에서 본 경로). 바뀌면 모든 검사를 고른다. 바깥에서 저장소를 보는 쪽(neuron repos)도 이 이름을 읽는다 */
export const FLOOR_FILE = "floor.json";

/**
 * 선언의 floor 칸을 본다(순수): 틀린 곳마다 한 줄. 하나라도 있으면 검사 바닥은 돌지 않고 check도 막는다.
 * 세는 검사는 까닭(why)·근거(link)·대신 쓸 것(instead)이 꼭 있어야 한다: 막는 글이 그 자리에서 셋을 보여 줘야 막힌 쪽이 묻지 않고 고친다
 */
export function floorProblems(decl: unknown): string[] {
  const d = decl as Partial<FloorDecl> | undefined;
  if (!d || typeof d !== "object" || !d.checks || typeof d.checks !== "object") return ["floor.checks가 없어요(검사 id → 검사)"];
  const ids = Object.keys(d.checks);
  if (!ids.length) return ["floor.checks가 비었어요: 검사를 하나 이상 적거나 floor 칸을 지워요"];
  const out: string[] = [];
  if (d.always !== undefined) { const p = globsProblem(d.always, "floor.always"); if (p) out.push(p); }
  if (d.unclaimed !== undefined) out.push(...unclaimedProblems(d.unclaimed, d.checks));
  for (const id of ids) {
    const c = d.checks[id] as Partial<FloorCheck> & Record<string, unknown>;
    const at = `floor.checks.${id}`;
    if (!FLOOR_ID.test(id)) out.push(`${at}: id는 소문자·숫자와 마디 사이 -·.만 써요`);
    if (!c || typeof c !== "object") { out.push(`${at}: 검사가 아니에요`); continue; }
    const kinds = (c.count !== undefined ? 1 : 0) + (c.run !== undefined ? 1 : 0);
    if (kinds !== 1) { out.push(`${at}: count(세는 검사)나 run(돌리는 검사) 가운데 꼭 하나를 적어요`); continue; }
    if (c.paths !== undefined) { const p = globsProblem(c.paths, `${at}.paths`); if (p) out.push(p); }
    for (const k of ["why", "link", "instead"] as const) if (c[k] !== undefined && typeof c[k] !== "string") out.push(`${at}.${k}는 글이에요`);
    for (const k of ["with", "after"] as const) {
      const v = c[k];
      if (v === undefined) continue;
      if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === "string")) { out.push(`${at}.${k}는 검사 id 목록이에요(하나 이상)`); continue; }
      for (const x of v as string[]) if (x === id) out.push(`${at}.${k}에 자기 자신(${x})을 적었어요`); else if (!(x in d.checks)) out.push(`${at}.${k}의 ${x}는 floor.checks에 없는 검사예요`);
    }
    if (typeof c.link === "string" && c.link.trim() && !LINK.test(c.link.trim())) out.push(`${at}.link는 근거 주소(http(s)://…)예요`);
    if (c.count !== undefined) {
      const n = c.count as Partial<FloorCount>;
      if (!n || typeof n !== "object") { out.push(`${at}.count는 { files, pattern, unlessAbove? }예요`); continue; }
      const f = globsProblem(n.files, `${at}.count.files`);
      if (f) out.push(f);
      const p = regexProblem(n.pattern, `${at}.count.pattern`);
      if (p) out.push(p);
      if (n.unlessAbove !== undefined) { const u = regexProblem(n.unlessAbove, `${at}.count.unlessAbove`); if (u) out.push(u); }
      const empty = (["why", "link", "instead"] as const).filter((k) => typeof c[k] !== "string" || !(c[k] as string).trim());
      if (empty.length) out.push(`${at}: 세는 검사는 ${empty.join("·")}를 꼭 적어요(막을 때 왜 막는지·근거 주소·대신 쓸 것을 그 자리에서 보여 줘요)`);
      if (c.needs !== undefined) out.push(`${at}.needs는 돌리는 검사(run)에만 적어요(세는 검사는 준비할 것이 없어요)`);
      if (c.base !== undefined) out.push(`${at}.base는 돌리는 검사(run)에만 적어요(세는 검사는 늘 기준 판과 견줘요)`);
      if (c.narrow !== undefined) out.push(`${at}.narrow는 돌리는 검사(run)에만 적어요(세는 검사는 싸서 늘 다 세어요)`);
      if (c.env !== undefined) out.push(`${at}.env는 돌리는 검사(run)에만 적어요(세는 검사는 환경 변수를 읽지 않아요)`);
    } else {
      if (c.base !== undefined && c.base !== true) out.push(`${at}.base는 true만 적어요(기준 판을 읽는 명령이면)`);
      if (c.env !== undefined && !(Array.isArray(c.env) && c.env.length && c.env.every((x) => typeof x === "string" && ENV_NAME.test(x)))) out.push(`${at}.env는 환경 변수 이름의 목록이에요(하나 이상, 값은 적지 않아요)`);
      if (typeof c.run !== "string" || !c.run.trim()) out.push(`${at}.run은 빈 글이 아닌 명령이에요`);
      if (c.narrow !== undefined) out.push(...narrowProblems(c.narrow, `${at}.narrow`));
      if (c.needs !== undefined) out.push(...needsProblems(c.needs, `${at}.needs`));
      if (c.paths === undefined) out.push(`${at}: 돌리는 검사는 닿는 경로(paths)를 적어요(바뀐 경로로 고를 수 있게)`);
    }
  }
  const cycle = afterCycle(d.checks as Readonly<Record<string, { after?: unknown }>>);
  if (cycle) out.push(`floor.checks의 after가 고리를 이뤄요(${cycle.join(" → ")}): 어느 것도 먼저 돌 수 없어요`);
  return out;
}
