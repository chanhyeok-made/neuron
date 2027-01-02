/**
 * 프로젝트 메모리의 계약(순수, 모양만): 원천의 메모리 데이터베이스에서 사실 하나가 행 하나다(행 제목이 사실, 칸은 날짜·상태).
 * 세션을 열 때는 쓰는 중인 행의 제목 색인만 싣는다. 더하기는 상한과 상관없이 늘 받고(사실을 버리지 않는다), 색인이 상한을 넘으면
 * 싣는 때에 새로운 줄부터 상한까지만 싣고 뺀 줄 수를 밝힌다(빚: 더한 세션이 끝낼 때 제 몫을 접고, 쌓인 빚은 꿈꾸기가 갚는다).
 * 2026-11-06의 결정(상한에 걸리면 쓰기를 거절)은 그 사실을 버려 데이터를 잃었다(제보 f3d86a89·584e0174). 2026-11-12에 바꿨다: 쓰기는 받아 쌓고 넘친 몫은 빚으로 다루며, 실을 때 최근 것부터 자른다.
 * 바꾼 사실은 지우지 않고 대체됨으로 둔다(사실만 저장, 무효는 상태로). 원천 모양은 다른 원천(의도·제보·허락)과 같은 데이터베이스다
 * @intent principle:data.facts-only@3 rule:neuron.context-size@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { COMMON_FIELDS, CREATED_FIELD } from "./fields";

/**
 * 날짜는 사실이 맞던 날(옮겨 온 사실은 옛 날짜), 생성시각은 원천이 행을 만든 때(계산하는 칸, 적지 않는다).
 * 적용 조건(when): 의도 행과 같은 이름·같은 뜻(쉼표로 여럿). 선반 메모리와 프로젝트 메모리의 태그이고 스키마에는 없다: 처음 태그를 단 줄이 칸을 더한다(use-cases/shelves shelfRemember, use-cases/own-memory tagMemory). 낱말은 선반의 분류 표로 판정한다(domain/vocab).
 * 받는 줄의 태그·세션 적용 조건이 이 칸으로 거른다(domain/receives depthOf).
 * 열 때(opens): 선반 메모리(배움) 한 줄을 열어야 할 때 한 줄(증상과 짓는 일을 둘 다). 받는 깊이 ref가 이 칸과 행 id만 싣는다(domain/shelf). 적용 조건처럼 처음 쓰는 줄이 칸을 더한다.
 * 설계 문서 694c2a01(2026-12-19, 결정 대화 7273799c1b029bf96ec2 차례 2)
 */
export const MEMORY_FIELDS = { date: "날짜", state: "상태", created: CREATED_FIELD.name, kind: "종류", members: "묶는 것", check: "확인", basis: "근거", checkedOn: "확인한 날", summaryOf: "요약 근거", when: "적용 조건", opens: "열 때" } as const;
export const MEMORY_STATES = { live: "쓰는 중", replaced: "대체됨" } as const;
/**
 * 행 종류: 사실(비면 사실, 옛 행은 채우지 않는다)과 묶음. 묶음은 주제 하나의 요약 한 줄(제목)이고 "묶는 것" 관계로 사실 여럿을 가리킨다.
 * 묶인 사실은 대체되지 않고 그대로 쓰는 중이며, 색인에서 묶음 한 줄 아래로 접힌다(2026-11-06 결정: 원래 사실은 그대로 두고, 묶음이 그 사실들을 아래에 두는 관계로 잇는다).
 * "묶였다"는 저장하지 않고 묶음의 관계에서 계산한다. 묶음의 날짜는 요약을 마지막으로 맞춘 날이다
 */
export const MEMORY_KINDS = { fact: "사실", bundle: "묶음" } as const;
/**
 * 확인: 사실을 확인했나(확인함) 짐작인가. 근거는 어떻게 알았나(링크·시험·읽은 곳), 확인한 날은 마지막으로 맞다고 본 날이다. 비면 예전 행(적지 않았다)이다.
 * 확인한 날은 날짜 칸(사실이 맞던 날)과 따로 둔다: 날짜를 바꾸면 묶음의 낡은 요약 판정(사실 날짜 > 묶음 날짜)이 잘못 걸린다(꿈꾸기 스레드 2026-11-09).
 * 확인한 규칙과 근거를 함께 적은 에이전트가 기억에서 가장 덕을 봤다(Anthropic "The components of agent memory" 2026-11-06, 2026-11-09 4b에 넣기)
 */
