/**
 * 질문마다 답을 짓는 법(읽는 곳만 받는다): 재기 싱크의 질의는 사건 하나를 속성 하나나 둘로 나눠 한 값(세기·합·평균·중앙값·최대)을 내므로,
 * 질문의 열마다 질의 하나를 하고 열을 나눈 값(속성 값, 두 속성이면 짝)으로 맞춰 표를 짓는다. 비율·배열 펼치기는 여기서 한다
 * (2026-11-15 전화 대화 4cf6401b3251a278e480 차례 11·13·15: 비율은 neuron이, 안쪽 칸은 `칸_키`로 펴서 보낸다).
 * 읽는 곳(TrendReader)은 기간(최근 N일)을 쥐고 있고, 실패는 던진다(묻기가 받아 알린다)
 * @intent principle:code.ports-adapters@1 principle:code.pure-largest@1
 */
import { LEAK_CAUSES, SETUP_OUTCOMES, type EventKind } from "./event";
import type { Answer, QuestionArgs, QuestionId } from "./questions";
import { QUESTIONS } from "./questions";

export type Filter = { key: string; operator: "eq" | "neq"; value: string } | { key: string; operator: "is_set" | "is_not_set" };
/** 사건 하나를 속성 하나(by)로 나눈 기간 전체의 값 하나. property는 sum·avg·p50·max가 셈하는 수 칸 */
export type TrendAsk = { event: EventKind; by: string; measure: "total" | "sum" | "avg" | "p50" | "max"; property?: string; filters?: readonly Filter[] };
/** 사건 하나를 속성 두 개(by, 차례대로)로 나눈 기간 전체의 값. 평균·백분위는 짝마다 따로 셈한 값이라 짝을 합쳐 첫 속성의 값을 만들지 않는다 */
export type PairAsk = Omit<TrendAsk, "by"> & { by: readonly [string, string] };
/** 짝 하나의 값: labels는 by의 차례대로 나눈 값(속성이 없으면 빈 글) */
export type PairValue = { labels: readonly [string, string]; value: number | null };
export type EventRow = { uuid: string; timestamp: string; properties: Record<string, unknown> };

/** 읽는 곳: 나눈 값(속성이 없으면 빈 글)마다 값 하나, 그리고 원본 사건 줄. 기간은 읽는 곳이 쥔다 */
export interface TrendReader {
  trend(a: TrendAsk): Promise<ReadonlyMap<string, number | null>>;
  /** 있던 짝만 온다. 다 주지 못하면 자르지 않고 던진다 */
  pairs(a: PairAsk): Promise<readonly PairValue[]>;
  events(event: EventKind, filters?: readonly Filter[]): Promise<readonly EventRow[]>;
}

type Cell = string | number | null;
type Row = Cell[];
const LIMIT = 500;

const eq = (key: string, value: string): Filter => ({ key, operator: "eq", value });

const round = (v: number | null | undefined, digits = 0): number | null => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits);
const label = (k: string): string | null => (k === "" ? null : k);
const n = (m: ReadonlyMap<string, number | null>, k: string): number => m.get(k) ?? 0;
const keysOf = (...ms: ReadonlyMap<string, unknown>[]): string[] => [...new Set(ms.flatMap((m) => [...m.keys()]))];
const byText = (a: Cell, b: Cell) => String(a ?? "").localeCompare(String(b ?? ""));
/** 앞 열부터 견주는 차례(desc는 큰 것이 먼저) */
const order = (...cols: [number, "asc" | "desc"][]) => (a: Row, b: Row): number => {
  for (const [i, dir] of cols) {
    const x = a[i] ?? null, y = b[i] ?? null;
    const c = typeof x === "number" && typeof y === "number" ? x - y : byText(x, y);
    if (c) return dir === "asc" ? c : -c;
  }
  return 0;
};

