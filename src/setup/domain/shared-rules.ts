/**
 * 남의 프로젝트 규칙 읽기(순수, 판정 한 곳): 프로젝트 목록 행의 "읽는 프로젝트"(ProjectRecord.reads)가 정본이고, 무엇을 읽어도 되나·키가 맞나·누구를 묻나는 모두 여기서 나온다.
 * 읽는 것은 규칙 쪽 부분(SHARED_PARTS)뿐이다. 그 프로젝트의 메모리·제보·작업 기록은 읽지 않는다: 리뷰가 맞대 볼 것은 규칙이지 남의 기억이 아니다(조정 2026-11-12, 대화 ccdc9116 차례 5).
 * 키는 부분 문서 하나씩 읽기만 받는다(기본 원천의 문서 권한은 그 문서와 그 아래 모두에 가서, .dna를 주면 메모리까지 읽힌다). 그래서 읽는 쪽은 대상의 .dna를 읽지 못하고,
 * 제 키에 받은 문서마다 위 문서(.dna)와 그 행의 종류로 부분을 가른다(SeenDoc). 어느 프로젝트 이름도 모른다: 칸에 값이 있는 행이면 누구든 같은 길이다.
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1
 */
import type { ProjectRecord } from "../../contracts/project";
import type { PartId } from "../../contracts/source";
import { PRODUCT } from "../../contracts/neuron-package";

/** 남이 읽어도 되는 부분(규칙 쪽) */
export const SHARED_PARTS: readonly PartId[] = ["rules", "principles", "context", "spec"];
/**
 * 읽는 쪽이 대상마다 꼭 읽어야 하는 부분: 규칙. 맥락·스펙·제품 원칙은 대상이 선언에 걸었으면 함께 읽고, 없으면 빠졌다고 하지 않는다.
 * 대상이 필수 부분(맥락 등)을 갖췄나는 그 저장소의 check(parts partNeeds)가 한 곳에서 본다: 읽는 쪽은 남의 .dna를 볼 수 없어
 * 그것이 대상에 없는지 제 키에서 빠졌는지 가를 수 없고, 같은 판정을 두 곳에 두면 대상 하나의 빈 곳이 읽는 쪽 모두를 막는다(조정 2026-11-16, 전화 대화 0eed42d4cde21f903458 차례 8)
 */
export const NEEDED_SHARED: readonly PartId[] = ["rules"];

/** 읽는 키가 받은 문서 하나(어댑터가 읽은 것): 위 문서(.dna면 프로젝트의 부분 DB 자리)와, 그 위 데이터베이스의 행이면 부분 종류·사본 이름 */
export type SeenDoc = { id: string; title?: string; access: string; parent?: string | null; part?: PartId; topic?: string };

/** 묻는 말(이름이나 id)에 맞는 프로젝트 */
/** 목록에서 id나 이름으로 프로젝트 하나(순수): 규칙 읽기·칸 고치기가 같이 쓴다 */
export const projectAsked = (all: readonly ProjectRecord[], ask: string) => all.find((p) => p.id === ask) ?? all.find((p) => p.name === ask.trim());

/**
 * 읽을 대상 고르기(순수): 묻는 프로젝트가 내 "읽는 프로젝트" 칸에 있어야 한다. 없으면 원천에 묻지 않고 실패한다(짐작해서 읽어 보지 않는다)
 */
export function readTarget(self: ProjectRecord, all: readonly ProjectRecord[], ask: string): { ok: true; project: ProjectRecord } | { ok: false; error: string } {
  const p = projectAsked(all, ask);
  if (!p) return { ok: false, error: `프로젝트 목록에 "${ask}"가 없어요` };
  if (p.id === self.id) return { ok: false, error: `${p.name}는 이 프로젝트 자신이에요: 제 규칙은 지시 글에 이미 있어요` };
  if (!(self.reads ?? []).includes(p.id)) return { ok: false, error: `${self.name}의 "읽는 프로젝트"에 ${p.name}가 없어요: 읽으려면 프로젝트 목록의 ${self.name} 행 "읽는 프로젝트" 칸에 더하고 키를 다시 받아요` };
  return { ok: true, project: p };
}

/**
 * "읽는 프로젝트" 칸 바꾸기(순수, neuron rules grant|revoke): 새 칸 값과 바뀐 것. 읽는 쪽이 제 칸을 고치려 하면(부른 자리가 그 프로젝트) 원천에 묻기 전에 실패한다:
 * 스스로 읽기를 넓히지 못하게, 칸은 목록 주인(neuron)이 고친다. 모르는 이름이 하나라도 있으면 아무것도 바꾸지 않는다(반쯤 바꾸지 않게)
 */