export const MEMORY_CHECKS = { checked: "확인함", guess: "짐작" } as const;
/** 세션을 열 때 싣는 색인(소개 글 + 쓰는 중인 줄)의 상한(글자 수). 넘으면 가장 오래된 줄(묶음 줄 포함)부터 싣지 않는다(지우지 않는다) */
export const MEMORY_MAX = 3_000;
/** 사실 한 줄의 상한: 행 제목 하나(원천 제목 상한 200자) */
export const REMEMBER_MAX = 200;

/** 메모리 데이터베이스의 칸(원천에 칸을 둘 때의 모양): init과 옮기기가 같은 정의를 쓴다 */
/** 관계 칸(묶는 것)은 대상이 이 데이터베이스 자신이다(self). 원천은 관계 대상이 이미 데이터베이스여야 받아서, 관계 아닌 칸을 먼저 둔다 */
/** later: 처음 만들 때 두지만, 예전 데이터베이스에 없어도 된다(그 칸을 처음 쓰는 remember나 migrate가 더한다) */
export const MEMORY_SCHEMA: readonly { name: string; type: "date" | "select" | "created_time" | "relation" | "text"; options?: readonly string[]; self?: true; later?: true }[] = [
  { name: MEMORY_FIELDS.date, type: "date" },
  { name: MEMORY_FIELDS.state, type: "select", options: Object.values(MEMORY_STATES) },
  ...COMMON_FIELDS,
  { name: MEMORY_FIELDS.kind, type: "select", options: Object.values(MEMORY_KINDS) },
  { name: MEMORY_FIELDS.members, type: "relation", self: true },
  { name: MEMORY_FIELDS.check, type: "select", options: Object.values(MEMORY_CHECKS), later: true },
  { name: MEMORY_FIELDS.basis, type: "text", later: true },
  { name: MEMORY_FIELDS.checkedOn, type: "date", later: true },
  { name: MEMORY_FIELDS.summaryOf, type: "text", later: true },
];

/** 메모리 행 하나(칸 이름 → 값을 읽은 모양) */
export type MemoryRow = { id: string; title: string; values: Readonly<Record<string, unknown>> };

// 아래 함수는 만든 세션 스크립트에도 글로 옮겨진다(embedFunctions): 바깥 이름은 MEMORY_FIELDS·MEMORY_STATES·MEMORY_CHECKS·MEMORY_KINDS·MEMORY_MAX·MEMORY_FOLD_AT·FOLD_DEBT·DREAM_MAX·DREAM_FOLD_MAX·DREAM_WHY와 서로뿐이다(bundleBasis 포함)

/** 행을 더한 때: 원천의 생성시각(ISO 시각), 없으면 날짜. 차례(새로 더함·같은 날 안의 앞뒤)는 이것으로 가른다 */
export function memoryAddedAt(r: MemoryRow): string {
  const c = r.values[MEMORY_FIELDS.created];
  return typeof c === "string" && c ? c : memoryDate(r);
}
/** 사실이 맞던 날: 날짜 칸, 비면 생성시각의 날(원천이 준 ISO 시각의 앞 10자) */
export function memoryDate(r: MemoryRow): string {
  const at = (k: string) => (typeof r.values[k] === "string" ? (r.values[k] as string) : "");
  return at(MEMORY_FIELDS.date) || at(MEMORY_FIELDS.created).slice(0, 10);
}
/** 묶음 행인가(종류가 비면 사실) */
export function isBundle(r: MemoryRow): boolean {
  return r.values[MEMORY_FIELDS.kind] === MEMORY_KINDS.bundle;
}
/** 묶음이 가리킨 행 id들: 원천 행 답은 id 목록, 원천 문서 읽기 답은 {id, …} 목록이다 */
export function membersOf(r: MemoryRow): string[] {
  const v = r.values[MEMORY_FIELDS.members];
  return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? (x as { id: string }).id : "")).filter(Boolean) : [];
}
/** 원천이 준 칸 정의 하나(읽을 수 있는 것만): select 칸은 보기 id → 이름 */
export type MemoryField = { id: string; name: string; type?: string; options: { id: string; name: string }[] };
/**
 * 원천 답의 칸 정의를 경계에서 한 번 판정한다(순수): id·이름이 글자인 칸만 남긴다. 모양이 다른 칸 하나가 시작 글 전체를 멈추던 길을 닫는다
 * @intent principle:code.checked-at-boundary@1
 */