/** 같은 나눔(by)에 여러 열: 열마다 질의 하나를 함께 보낸다 */
async function columns<T extends string>(r: TrendReader, by: string, cols: Record<T, Omit<TrendAsk, "by">>, filters: readonly Filter[] = []): Promise<Record<T, ReadonlyMap<string, number | null>>> {
  const names = Object.keys(cols) as T[];
  const got = await Promise.all(names.map((c) => r.trend({ ...cols[c], by, filters: [...filters, ...(cols[c].filters ?? [])] })));
  return Object.fromEntries(names.map((c, i) => [c, got[i]!])) as Record<T, ReadonlyMap<string, number | null>>;
}
const total = (event: EventKind, ...filters: Filter[]): Omit<TrendAsk, "by"> => ({ event, measure: "total", filters });
const of = (event: EventKind, measure: TrendAsk["measure"], property: string, ...filters: Filter[]): Omit<TrendAsk, "by"> => ({ event, measure, property, filters });

/** 두 속성으로 묶기: 열마다 질의 하나로 짝의 값을 읽어 짝(첫·둘째 값)으로 맞추고, 줄마다 짝의 두 칸을 앞에 단다. 줄은 rowsOf가 준 열에 있는 짝이다 */
async function pairRows<T extends string>(r: TrendReader, by: readonly [string, string], cols: Record<T, Omit<TrendAsk, "by">>, rowsOf: readonly NoInfer<T>[], cells: (c: Record<NoInfer<T>, ReadonlyMap<string, number | null>>, k: string) => Row): Promise<Row[]> {
  const names = Object.keys(cols) as T[];
  const labels = new Map<string, readonly [string, string]>();
  const got = await Promise.all(names.map(async (c): Promise<ReadonlyMap<string, number | null>> => new Map((await r.pairs({ ...cols[c], by })).map((p) => {
    const k = JSON.stringify(p.labels);
    labels.set(k, p.labels);
    return [k, p.value] as const;
  }))));
  const c = Object.fromEntries(names.map((name, i) => [name, got[i]!])) as Record<T, ReadonlyMap<string, number | null>>;
  return keysOf(...rowsOf.map((name) => c[name])).map((k): Row => { const [a, b] = labels.get(k)!; return [label(a), label(b), ...cells(c, k)]; }).sort(order([0, "asc"], [1, "asc"]));
}

async function blockedLeaked(r: TrendReader, by: string, filters: readonly Filter[] = []): Promise<Row[]> {
  const c = await columns(r, by, { blocked: total("rule.blocked"), leaked: total("rule.leaked") }, filters);
  return keysOf(c.blocked, c.leaked).map((k) => [label(k), n(c.blocked, k), n(c.leaked, k)]);
}

/** 고장 하나: 같은 규칙·같은 ref의 샌 줄들(ref가 없는 줄은 줄 하나가 고장 하나) */
export type Incident = { rule: string; ref: string | null; happened: string | null; recorded: string; fixedAt: string | null; fixed: string | null };

/**
 * 샌 줄(rule.leaked) → 고장들(순수): 샌 때는 줄들의 happened 가운데 가장 이른 것, 적은 때는 가장 이른 줄, 반영은 fixed가 있는 줄 가운데 가장 이른 반영한 때(fixed_at, 없으면 적은 때)와 그 주소.
 * 고장 하나를 여러 번 적어도(처음 적고 반영한 뒤 같은 ref로 다시) 한 번만 센다.
 * 다만 반영한 뒤에 샌(happened가 반영한 때보다 늦은) 줄은 같은 ref라도 다시 난 고장이다: monitor처럼 ref가 점검마다 고정이면
 * 고친 뒤 다시 울린 것이 앞 고장의 반영에 묻혀, 열린 고장이 기간(days)에 따라 보였다 숨었다 했다(2026-12-06 돌아보기)
 * @intent principle:meta.measure@3 principle:data.facts-only@3
 */