export function changedReads(callerId: string | undefined, all: readonly ProjectRecord[], readerAsk: string, targets: readonly string[], op: "grant" | "revoke"):
  { ok: true; reader: ProjectRecord; reads: string[]; changed: ProjectRecord[] } | { ok: false; error: string } {
  const reader = projectAsked(all, readerAsk);
  if (!reader) return { ok: false, error: `프로젝트 목록에 "${readerAsk}"가 없어요` };
  if (callerId === reader.id) return { ok: false, error: `${reader.name} 자리에서는 제 "읽는 프로젝트" 칸을 고치지 못해요: 읽기를 스스로 넓히지 않게 목록 주인(${PRODUCT})에게 부탁해요` };
  if (!targets.length) return { ok: false, error: `${op === "grant" ? "더할" : "뺄"} 프로젝트를 하나 이상 적어요` };
  const found = targets.map((t) => [t, projectAsked(all, t)] as const);
  const unknown = found.filter(([, p]) => !p).map(([t]) => t);
  if (unknown.length) return { ok: false, error: `프로젝트 목록에 없어요: ${unknown.join(", ")}(아무것도 바꾸지 않았어요)` };
  const ps = found.map(([, p]) => p!);
  if (ps.some((p) => p.id === reader.id)) return { ok: false, error: `${reader.name}는 자기 자신을 읽는 프로젝트로 두지 않아요: 제 규칙은 지시 글에 이미 있어요` };
  const now = [...(reader.reads ?? [])];
  const reads = op === "grant" ? [...now, ...ps.map((p) => p.id).filter((id, k, a) => !now.includes(id) && a.indexOf(id) === k)] : now.filter((id) => !ps.some((p) => p.id === id));
  const changed = ps.filter((p, k, a) => a.findIndex((x) => x.id === p.id) === k && (op === "grant" ? !now.includes(p.id) : now.includes(p.id)));
  return { ok: true, reader, reads, changed };
}

/** 그 프로젝트의 읽을 부분(순수): 받은 문서 가운데 위 문서가 그 프로젝트의 .dna이고 종류가 규칙 쪽인 것. 차례는 SHARED_PARTS */
export function sharedPartsOf(target: ProjectRecord, seen: readonly SeenDoc[]): (SeenDoc & { part: PartId })[] {
  const of = seen.filter((d): d is SeenDoc & { part: PartId } => d.parent === target.home && !!d.part && SHARED_PARTS.includes(d.part));
  return [...of].sort((a, b) => SHARED_PARTS.indexOf(a.part) - SHARED_PARTS.indexOf(b.part));
}

/**
 * 읽는 키가 칸과 맞나(순수, check와 dna rules가 같은 판단): 빠진 것(칸에 있는데 그 대상의 규칙(NEEDED_SHARED)을 못 읽음)과 넘치는 것(칸에 없는 프로젝트의 부분, 규칙 쪽이 아닌 부분).
 * byKey false(키마다 받은 문서가 없는 원천)면 넘치는 것은 늘 빈다.
 * 칸을 바꾸고 키를 아직 다시 받지 않은 사이에도 갈린다: 칸에서 뺐는데 키가 읽으면 넘치는 것, 칸에 더했는데 키가 못 읽으면 빠진 것
 */
export function readerGaps(self: ProjectRecord, all: readonly ProjectRecord[], seen: readonly SeenDoc[], byKey?: false): { missing: string[]; extra: string[] } {
  const homes = new Map(all.filter((p) => p.id !== self.id).map((p) => [p.home, p] as const));
  const reads = new Set(self.reads ?? []);
  const missing = (self.reads ?? []).flatMap((id) => {
    const p = all.find((x) => x.id === id);
    if (!p) return [`읽는 프로젝트 ${id}가 프로젝트 목록에 없어요`];
    const have = new Set(sharedPartsOf(p, seen).map((d) => d.part));
    return NEEDED_SHARED.filter((part) => !have.has(part)).map((part) => `${p.name}의 ${part} 읽기`);
  });
  // 키마다 받은 문서가 없는 원천(권한은 조직 판정, byKey false)은 넘치는 것을 가르지 않는다: 키가 더 받은 것이 아니라 조직이 보이게 한 것이다
  const extra = byKey === false ? [] : seen.flatMap((d) => {
    const p = d.parent ? homes.get(d.parent) : undefined;
    // 넣기(append)는 남의 것을 읽지 못한다(기본 원천의 KeyDocLevel): 남의 받은함에 작업 요청을 넣는 권한이라 읽기 판정에 들지 않는다
    if (!p || d.access === "append") return [];
    const name = d.title ?? d.id;
    if (!reads.has(p.id)) return [`${p.name}의 ${name}(${d.access}): "읽는 프로젝트"에 없어요`];
    if (!d.part || !SHARED_PARTS.includes(d.part)) return [`${p.name}의 ${name}(${d.access}): 규칙 쪽 부분이 아니에요`];
    if (d.access !== "read") return [`${p.name}의 ${name}: 읽기만 받아요(지금 ${d.access})`];
    return [];
  });
  return { missing, extra };
}