export function memoryFieldsOf(raw: unknown): MemoryField[] {
  if (!Array.isArray(raw)) return [];
  const named = (x: unknown): x is { id: string; name: string } => !!x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" && typeof (x as { name?: unknown }).name === "string";
  return raw.filter(named).map((f) => {
    const o = (f as { options?: unknown }).options, t = (f as { type?: unknown }).type;
    return { id: f.id, name: f.name, ...(typeof t === "string" ? { type: t } : {}), options: Array.isArray(o) ? o.filter(named).map((x) => ({ id: x.id, name: x.name })) : [] };
  });
}
/**
 * 원천 답의 행 쪽 하나를 경계에서 한 번 판정해 메모리 행으로 읽는다(순수): id가 빈 글자가 아닌 객체만 행이고, 칸 값은 칸 정의로 이름을 붙인다(select는 보기 이름).
 * 못 읽은 행은 버리지 않고 센다(dropped): 원천엔 그대로 있고, 시작 글이 뺀 수를 밝힌다(몰래 줄지 않는다).
 * 2026-11-16 전수 점검(전화 대화 af7d30a7d4b5e984a4e8): null 행 하나·모양이 다른 칸 하나가 던져 시작 글의 메모리·판·알림이 통째로 빠지던 길
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
export function memoryRowsOf(fields: readonly MemoryField[], raw: readonly unknown[]): { rows: MemoryRow[]; dropped: number } {
  const rows: MemoryRow[] = [];
  let dropped = 0;
  for (const r of raw) {
    const id = r && typeof r === "object" ? (r as { id?: unknown }).id : undefined;
    if (typeof id !== "string" || !id) { dropped++; continue; }
    const t = (r as { title?: unknown }).title, v = (r as { values?: unknown }).values;
    const values = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    const named = fields.map((f) => [f.name, f.type === "select" ? f.options.find((o) => o.id === values[f.id])?.name : values[f.id]] as const).filter(([, x]) => x !== undefined && x !== null);
    rows.push({ id, title: typeof t === "string" ? t : typeof t === "number" ? String(t) : "", values: Object.fromEntries(named) });
  }
  return { rows, dropped };
}
/** 쓰는 중인 행(대체되지 않은 것) */
export function liveMemory(rows: readonly MemoryRow[]): MemoryRow[] {
  return rows.filter((r) => r.values[MEMORY_FIELDS.state] !== MEMORY_STATES.replaced);
}
/** 쓰는 중인 묶음에 든 사실 id(계산: 사실 행에 적지 않는다) */
export function foldedIds(rows: readonly MemoryRow[]): Set<string> {
  return new Set(liveMemory(rows).filter(isBundle).flatMap(membersOf));
}
/**
 * 색인 한 줄. 사실은 "- 사실 (날짜, 행 id 앞 8자)"(짐작이면 앞에 "(짐작)"), 묶음은 "- [묶음] 요약 (사실 n개, 날짜, 행 id 앞 8자)"(n은 쓰는 중인 사실만).
 * 행 id 앞부분은 --replaces·--in·show로 가리킬 때 쓴다. rows를 주면 묶음의 사실 수를 센다
 */
/**
 * 줄에 싣는 짧은 행 id: 원천 행(UUID)은 앞 8자, 책 안 행(`<책 id>:<꼬리>`, 번호 책의 `number:…:f-…`)은 꼬리. 앞 8자를 쓰면 책 안 행이 모두 같은 글(`number:`)이 되어 고를 수 없었다.
 * 서버 사실 쓰기(addFact)의 replaces가 이 꼬리를 그 책의 행으로 푼다
 */
export function rowTag(id: string): string {
  const cut = id.lastIndexOf(":");
  return cut >= 0 ? id.slice(cut + 1) : id.slice(0, 8);
}
export function memoryLine(r: MemoryRow, rows?: readonly MemoryRow[]): string {
  const date = memoryDate(r);
  if (!isBundle(r)) return `- ${r.values[MEMORY_FIELDS.check] === MEMORY_CHECKS.guess ? "(짐작) " : ""}${r.title} (${[date, rowTag(r.id)].filter(Boolean).join(", ")})`;
  const live = new Set(liveMemory(rows ?? []).filter((x) => !isBundle(x)).map((x) => x.id));
  const n = membersOf(r).filter((id) => !rows || live.has(id)).length;
  return `- [묶음] ${r.title} (${[`사실 ${n}개`, date, rowTag(r.id)].filter(Boolean).join(", ")})`;
}
/**
 * 줄의 새로움: 사실은 더한 때, 묶음은 묶음을 만든 때·요약을 맞춘 날·안에 든 사실을 더한 때 가운데 가장 늦은 것(새 사실을 넣은 묶음은 새 줄이다).
 * 넘칠 때 무엇을 남길지 이것 하나로 가른다(memoryIndex)
 */