export function incidentsOf(rows: readonly EventRow[]): Incident[] {
  const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
  const min = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a < b ? a : b);
  const done: Incident[] = [];
  const out = new Map<string, Incident>();
  for (const e of [...rows].sort((a, b) => byText(a.timestamp, b.timestamp))) {
    const rule = str(e.properties.rule) ?? "unknown", ref = str(e.properties.ref), fixed = str(e.properties.fixed), happened = str(e.properties.happened);
    const key = ref === null ? `${rule}\u0000#${e.uuid}` : `${rule}\u0000${ref}`;
    let was = out.get(key);
    // 앞 고장을 반영한 뒤에 샌 줄은 다시 난 고장: 앞 것을 닫아 두고 새로 센다(샌 때를 모르면 가르지 못해 같은 고장으로 둔다)
    if (was?.fixedAt && happened !== null && Date.parse(happened) > Date.parse(was.fixedAt)) { done.push(was); was = undefined; }
    was ??= { rule, ref, happened: null, recorded: e.timestamp, fixedAt: null, fixed: null };
    // 반영한 때는 그 줄이 적은 fixed_at(고친 PR이 합쳐진 때 같은 사실), 없으면 적은 때. 반영 줄이 여럿이면 가장 이른 반영
    const at = fixed ? (str(e.properties.fixed_at) ?? e.timestamp) : null;
    out.set(key, { ...was, happened: min(was.happened, happened), ...(at && (was.fixedAt === null || at < was.fixedAt) ? { fixedAt: at, fixed } : {}) });
  }
  return [...done, ...out.values()];
}

/** 견줌 한 줄: 자리마다 결과 수와 가장 늦은 견줌(가장 늦은 것이 지금 상태다) */
export type RenderSeat = { seat: string; runs: number; success: number; failure: number; skipped: number; last: string | null; lastDiffer: number | null; lastJudgeDiffer: number | null; lastAt: string };

/**
 * 견준 줄(render.compared) → 자리마다(순수). 자리는 neuron 프로젝트(저장소 없는 자리는 저장소가 unknown이라), 없으면 저장소다.
 * 마지막 다름은 지금 길에만·neuron 길에만 있는 파일도 다른 파일로 센다(그린 파일 하나가 한쪽에만 있어도 다름이다)
 * @intent principle:meta.measure@3 principle:code.side-by-side@1
 */
export function renderSeatsOf(rows: readonly EventRow[]): RenderSeat[] {
  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const out = new Map<string, RenderSeat>();
  for (const e of [...rows].sort((a, b) => byText(a.timestamp, b.timestamp))) {
    const p = e.properties;
    const seat = typeof p.project === "string" && p.project ? p.project : typeof p.repo === "string" && p.repo ? p.repo : "unknown";
    const outcome = typeof p.outcome === "string" ? p.outcome : null;
    const was = out.get(seat) ?? { seat, runs: 0, success: 0, failure: 0, skipped: 0, last: null, lastDiffer: null, lastJudgeDiffer: null, lastAt: e.timestamp };
    const compared = outcome === "success" || outcome === "failure";
    out.set(seat, {
      seat, runs: was.runs + 1,
      success: was.success + (outcome === "success" ? 1 : 0), failure: was.failure + (outcome === "failure" ? 1 : 0), skipped: was.skipped + (outcome === "skipped" ? 1 : 0),
      last: outcome, lastAt: e.timestamp,
      lastDiffer: compared ? num(p.differ) + num(p.onlyNow) + num(p.onlyNeuron) : null,
      lastJudgeDiffer: compared ? num(p.judgeDiffer) : null,
    });
  }
  return [...out.values()];
}

export type DrawSeat = { seat: string; runs: number; neuron: number; fellBack: number; now: number; lastVia: string | null; lastFallback: string | null; lastAt: string };
/**
 * setup.prepared 가운데 via가 있는 줄(0.513.0 뒤)을 자리마다(프로젝트, 없으면 저장소) 센다. 걸음 4 자리 넘기기의 확인이다.
 * session.start_waste의 via(세션 잇기의 메모리 읽기, 걸음 8의 2)는 "<자리> 메모리"로 따로 센다: 같은 자리의 prepare와 섞으면 어느 길이 돌아갔는지 안 보인다
 */