/** 키 몸에 넣을 대상 부분 하나(그 프로젝트 .dna를 읽을 수 있는 쪽이 준 id): 프로젝트 이름이나 id, 부분 종류, 데이터베이스 id */
export type GivenPart = { project: string; part: string; ref: string };

/**
 * 읽는 키가 받을 문서(순수, 키 몸을 낼 때): 준 부분마다 "읽는 프로젝트" 칸에 있는 프로젝트의 규칙 쪽 부분인지 보고 읽기만 준다.
 * 칸에 없는 프로젝트, 규칙 쪽이 아닌 부분(메모리·제보…)을 주면 몸을 내지 않고 실패한다(키가 칸보다 넓어지지 않게).
 * 대상은 하나씩 따로 본다: 칸에 있는데 이번에 규칙 id를 주지 않은 대상(저장소를 아직 못 받음 등)은 키에서 빠지고 later에 그대로 실려
 * 읽는 쪽이 듣는다(조용히 빼지 않는다). 대상 하나의 사정이 나머지의 키를 막지 않게(조정 2026-11-16, 전화 대화 0eed42d4cde21f903458 차례 8).
 * id가 정말 그 프로젝트의 부분인지는 읽는 쪽이 볼 수 없어서, 받은 뒤 readerGaps(check)가 위 문서로 다시 가른다
 */
export function readerKeyDocs(self: ProjectRecord, all: readonly ProjectRecord[], given: readonly GivenPart[]):
  { ok: true; docs: { id: string; access: "read" }[]; later: string[] } | { ok: false; error: string } {
  const got = new Map<string, Set<string>>();
  for (const g of given) {
    const t = readTarget(self, all, g.project);
    if (!t.ok) return t;
    if (!(SHARED_PARTS as readonly string[]).includes(g.part)) return { ok: false, error: `${t.project.name}의 ${g.part}는 규칙 쪽 부분이 아니에요(줄 수 있는 것: ${SHARED_PARTS.join(", ")})` };
    got.set(t.project.id, (got.get(t.project.id) ?? new Set()).add(g.part));
  }
  const later = (self.reads ?? []).flatMap((id) => {
    const p = all.find((x) => x.id === id);
    const lack = NEEDED_SHARED.filter((part) => !got.get(id)?.has(part));
    return lack.length ? [`${p?.name ?? id}(${lack.join(", ")} id 없음)`] : [];
  });
  return { ok: true, docs: [...new Set(given.map((g) => g.ref))].map((id) => ({ id, access: "read" as const })), later };
}

/**
 * 이 프로젝트가 남에게 내놓는 규칙 쪽 부분(순수, neuron rules --shared): 선언이 건 부분(parts partBindings) 가운데 SHARED_PARTS만, 읽는 쪽 키 몸에 그대로 넣을 --read 줄과 함께.
 * 읽는 쪽은 이 프로젝트의 .dna를 볼 수 없어 원천에서 부분 id를 찾지 못한다. 그래서 id는 그 저장소의 선언에서 낸다: 원천을 읽지 않아서, 저장소를 받은 읽는 쪽도 제 자리에서 --root로 낼 수 있다(주인 손이 필요 없다).
 * 목록이나 자리 줄에 사본을 두지 않는다. 선언의 id가 정말 그 프로젝트의 부분인지는 키를 받은 뒤 readerGaps(check)가 위 문서로 다시 가른다
 */
export function ownSharedParts(self: { id: string; name: string }, bound: Partial<Record<PartId, readonly string[]>>): { project: { id: string; name: string }; parts: { part: PartId; ref: string }[]; read: string[] } {
  const parts = SHARED_PARTS.flatMap((part) => (bound[part] ?? []).map((ref) => ({ part, ref })));
  return { project: self, parts, read: parts.map((x) => `${self.id}:${x.part}=${x.ref}`) };
}