export function memoryFreshness(r: MemoryRow, rows: readonly MemoryRow[]): string {
  if (!isBundle(r)) return memoryAddedAt(r);
  const byId = new Map(rows.map((x) => [x.id, x]));
  return [memoryAddedAt(r), memoryDate(r), ...membersOf(r).map((id) => byId.get(id)).filter((x): x is MemoryRow => !!x).map(memoryAddedAt)].reduce((a, b) => (b > a ? b : a), "");
}
/**
 * 세션을 열 때 싣는 색인: 소개 글, 쓰는 중인 묶음마다 한 줄, 묶지 않은 쓰는 중인 사실 한 줄씩(세 겹 가운데 맨 위, rule:neuron.nodes).
 * 묶인 사실은 show <묶음 id>로 본다. 다 이은 글(size자)이 상한을 넘으면(over) 묶음 줄과 사실 줄을 가리지 않고 새로운 줄(memoryFreshness)부터
 * 상한 안에 드는 데까지만 싣는다. 싣지 않은 줄 수가 hidden이다(가장 오래된 것들, 원천엔 그대로 있다). 줄 차례는 자르지 않을 때와 같다.
 * 예전엔 묶음 줄을 다 두고 묶지 않은 사실만 잘라, 넘치면 묶지 않은 사실(보통 가장 새 사실)이 빠졌다(조정 2026-11-15, 전화 대화 d3cd1214e36d9cdc961c)
 * @intent principle:data.no-loss@2 rule:neuron.context-size@1
 */
export function memoryIndex(intro: string, rows: readonly MemoryRow[]): { text: string; over: boolean; hidden: number; size: number } {
  const live = liveMemory(rows), folded = foldedIds(rows);
  const shown = live.filter((r) => isBundle(r) || !folded.has(r.id));
  // 줄 차례: 묶음 줄 다음에 묶지 않은 사실(자르지 않을 때와 같다)
  const lines = [...shown.filter(isBundle), ...shown.filter((r) => !isBundle(r))];
  const glue = (ls: readonly MemoryRow[]) => [intro.trim(), ls.map((r) => memoryLine(r, rows)).join("\n")].filter(Boolean).join("\n\n");
  const all = glue(lines);
  if (all.length <= MEMORY_MAX) return { text: all, over: false, hidden: 0, size: all.length };
  const keep = new Set<MemoryRow>();
  const text = () => glue(lines.filter((r) => keep.has(r)));
  // 새로운 줄부터 채우고, 처음 넘는 줄에서 멈춘다: 빠지는 것은 늘 가장 오래된 줄들이다(짧은 옛 줄이 사이사이 끼지 않게).
  // 새로움이 같으면(생성시각 없이 같은 날) 원천이 늦게 낸 행이 새것이다
  const order = lines.map((r) => ({ r, at: memoryFreshness(r, rows), i: live.indexOf(r) })).sort((a, b) => b.at.localeCompare(a.at) || b.i - a.i).map((x) => x.r);
  for (const r of order) {
    keep.add(r);
    if (text().length > MEMORY_MAX) { keep.delete(r); break; }
  }
  return { text: text(), over: true, hidden: lines.length - keep.size, size: all.length };
}
/**
 * 시작 글에 그릴 때 선반 가리킴 줄(use-cases/own-memory pointerTitle)이 줄마다 되풀이하는 여는 명령을 한 번만 적는다(순수): 줄에는 행 id만 남고, 명령은 끝의 한 줄이 준다.
 * 같은 명령이 한 번뿐이면 그대로 둔다. 원천의 행과 상한 셈(memoryIndex)은 바꾸지 않는다
 * @intent principle:meta.lean-context@2
 */
export function sharePointers(text: string): string {
  const POINTER = / → `([^`]* shelf show "[^"]+") ([0-9a-f]{8})`/g;
  const count = new Map<string, number>();
  for (const m of text.matchAll(POINTER)) count.set(m[1]!, (count.get(m[1]!) ?? 0) + 1);
  const shared = [...count].filter(([, n]) => n > 1).map(([cmd]) => cmd);
  if (!shared.length) return text;
  const name = (cmd: string) => `배움${shared.length > 1 ? shared.indexOf(cmd) + 1 : ""}`;
  return text.replace(POINTER, (whole, cmd: string, id: string) => (shared.includes(cmd) ? ` → ${name(cmd)} ${id}` : whole))
    + shared.map((cmd) => `\n- "열 때" 줄의 증상이나 일을 만나면 먼저 \`${cmd} <${name(cmd)} id>\`로 열어요`).join("");
}
/**
 * 접기 물금(글자 수): 색인이 이보다 크면 사실을 더한 세션이 끝내기 전에 제 몫을 접는다(끝 훅이 한 번 막는다).
 * 상한보다 낮게 두어, 세션 여럿이 동시에 한 줄씩 더해도 상한에 닿기 전에 접힌다(상한에 맞추면 여유 6자로 모두가 늘 막혔다, 조정 2026-11-15)
 */