export function drawSeatsOf(rows: readonly EventRow[], memory: readonly EventRow[] = []): DrawSeat[] {
  const out = new Map<string, DrawSeat>();
  const all = [...rows.map((e) => ({ e, memory: false })), ...memory.map((e) => ({ e, memory: true }))];
  for (const { e, memory: isMemory } of all.sort((a, b) => byText(a.e.timestamp, b.e.timestamp))) {
    const p = e.properties;
    if (typeof p.via !== "string") continue;
    const base = typeof p.project === "string" && p.project ? p.project : typeof p.repo === "string" && p.repo ? p.repo : "unknown";
    const seat = isMemory ? base + " 메모리" : base;
    const fallback = typeof p.fallback === "string" ? p.fallback : null;
    const was = out.get(seat) ?? { seat, runs: 0, neuron: 0, fellBack: 0, now: 0, lastVia: null, lastFallback: null, lastAt: e.timestamp };
    out.set(seat, {
      seat, runs: was.runs + 1,
      neuron: was.neuron + (p.via === "neuron" && !fallback ? 1 : 0),
      fellBack: was.fellBack + (p.via === "neuron" && fallback ? 1 : 0),
      now: was.now + (p.via === "neuron" ? 0 : 1),
      lastVia: p.via, lastFallback: fallback, lastAt: e.timestamp,
    });
  }
  return [...out.values()];
}

export type JudgedSeat = { seat: string; events: number; block: number; shadowBlock: number; differ: number; dropped: number; lastDiffer: string | null; lastDifferAt: string | null };
/**
 * 훅 판정 줄(hook.judged) → 자리마다(순수). 자리는 neuron 프로젝트, 없으면 저장소. 갈린 때는 갈린 훅(differHooks)이 있는 줄, 버린 막음은 droppedBlocks가 있는 줄이다.
 * 마지막 갈린 훅은 가장 늦은 갈린 줄의 훅 이름들(무엇을 고칠지 바로 보이게)
 * @intent principle:meta.measure@3 principle:code.side-by-side@1
 */
export function judgedSeatsOf(rows: readonly EventRow[]): JudgedSeat[] {
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const out = new Map<string, JudgedSeat>();
  for (const e of [...rows].sort((a, b) => byText(a.timestamp, b.timestamp))) {
    const p = e.properties;
    const seat = typeof p.project === "string" && p.project ? p.project : typeof p.repo === "string" && p.repo ? p.repo : "unknown";
    const was = out.get(seat) ?? { seat, events: 0, block: 0, shadowBlock: 0, differ: 0, dropped: 0, lastDiffer: null, lastDifferAt: null };
    const differ = list(p.differHooks);
    out.set(seat, {
      seat, events: was.events + 1,
      block: was.block + (p.verdict === "block" ? 1 : 0), shadowBlock: was.shadowBlock + (p.shadow === "block" ? 1 : 0),
      differ: was.differ + (differ.length ? 1 : 0), dropped: was.dropped + (list(p.droppedBlocks).length ? 1 : 0),
      ...(differ.length ? { lastDiffer: differ.join(" "), lastDifferAt: e.timestamp } : { lastDiffer: was.lastDiffer, lastDifferAt: was.lastDifferAt }),
    });
  }
  return [...out.values()];
}

export type MirroredSeat = { seat: string; runs: number; same: number; differ: number; missed: number; lastAt: string };
export type MirroredOff = { at: string; seat: string; op: string; id: string; what: string };
const seatOf = (p: Readonly<Record<string, unknown>>): string => (typeof p.project === "string" && p.project ? p.project : typeof p.repo === "string" && p.repo ? p.repo : "unknown");
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/**
 * 나란히 쓰기 줄(source.mirrored) → 자리마다 명령 수와 같음·다름·못 씀의 합(순수). 자리는 neuron 프로젝트, 없으면 저장소
 * @intent principle:meta.measure@3 principle:code.side-by-side@1
 */