export const MEMORY_FOLD_AT = 2_400;
/**
 * 상한을 넘은 색인에서 사실을 더한 세션 하나가 갚는 묵은 사실의 수. 꿈꾸기(몰아서 돌아보기)가 도는 자리는 몇 안 되어, 그것만 믿은 자리에는 빚이 쌓이기만 했다
 * (한 자리 292줄·52,365자, 전화 대화 cd724c4b2db769ee5e54 차례 1). 더하는 수보다 많이 갚아야 줄어든다
 */
export const FOLD_DEBT = 10;
/**
 * 접을 몫(순수): due는 이 세션이 더한 사실(added: 행 id) 가운데 아직 쓰는 중이고 묶이지 않은 것(색인이 물금 아래면 없다),
 * debt는 색인이 상한까지 넘었을 때 함께 갚을 남은 사실, 오래된 것부터 FOLD_DEBT개(실리지 않아 아무 세션도 못 보는 줄이 먼저다). 더한 것이 없는 세션은 지지 않는다
 */
export function foldDue(intro: string, rows: readonly MemoryRow[], added: readonly string[]): { due: MemoryRow[]; debt: MemoryRow[]; size: number } {
  const size = memoryIndex(intro, rows).size;
  if (size <= MEMORY_FOLD_AT || !added.length) return { due: [], debt: [], size };
  const folded = foldedIds(rows), mine = new Set(added);
  const loose = liveMemory(rows).filter((r) => !isBundle(r) && !folded.has(r.id));
  const debt = size > MEMORY_MAX ? loose.filter((r) => !mine.has(r.id)).sort((a, b) => memoryAddedAt(a).localeCompare(memoryAddedAt(b))).slice(0, FOLD_DEBT) : [];
  return { due: loose.filter((r) => mine.has(r.id)), debt, size };
}
/**
 * 넣을 만한 묶음(순수, 길잡이): 사실과 낱말(두 글자 넘는 띄어쓴 말)이 많이 겹치는 쓰는 중인 묶음부터 n개. 겹치지 않으면 내지 않는다.
 * 고르기는 사실을 아는 세션이 한다: 이것은 후보만 보여 준다
 */
export function foldHints(fact: MemoryRow, rows: readonly MemoryRow[], n: number): MemoryRow[] {
  const words = (s: string) => new Set(s.toLowerCase().split(/[\s\p{P}\p{S}]+/u).filter((w) => w.length >= 2));
  const mine = words(fact.title);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return liveMemory(rows).filter(isBundle)
    .map((b) => { const ws = words([b.title, ...membersOf(b).map((id) => byId.get(id)?.title ?? "")].join(" ")); let k = 0; for (const w of mine) if (ws.has(w)) k++; return { b, k }; })
    .filter((x) => x.k > 0).sort((a, b) => b.k - a.k).slice(0, n).map((x) => x.b);
}
/**
 * 묶음 요약의 근거 지문(순수): 묶음이 가리킨 사실들의 id·제목·상태를 id 차례로 이은 글의 FNV-1a 32비트 값.
 * 요약을 맞출 때 적어 두고(요약 근거 칸), 지금 지문과 다르면 요약이 낡았을 수 있다. 날짜로 가르면 같은 날 더한 사실·옛 날짜 사실을 넣은 것을 놓쳤다.
 * 확인·근거·확인한 날은 넣지 않는다(사실의 뜻이 바뀌지 않는다). 사실은 바뀌면 새 행이라(대체) 사실마다 판을 따로 적지 않는다
 */