export function mirroredSeatsOf(rows: readonly EventRow[]): MirroredSeat[] {
  const out = new Map<string, MirroredSeat>();
  for (const e of [...rows].sort((a, b) => byText(a.timestamp, b.timestamp))) {
    const p = e.properties, seat = seatOf(p);
    const was = out.get(seat) ?? { seat, runs: 0, same: 0, differ: 0, missed: 0, lastAt: e.timestamp };
    out.set(seat, { seat, runs: was.runs + 1, same: was.same + count(p.same), differ: was.differ + count(p.differ), missed: was.missed + count(p.missed), lastAt: e.timestamp });
  }
  return [...out.values()];
}
/**
 * 나란히 쓰기 줄의 어긋난 쓰기(offs, `요청:id:무엇`)를 하나씩 편다(순수, 늦은 것부터). 모양이 아닌 줄은 건너뛴다
 * @intent principle:meta.measure@3 principle:code.side-by-side@1
 */
export function mirroredOffsOf(rows: readonly EventRow[]): MirroredOff[] {
  const out: MirroredOff[] = [];
  for (const e of rows) {
    const offs = Array.isArray(e.properties.offs) ? e.properties.offs : [];
    for (const o of offs) {
      const m = typeof o === "string" ? /^([^:]+):([^:]*):(.+)$/.exec(o) : null;
      if (m) out.push({ at: e.timestamp, seat: seatOf(e.properties), op: m[1]!, id: m[2]!, what: m[3]! });
    }
  }
  return out.sort((a, b) => byText(b.at, a.at) || byText(a.id, b.id));
}