export function bundleBasis(memberIds: readonly string[], rows: readonly MemoryRow[]): string {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const text = [...new Set(memberIds)].sort().map((id) => { const r = byId.get(id); return [id, r?.title ?? "", r ? String(r.values[MEMORY_FIELDS.state] ?? MEMORY_STATES.live) : "(없음)"].join("\t"); }).join("\n");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
/**
 * 묶음 문제(순수): 가리킨 행이 없거나 묶음임, 한 사실이 두 묶음에, 쓰는 중인 사실이 없는 묶음, 낡은 요약(요약 근거가 없거나 지금 지문과 다름: 다시 볼 것, 막지 않는다).
 * 낡음은 지문 한 길로만 가른다. 날짜는 날까지라 같은 날 더한 사실을 못 가르고, 시각을 더해도 옛 날짜 사실을 넣은 것은 못 가른다
 * 행마다 { id, say, stale }. stale이면 요약만 다시 보면 된다
 */
export function bundleProblems(rows: readonly MemoryRow[]): { id: string; say: string; stale: boolean }[] {
  const out: { id: string; say: string; stale: boolean }[] = [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const owner = new Map<string, string>();
  for (const b of liveMemory(rows).filter(isBundle)) {
    const name = `묶음 "${b.title}"(${b.id.slice(0, 8)})`;
    const facts = membersOf(b).map((id) => [id, byId.get(id)] as const);
    for (const [id, r] of facts) {
      if (!r) { out.push({ id: b.id, say: `${name}이 가리킨 행 ${id.slice(0, 8)}가 메모리에 없어요`, stale: false }); continue; }
      if (isBundle(r)) { out.push({ id: b.id, say: `${name}이 묶음(${id.slice(0, 8)})을 가리켜요: 묶음 안에 묶음은 두지 않아요(세 겹까지)`, stale: false }); continue; }
      const o = owner.get(id);
      if (o && o !== b.id) out.push({ id: b.id, say: `사실 ${id.slice(0, 8)}가 묶음 ${o.slice(0, 8)}와 ${b.id.slice(0, 8)} 둘에 들었어요: 사실 하나는 묶음 하나에만`, stale: false });
      else owner.set(id, b.id);
    }
    const live = facts.filter(([, r]) => r && !isBundle(r) && r.values[MEMORY_FIELDS.state] !== MEMORY_STATES.replaced);
    if (!live.length) { out.push({ id: b.id, say: `${name}에 쓰는 중인 사실이 없어요: 지우거나 대체됨으로 둬요`, stale: false }); continue; }
    const gone = facts.filter(([, r]) => r && r.values[MEMORY_FIELDS.state] === MEMORY_STATES.replaced).length;
    // 지문으로만 가른다(계산, stale을 따로 적지 않는다). 근거가 없는 예전 묶음은 무엇으로 요약했는지 모르니 한 번 다시 본다(꿈꾸기가 --title로 근거를 적는다)
    const basis = b.values[MEMORY_FIELDS.summaryOf];
    if (typeof basis !== "string" || !basis) out.push({ id: b.id, say: `${name}의 요약에 근거가 없어요(근거를 적기 전에 맞춘 요약): 다시 보고 요약을 맞춰요`, stale: true });
    else if (basis !== bundleBasis(membersOf(b), rows)) out.push({ id: b.id, say: `${name}의 요약이 낡았을 수 있어요(요약을 맞춘 뒤 안의 사실이 더해지거나 빠지거나 바뀌었어요${gone ? `, 대체된 사실 ${gone}개` : ""}): 다시 보고 요약을 맞춰요`, stale: true });
  }
  return out;
}
/**
 * 같은 사실(같음): 날짜 꼬리 "(2026-11-06)"·띄어쓰기·대소문자·끝 문장부호만 다르다.
 * 줄을 건너뛰는(더하지 않거나 옮기지 않는) 판정은 이것만 쓴다: 글자가 다른 줄을 같다고 보면 그 사실을 잃는다(review F24, `a-b.example`과 `ab.example`)
 * @intent principle:data.no-loss@2
 */
export function sameFact(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s*\(\d{4}-\d{2}-\d{2}[^)]*\)\s*$/, "").replace(/\s+/g, " ").trim().replace(/[\s.。!?…]+$/u, "").toLowerCase();
  const x = norm(a), y = norm(b);
  return !!x && x === y;
}

/**
 * 닮은 사실(닮음): 같지는 않지만 공백·문장부호·기호를 뺀 글이 같거나, 글자 세 개 묶음이 90% 넘게 겹친다(Graphiti의 거르기와 같은 결, 모델에 묻지 않는다).
 * 닮음은 알리기만 하고 건너뛰지 않는다: 같은 사실인지는 쓰는 쪽이 정한다(--replaces·--distinct)
 */