const median = (xs: readonly number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const hours = (from: string, to: string): number | null => { const d = Date.parse(to) - Date.parse(from); return Number.isFinite(d) ? Math.max(0, d) / 3_600_000 : null; };

type Recipe = (r: TrendReader, a: QuestionArgs) => Promise<Row[]>;

/** 질문 → 답 짓기(답의 열 차례는 질문 선언의 columns와 같다) */
export const RECIPES: Record<QuestionId, Recipe> = {
  "by-rule": async (r) => (await blockedLeaked(r, "rule")).sort(order([2, "desc"], [1, "desc"], [0, "asc"])),
  "by-repo": async (r) => (await blockedLeaked(r, "repo")).sort(order([2, "desc"], [1, "desc"], [0, "asc"])),
  "by-rev": async (r, a) => (await blockedLeaked(r, "rev", [eq("rule", a.rule ?? "")])).map(([k, ...rest]): Row => [k !== null && k !== undefined && /^\d+$/.test(String(k)) ? Number(k) : (k ?? null), ...rest]).sort(order([0, "asc"])),
  roots: async (r) => {
    const by = new Map<string, Incident[]>();
    for (const i of incidentsOf(await r.events("rule.leaked"))) by.set(i.rule, [...(by.get(i.rule) ?? []), i]);
    return [...by].map(([rule, xs]): Row => {
      const lags = xs.flatMap((i) => (i.happened && i.fixedAt ? [hours(i.happened, i.fixedAt)] : [])).filter((h): h is number => h !== null);
      const fixed = xs.filter((i) => i.fixedAt !== null).length;
      const last = xs.map((i) => i.happened ?? i.recorded).sort().at(-1)!;
      return [rule, xs.length, fixed, xs.length - fixed, round(median(lags), 1), lags.length ? round(Math.max(...lags), 1) : null, last];
    }).sort(order([1, "desc"], [0, "asc"]));
  },
  "roots-open": async (r) => incidentsOf(await r.events("rule.leaked")).filter((i) => i.ref !== null && i.fixedAt === null).map((i): Row => [i.rule, i.ref, i.happened, i.recorded]).sort(order([3, "asc"])),
  "leak-causes": async (r) => {
    const c = await columns(r, "rule", Object.fromEntries(LEAK_CAUSES.map((x) => [x, total("rule.leaked", eq("cause", x))])) as Record<(typeof LEAK_CAUSES)[number], Omit<TrendAsk, "by">>);
    const rows = keysOf(...Object.values(c)).map((k) => [label(k), ...LEAK_CAUSES.map((x) => n(c[x], k))]);
    const sum = (row: Row) => row.slice(1).reduce<number>((s, v) => s + Number(v), 0);
    return rows.sort((x, y) => sum(y) - sum(x) || byText(x[0]!, y[0]!));
  },
  rates: async (r) => {
    const c = await columns(r, "repo", { sessions: total("session.started"), turns: total("turn.ended"), blocked: total("rule.blocked"), leaked: total("rule.leaked"), asked: total("correction.asked") });
    const per100 = (x: number, s: number) => (s === 0 ? null : round((x * 100) / s, 1));
    return keysOf(...Object.values(c)).map((k) => {
      const s = n(c.sessions, k), b = n(c.blocked, k), l = n(c.leaked, k);
      return [label(k), s, n(c.turns, k), b, l, per100(b, s), per100(l, s), n(c.asked, k)];
    }).sort(order([1, "desc"], [0, "asc"]));
  },
  // 색인 노출(session.started의 index: `id@판` 목록)은 원본 줄을 펼쳐 세고, 연 때(rule.opened)와 규칙 id로 맞춘다.
  // 실린 세션은 세션 id마다 한 번 센다: 이어 열기·압축마다 session.started가 다시 와서, 줄을 세면 세션 수의 세 배쯤이 됐다(2026-11-24, 시작 5,993줄에 세션 1,932개). 세션 id가 없는 줄은 줄마다 센다
  opened: async (r) => {
    const [started, opened] = await Promise.all([r.events("session.started"), r.trend({ event: "rule.opened", by: "rule", measure: "total" })]);
    const exposed = new Map<string, Set<string>>();
    for (const e of started) {
      const who = typeof e.properties.session === "string" ? e.properties.session : e.uuid;
      for (const x of Array.isArray(e.properties.index) ? e.properties.index : []) { const id = String(x).split("@")[0]!; const s = exposed.get(id) ?? new Set<string>(); s.add(who); exposed.set(id, s); }
    }
    return [...exposed].map(([k, s]) => [k, s.size, n(opened, k)] as Row).sort(order([2, "asc"], [1, "desc"], [0, "asc"]));
  },
  // 턴의 입력 토큰 = 입력 + 캐시 읽기 + 캐시 쓰기(토큰을 적은 턴마다 평균)
  context: (r) => pairRows(r, ["repo", "dna"], { sessions: total("session.started"), chars: of("session.started", "avg", "chars"), turns: total("turn.ended"), counted: total("turn.ended", { key: "tokens_input", operator: "is_set" }), input: of("turn.ended", "sum", "tokens_input"), read: of("turn.ended", "sum", "tokens_cacheRead"), write: of("turn.ended", "sum", "tokens_cacheWrite") }, ["sessions", "turns"], (c, k) => {
    const m = n(c.counted, k);
    return [n(c.sessions, k), round(c.chars.get(k)), n(c.turns, k), m === 0 ? null : round((n(c.input, k) + n(c.read, k) + n(c.write, k)) / m)];
  }),
  commands: async (r) => {
    const c = await columns(r, "command", { runs: total("command.ran"), failed: total("command.ran", { key: "exit", operator: "is_set" }, { key: "exit", operator: "neq", value: "0" }), avg: of("command.ran", "avg", "ms"), max: of("command.ran", "max", "ms") });
    return keysOf(c.runs).map((k) => [label(k), n(c.runs, k), n(c.failed, k), round(c.avg.get(k)), round(c.max.get(k))] as Row).sort(order([1, "desc"], [0, "asc"]));
  },
  "command-slips": (r) => pairRows(r, ["command", "slip"], { times: total("command.ran", { key: "slip", operator: "is_set" }) }, ["times"], (c, k) => [n(c.times, k)]),
  sources: async (r) => {
    const c = await columns(r, "repo", { reads: total("source.read"), docs: of("source.read", "avg", "docs"), rows: of("source.read", "avg", "rows"), auth: of("source.read", "sum", "unread_auth"), network: of("source.read", "sum", "unread_network"), missing: of("source.read", "sum", "unread_missing") });
    return keysOf(c.reads).map((k) => [label(k), n(c.reads, k), round(c.docs.get(k), 1), round(c.rows.get(k), 1), n(c.auth, k), n(c.network, k), n(c.missing, k)] as Row).sort(order([1, "desc"], [0, "asc"]));
  },
  composed: (r) => pairRows(r, ["repo", "dna"], { times: total("context.composed"), always: of("context.composed", "avg", "always"), indexed: of("context.composed", "avg", "indexed"), path: of("context.composed", "avg", "pathRules"), chars: of("context.composed", "avg", "chars") }, ["times"], (c, k) =>
    [n(c.times, k), round(c.always.get(k), 1), round(c.indexed.get(k), 1), round(c.path.get(k), 1), round(c.chars.get(k))]),
  hooks: async (r) => {
    const c = await columns(r, "hook", { runs: total("hook.ran"), block: total("hook.ran", eq("verdict", "block")), note: total("hook.ran", eq("verdict", "note")), crashed: total("hook.ran", { key: "crashed", operator: "is_set" }), avg: of("hook.ran", "avg", "ms"), max: of("hook.ran", "max", "ms") });
    return keysOf(c.runs).map((k) => [label(k), n(c.runs, k), n(c.block, k), n(c.note, k), n(c.crashed, k), round(c.avg.get(k)), round(c.max.get(k))] as Row).sort(order([1, "desc"], [0, "asc"]));
  },
  models: async (r) => {
    const c = await columns(r, "model", { calls: total("llm.called"), input: of("llm.called", "sum", "tokens_input"), output: of("llm.called", "sum", "tokens_output"), read: of("llm.called", "sum", "tokens_cacheRead"), write: of("llm.called", "sum", "tokens_cacheWrite"), ms: of("llm.called", "avg", "ms") });
    return keysOf(c.calls).map((k) => [label(k), n(c.calls, k), n(c.input, k), n(c.output, k), n(c.read, k), n(c.write, k), round(c.ms.get(k))] as Row).sort(order([1, "desc"], [0, "asc"]));
  },
  setup: async (r) => {
    const c = await columns(r, "repo", Object.fromEntries(SETUP_OUTCOMES.map((o) => [o, total("setup.prepared", eq("outcome", o))])) as Record<(typeof SETUP_OUTCOMES)[number], Omit<TrendAsk, "by">>);
    return keysOf(...Object.values(c)).map((k) => [label(k), ...SETUP_OUTCOMES.map((o) => n(c[o], k))] as Row).sort(order([4, "desc"], [0, "asc"]));
  },
  // 다름이 남은 자리(마지막이 success가 아닌 것)가 먼저
  renders: async (r) => renderSeatsOf(await r.events("render.compared"))
    .map((s): Row => [s.seat, s.runs, s.success, s.failure, s.skipped, s.last, s.lastDiffer, s.lastJudgeDiffer, s.lastAt])
    .sort((a, b) => Number(a[5] === "success") - Number(b[5] === "success") || byText(a[0]!, b[0]!)),
  // 돌아간 자리가 먼저(마지막에 까닭이 있는 것), 그다음 neuron으로 읽은 자리
  draw: async (r) => drawSeatsOf(await r.events("setup.prepared"), await r.events("session.start_waste"))
    .map((s): Row => [s.seat, s.runs, s.neuron, s.fellBack, s.now, s.lastVia, s.lastFallback, s.lastAt])
    .sort((a, b) => Number(b[6] !== null) - Number(a[6] !== null) || Number(b[5] === "neuron") - Number(a[5] === "neuron") || byText(a[0]!, b[0]!)),
  // 갈린 때가 남은 자리가 먼저
  judged: async (r) => judgedSeatsOf(await r.events("hook.judged"))
    .map((s): Row => [s.seat, s.events, s.block, s.shadowBlock, s.differ, s.dropped, s.lastDiffer, s.lastDifferAt])
    .sort((a, b) => Number(b[4]) - Number(a[4]) || byText(a[0]!, b[0]!)),
  // 어긋남이 남은 자리가 먼저
  mirrored: async (r) => mirroredSeatsOf(await r.events("source.mirrored"))
    .map((s): Row => [s.seat, s.runs, s.same, s.differ, s.missed, s.lastAt])
    .sort((a, b) => Number(b[3]) + Number(b[4]) - Number(a[3]) - Number(a[4]) || byText(a[0]!, b[0]!)),
  "mirrored-off": async (r) => mirroredOffsOf(await r.events("source.mirrored")).map((o): Row => [o.at, o.seat, o.op, o.id, o.what]),
  ci: (r) => pairRows(r, ["repo", "job"], { runs: total("ci.ran"), success: total("ci.ran", eq("outcome", "success")), failure: total("ci.ran", eq("outcome", "failure")), merged: total("ci.ran", eq("merged", "true")) }, ["runs"], (c, k) =>
    [n(c.runs, k), n(c.success, k), n(c.failure, k), n(c.merged, k)]),
  // 그때 스스로 정함(self)·알린 뒤 정함(hook)·규칙 아님·거르기가 놓침(cue 없이 규칙으로 간 것)·걸린 초(중앙값·최대)
  said: async (r) => {
    const s = "said.settled" as const;
    const c = await columns(r, "repo", { all: total(s), self: total(s, eq("found", "self")), hooked: total(s, eq("found", "hook")), notRule: total(s, eq("settle", "not-rule")), cueMissed: total(s, eq("cue", "false"), { key: "settle", operator: "neq", value: "not-rule" }), median: of(s, "p50", "ms"), max: of(s, "max", "ms") });
    const sec = (v: number | null | undefined) => (v === null || v === undefined ? null : round(v / 1000));
    return keysOf(c.all).map((k) => [label(k), n(c.self, k), n(c.hooked, k), n(c.notRule, k), n(c.cueMissed, k), sec(c.median.get(k)), sec(c.max.get(k))] as Row).sort(order([0, "asc"]));
  },
  // 알린 글(said.nudged의 said, 0.289.0 훅은 saids 목록)을 펼쳐 정한 글(said.settled의 said)과 맞춘다
  "said-open": async (r) => {
    const [nudged, settled] = await Promise.all([r.events("said.nudged"), r.events("said.settled")]);
    const done = new Set(settled.map((e) => String(e.properties.said)));
    const open = new Map<string, { repo: Cell; at: string }>();
    for (const e of nudged) {
      const saids = e.properties.said !== undefined ? [e.properties.said] : Array.isArray(e.properties.saids) ? e.properties.saids : [];
      for (const x of saids.map(String)) {
        if (done.has(x)) continue;
        const was = open.get(x);
        if (!was || e.timestamp < was.at) open.set(x, { repo: typeof e.properties.repo === "string" ? e.properties.repo : null, at: e.timestamp });
      }
    }
    return [...open].map(([k, v]) => [k, v.repo, v.at] as Row).sort(order([2, "asc"]));
  },
};

/** 질문 하나의 답: 짓고 줄 수를 상한까지 자른다. 뺀 줄 수는 cut에 적는다 @intent principle:data.fail-loudly@1 */
export async function answerOf(r: TrendReader, id: QuestionId, a: QuestionArgs): Promise<Answer> {
  const q = QUESTIONS.find((x) => x.id === id)!;
  const rows = await RECIPES[id](r, a);
  return { columns: q.columns, rows: rows.slice(0, LIMIT), ...(rows.length > LIMIT ? { cut: rows.length - LIMIT } : {}) };
}