export function similarFact(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s*\(\d{4}-\d{2}-\d{2}[^)]*\)\s*$/, "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const grams = (s: string) => { const g = new Set<string>(); for (let i = 0; i + 3 <= s.length; i++) g.add(s.slice(i, i + 3)); return g; };
  const gx = grams(x), gy = grams(y);
  if (!gx.size || !gy.size) return false;
  let both = 0;
  for (const g of gx) if (gy.has(g)) both++;
  return both / (gx.size + gy.size - both) >= 0.9;
}
/** 꿈꾸기 한 차례에 보는 행의 상한(돌아보기 한 번에 대조할 만큼) */
export const DREAM_MAX = 10;
/** 꿈꾸기 차례의 까닭: 다시 볼 묶음 → 새 사실 → 가장 오래 확인하지 않은 사실 */
export const DREAM_WHY = { fold: "묶지 않은 사실(색인이 물금을 넘음)", bundle: "다시 볼 묶음", fresh: "확인하지 않은 사실", oldest: "오래 확인하지 않음" } as const;
/** 색인이 물금을 넘었을 때 꿈꾸기 한 차례에 보는 행의 상한: 세션들이 남긴 빚(묶지 않은 사실)을 하루 한 번에 갚을 만큼 */
export const DREAM_FOLD_MAX = 30;
/** 꿈꾸기 한 차례의 자리 수(순수): 색인이 물금을 넘었으면 빚을 갚을 만큼 더 본다. 자리의 dream과 서버의 수명 판정이 같이 쓴다 */
export function dreamSize(over: boolean): number {
  return over ? DREAM_FOLD_MAX : DREAM_MAX;
}
/** 꿈꾸기 차례 한 자리: 행, 까닭, 묶음이면 안의 쓰는 중인 사실(같은 자리에서 고치고 요약을 맞춘다), 사실이면 든 묶음 id(없으면 묶지 않음) */
export type DreamItem = { row: MemoryRow; why: string; inside: MemoryRow[]; bundle: string | null };
/**
 * 꿈꾸기 차례(순수): 몰아서 돌아보기가 이번에 작업 흔적과 대조할 쓰는 중인 행을 고른다. 맞는지는 판정하지 않고 고르기만 한다(대조는 돌아보기 세션의 모델).
 * 보는 단위는 주제다: 묶음은 한 자리이고 안의 사실을 함께 내서, 사실을 고친 뒤 그 자리에서 요약을 맞춘다(꿈꾸기 = 고치기 + 묶기, 2026-11-09 결정: 묶기와 한 걸음으로 합친다).
 * 0) 색인이 물금을 넘었으면(fold) 묶지 않은 사실, 오래된 것부터, 1) 요약이 낡았을 수 있는 묶음(안의 사실이 바뀜: 자주 바뀌는 주제), 2) 확인하지 않은 사실, 늦게 더한 것부터(일하며 빨리 적어 틀리기 쉽고, 넣을 묶음도 정해야 한다),
 * 3) 남은 자리는 오래된 것부터: 확인하지 않은 사실이 먼저, 확인한 사실은 확인한 날이 가장 오래된 것부터. 다 늘 보지 않고 돌아가며 본다. 한 번에 max자리까지, 열에 셋은 3)의 몫이라 새 사실이 많은 날에도 오래된 행이 돈다
 */
export function dreamQueue(rows: readonly MemoryRow[], max: number, fold = false): DreamItem[] {
  const out: DreamItem[] = [];
  const taken = new Set<string>();
  const live = liveMemory(rows);
  const byId = new Map(live.map((r) => [r.id, r]));
  const owner = new Map<string, string>();
  for (const b of live.filter(isBundle)) for (const id of membersOf(b)) if (!owner.has(id)) owner.set(id, b.id);
  // 오래된 사실 몫(열에 셋): 새 사실이 많은 날에도 오래된 행이 돌아가며 보이게 묶음·새 사실은 그만큼 남기고 채운다
  const keep = Math.floor(max * 0.3);
  const take = (row: MemoryRow, why: string, cap: number) => {
    if (out.length >= cap || taken.has(row.id)) return;
    const inside = isBundle(row) ? membersOf(row).map((id) => byId.get(id)).filter((r): r is MemoryRow => !!r && !isBundle(r)) : [];
    for (const r of [row, ...inside]) taken.add(r.id);
    out.push({ row, why, inside, bundle: isBundle(row) ? null : owner.get(row.id) ?? null });
  };
  // 0) 색인이 물금을 넘었으면(fold) 묶지 않은 사실이 먼저, 오래된 것부터(넘치면 먼저 빠지는 줄): 더한 세션이 접지 못하고 남긴 빚을 받는다
  if (fold) { const folded = foldedIds(rows); for (const r of live.filter((r) => !isBundle(r) && !folded.has(r.id)).sort((a, b) => memoryAddedAt(a).localeCompare(memoryAddedAt(b)))) take(r, DREAM_WHY.fold, max - keep); }
  const stale = new Set(bundleProblems(rows).filter((p) => p.stale).map((p) => p.id));
  for (const b of live.filter((r) => isBundle(r) && stale.has(r.id))) take(b, DREAM_WHY.bundle, max - keep);
  // 확인한 날: 확인함이고 날이 적힌 행만, 아니면 빈 글(확인하지 않음)
  const seen = (r: MemoryRow) => (r.values[MEMORY_FIELDS.check] === MEMORY_CHECKS.checked && typeof r.values[MEMORY_FIELDS.checkedOn] === "string" ? (r.values[MEMORY_FIELDS.checkedOn] as string) : "");
  const facts = live.filter((r) => !isBundle(r));
  // 확인하지 않은 사실, 가장 늦게 더한 것부터(생성시각: 같은 날 안의 앞뒤도 가른다). 날 경계(since)는 두지 않는다:
  // 사실은 바뀌면 새 행이라 확인했는지만 보면 되고, 하루에도 일이 많아 날로 자르면 경계에 걸친 행이 흔들린다
  for (const r of facts.filter((r) => !seen(r)).sort((a, b) => memoryAddedAt(b).localeCompare(memoryAddedAt(a)))) take(r, DREAM_WHY.fresh, max - keep);
  // 확인하지 않은 사실이 먼저(그 안에선 오래된 날짜부터, 같은 날이면 먼저 더한 것부터), 다음 확인한 날이 오래된 것부터
  const at = (r: MemoryRow) => (seen(r) || "0000-00-00") + "|" + memoryDate(r) + "|" + memoryAddedAt(r);
  for (const r of [...facts].sort((a, b) => at(a).localeCompare(at(b)))) take(r, DREAM_WHY.oldest, max);
  return out;
}
/**
 * 수명(설계 판 2 5절, 걸음 7): 사실은 처음부터 기한이 있고, 기한 안에 다시 확인되지 않으면 버릴 후보다. 기한은 저장하지 않고 계산한다(사실만 저장).
 * 마지막으로 본 날은 확인한 날(확인함일 때)·사실이 맞던 날·더한 날 가운데 늦은 날이다. 사람이 적은 기한(expires)이 있으면 그 날이 이긴다.
 * 묶음은 후보가 아니다(안의 사실이 각자 기한을 진다). 대체된 행도 아니다(이미 유효가 닫혔다). 정하는 것은 정책의 승인자다: 이것은 후보만 낸다
 * @intent principle:data.facts-only@3 principle:code.pure-largest@1
 */
export function memoryLastSeen(r: MemoryRow): string {
  const checked = r.values[MEMORY_FIELDS.check] === MEMORY_CHECKS.checked && typeof r.values[MEMORY_FIELDS.checkedOn] === "string" ? (r.values[MEMORY_FIELDS.checkedOn] as string).slice(0, 10) : "";
  return [checked, memoryDate(r), memoryAddedAt(r).slice(0, 10)].reduce((a, b) => (b > a ? b : a), "");
}
/** 달력 날(YYYY-MM-DD)에 n일을 더한 날(순수, 그레고리력 정수 셈: 시계·시간대를 모른다) */
export function dayAfter(day: string, n: number): string {
  const [y0, m0, d0] = day.split("-").map(Number) as [number, number, number];
  // 날 → 1970-01-01부터 날 수(Howard Hinnant의 days_from_civil), 더하고, 되돌린다(civil_from_days)
  const y = m0 <= 2 ? y0 - 1 : y0, era = Math.floor(y / 400), yoe = y - era * 400;
  const doy = Math.floor((153 * (m0 + (m0 > 2 ? -3 : 9)) + 2) / 5) + d0 - 1, doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  const z = era * 146097 + doe - 719468 + n + 719468;
  const e2 = Math.floor(z / 146097), doe2 = z - e2 * 146097;
  const yoe2 = Math.floor((doe2 - Math.floor(doe2 / 1460) + Math.floor(doe2 / 36524) - Math.floor(doe2 / 146096)) / 365);
  const doy2 = doe2 - (365 * yoe2 + Math.floor(yoe2 / 4) - Math.floor(yoe2 / 100)), mp = Math.floor((5 * doy2 + 2) / 153);
  const d = doy2 - Math.floor((153 * mp + 2) / 5) + 1, m = mp + (mp < 10 ? 3 : -9), yy = yoe2 + e2 * 400 + (m <= 2 ? 1 : 0);
  return `${String(yy).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
/** 기한 지난 사실(순수): today는 YYYY-MM-DD, expires는 행 id → 사람이 적은 기한(YYYY-MM-DD). 기한이 이른 것부터 */
export function memoryExpired(rows: readonly MemoryRow[], ttlDays: number, today: string, expires: ReadonlyMap<string, string> = new Map()): { row: MemoryRow; due: string }[] {
  if (!Number.isInteger(ttlDays) || ttlDays < 1) throw new Error(`수명 일수는 1 이상의 정수예요: ${ttlDays}`);
  const plus = (day: string, n: number) => dayAfter(day, n);
  return liveMemory(rows).filter((r) => !isBundle(r))
    .map((r) => { const seen = memoryLastSeen(r); return { row: r, due: expires.get(r.id) ?? (seen ? plus(seen, ttlDays) : "") }; })
    .filter((x) => x.due !== "" && x.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || a.row.id.localeCompare(b.row.id));
}
