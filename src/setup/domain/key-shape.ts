/**
 * 저장소 키의 모양(한 곳, 원천 종류를 모른다): 이식한 저장소의 원천 키가 무엇을 할 수 있어야 하고 무엇은 없어야 하나를 neuron 부분 이름과 권한(KeyWant)으로.
 * 프로젝트 키는 이 권한(repoKeyOrder)으로 만들고(사람이 앱에서, 또는 init이 설정 키로), check가 실제 키를 같은 권한과 견준다(keyShapeGaps).
 * 원천의 권한 모양(캘린더·공간·문서 권한, 설정 키 안에 드나)은 원천 어댑터만 안다(SourceAdmin.standing의 mint, KeyBodies): 2026-11-18 설계 9611e4f1 4차례에 domain에서 옮겼다.
 * 모양: 제품 공간 쓰기, 작업 캘린더 쓰기, 제안함 넣기, neuron 제보함 넣기, 프로젝트 목록 읽기. 그 밖의 쓰기는 없고, neuron 몫 자리·neuron 공간을 바라는 것보다 넓게 읽지 않는다.
 * neuron 자신(제품 공간이 DNA인 저장소)은 DNA가 제 공간이라 제안함 읽기·넣기·제보함 넣기·목록 읽기를 따로 갖지 않는다.
 * 2026-11-09: 프로젝트 목록 읽기를 모양에 더함(세션이 프로젝트 id로 서려면 목록을 읽어야 하는데, 키마다 사람이 손으로 더했다)
 * @intent rule:neuron.one-click@1 principle:code.same-check@1 rule:neuron.abstract-first@1
 * 2026-11-06: 한 소비 저장소의 세션 환경이 neuron 저장소 키를 붙였는데 키의 뜻이 어디에도 드러나지 않아 check가 원천 문서를 탓했다("키마다의 의도가 잘 드러나지 않아")
 */
import { NEURON_CLI } from "../../contracts/cli";
import type { Can, Grant, KeyGrants, KeyOrder, KeyView, KeyWant } from "./source-schema";
export type { KeyWant } from "./source-schema";

/**
 * neuron 몫의 자리: 제안함(넣기), neuron 제보함(넣기), 프로젝트 목록(읽기).
 * proposalsPart는 제안함이 집의 부분(문서 하나)인가: 그러면 키 권한도 문서 하나에 건다. 아니면 원천 고유의 자리(키 권한은 그 자리 전체).
 * 어느 쪽인지는 제안함 표(domain/source-config PROPOSAL_BOXES)의 종류마다 줄만 가른다
 */
export type NeuronPlaces = { proposals: string; proposalsPart: boolean; inbox: string; projects: string;
  /** 넣기 자리(제안함·제보함)가 원천 키 밖(정본 neuron)에만 있다: 키 모양이 그 넣기를 바라지 않는다(조직 값 home.addsInStore) */ addsOffKey?: true;
  /** 전역 문서(메타·전역 원칙)의 id: 모든 프로젝트 키가 문서 하나씩 읽는다 */ globals?: readonly string[];
  /** 조직 규칙 원천(조직 값 home.rules)의 id: 모든 프로젝트 키가 문서 하나씩 읽는다. 전역 문서와 이름을 갈라 키 요청을 받는 쪽이 층을 헷갈리지 않는다 */ orgRules?: readonly string[];
  /** 전역 문서가 놓인 neuron 공간: 그 공간 읽기도 전역 문서 읽기를 채운다(옛 키가 공간째 읽는다) */ space?: string };
/** 이 저장소 키가 가져야 할 것: 제품 공간, 작업 캘린더(선언했으면), neuron 몫의 자리. owner면 neuron 자신(제안함이 제 것이라 쓰기도 맞다) */
export type KeyExpect = { space: string; work?: string; places: NeuronPlaces; owner?: boolean };

/**
 * 저장소 키가 제품 공간 밖에서 바라는 것(순수, 한 곳, 원천 종류를 모른다): 작업 캘린더 쓰기(할 일 줄을 쓰는 프로젝트만, 모든 자리 쓰기로도 채워진다),
 * 제안함 넣기(집의 부분이면 문서 하나에), 제보함 넣기(쓰기로 넣어도 넘치지 않는다), 프로젝트 목록 읽기. 제보함·목록은 자리 전체가 아니라 문서 하나다.
 * 키를 만들 때(init mintRepoKey, 키 요청 몸)와 check가 키를 견줄 때(keyWants)가 같이 쓴다. "작업 캘린더"는 선언 칸(worklog.calendar)의 이름이라 그대로 둔다
 * @intent rule:neuron.one-click@1 principle:code.same-check@1
 */
export function repoKeyWants(work: string | undefined, places: NeuronPlaces): KeyWant[] {
  return [
    ...(work ? [{ ref: work, name: "작업 캘린더", can: ["write"], wide: true } as const] : []),
    // 제안함은 넣기만: 읽고 닫는 것은 전역 문서의 주인만 한다(use-cases/propose proposalsReadGate). 부분 제안함에 읽기를 같이 바라면 문서 하나의 권한으로는 쓰기가 되어(기본 원천)
    // 이식한 저장소 키가 남의 제안을 고치거나 끝낼 수 있다(조정 전화 대화 46bb7a577d098631af8f 차례 31). 캘린더 갈래도 넣기만이다: 읽기를 바라면 그 캘린더에 붙은 neuron 문서를
    // 모든 프로젝트 키가 읽었다(2026-11-22 조정이 좁히기로 정함, 전화 대화 962b7670eada60672068 차례 12. 원천이 읽기 없는 넣기를 받는 것은 대화 0009e029d4797d98a79a 차례 2)
    // 넣기 자리가 정본(neuron)에만 있으면(조직 값 home.addsInStore) 원천 키에 바라지 않는다: 0.626.0이 제안함을 정본 부분으로 옮긴 뒤 원천에 없는 그 자리 넣기를 바라
    // 아무도 키를 다시 받지 못했다(제보함의 원천 사본도 허락 계정이 줄 수 없다, 전화 대화 d2e919ba70f25d0fa841 차례 4)
    ...(places.addsOffKey ? [] : [
      places.proposalsPart ? ({ ref: places.proposals, name: "제안함", can: ["add"], doc: true } as const) : ({ ref: places.proposals, name: "제안함", can: ["add"] } as const),
      { ref: places.inbox, name: "제보함", can: ["add"], may: ["write"], doc: true } as const,
    ]),
    { ref: places.projects, name: "프로젝트 목록", can: ["read"], doc: true },
    // 전역 문서는 문서 하나씩 읽는다: neuron 공간 읽기를 닫으면(0.424.0) 공간에 놓인 이 문서들도 닫혀, 좁힌 키의 prepare가 메타·전역 원칙을 404로 못 읽고 옛 사본에 기댔다
    // (2026-11-22 받는 프로젝트가 키를 다시 받고 잰 것, 전화 대화 ac7cf63f7ce93a3a9aab 차례 16)
    ...(places.globals ?? []).map((ref) => ({ ref, name: "전역 문서", can: ["read"], doc: true, ...(places.space ? { within: places.space } : {}) }) as const),
    // 조직 규칙도 읽기만: 주인의 쓰기는 이 바람이 아니라 주인 키의 제품 공간 쓰기로 받는다(조직 값 home.rules owner)
    ...(places.orgRules ?? []).map((ref) => ({ ref, name: "조직 규칙", can: ["read"], doc: true, ...(places.space ? { within: places.space } : {}) }) as const),
  ];
}
/** 프로젝트 키가 새 집(제품 공간)에서 할 것: 항목·문서 쓰기 */
const HOME_CAN: readonly Can[] = ["write"];

/**
 * 설정 키의 권한(순수, 한 곳): init이 이 키로 하는 일에서 나온다. 만들 프로젝트 키(child)를 품고, 프로젝트 목록에 행을 더한다(also).
 * 목록은 읽기·쓰기로 둔다: 넣기는 읽기를 품지 않아 새 키의 목록 읽기를 덮지 못한다. 원천 어댑터의 키 몸(KeyBodies.setup)이 이것을 원천 모양으로 옮긴다
 * @intent rule:neuron.one-click@1 principle:meta.one-source@3
 * 2026-11-12: 설정 키를 사람 눈 없이 받으려고(원천 키 요청, 한 소비 저장소 #1667) 권한을 neuron이 데이터로 내 달라고 했다
 */
export function setupKeyOrder(work: string | undefined, places: NeuronPlaces): { child: KeyGrants; also: KeyWant[] } {
  return { child: { home: HOME_CAN, wants: repoKeyWants(work, places) }, also: [{ ref: places.projects, name: "프로젝트 목록", can: ["read", "write"], doc: true }] };
}

/** 프로젝트 키 주문(순수): 이름·새 집 이름·날수와 프로젝트 키 권한(repoKeyWants, 새 집 쓰기) */
export function repoKeyOrder(name: string, homeName: string, days: number, work: string | undefined, places: NeuronPlaces): KeyOrder {
  return { name, homeName, days, home: HOME_CAN, wants: repoKeyWants(work, places) };
}

/**
 * 이미 선 프로젝트의 키 권한(순수): 프로젝트 키와 같은 권한인데, 새 집 대신 선 공간 하나에 쓰고, 남의 규칙 읽기(shared-rules readerKeyDocs)를 더한다.
 * 키 요청으로 받을 몸이다(KeyBodies.standing): 허락으로 만든 키는 만든 키가 없어 설정 키 밖(남의 공간 문서)도 받고, 허락하는 계정이 보는 문서만 받는다(2026-11-13, 대화 c2895884).
 * 설정 키로 만든 키는 설정 키가 못 보는 문서를 받지 못해서(만들 때 404·key_scope, 제안을 허락해도 되돌림), "읽는 프로젝트" 칸을 바꾸면 이 몸으로 다시 받는다
 * @intent rule:neuron.key-no-fallback@1 principle:meta.one-source@3
 */
export function standingKeyOrder(space: string, work: string | undefined, places: NeuronPlaces, reads: readonly { id: string }[]): { home: string; homeCan: readonly Can[]; wants: KeyWant[] } {
  return { home: space, homeCan: HOME_CAN, wants: [...repoKeyWants(work, places), ...reads.map((r) => ({ ref: r.id, name: "읽는 프로젝트", can: ["read"] as const, doc: true as const }))] };
}

/**
 * 이어받을 작업 캘린더(순수, 키를 갈 때): 선언이 말하면 그것, 말하지 않으면(선언 없는 자리) 지금 키가 온전히 쓰는 자리 하나
 * (모든 자리·제품 공간·DNA 캘린더·문서 하나에 걸린 권한·일부만 쓰는 권한은 빼고).
 * 갈기는 지금 키 그대로에 읽기를 더하는 것이라 작업 캘린더를 조용히 잃지 않는다. 둘 이상이면 짐작하지 않고 실패한다(init이 작업 캘린더를 고르는 판단과 같다)
 * @intent principle:data.fail-loudly@1
 */
export function inheritedWork(declared: string | undefined, tasks: boolean, now: KeyView | undefined, places: NeuronPlaces): { ok: true; work: string | undefined } | { ok: false; error: string } {
  if (!tasks) return { ok: true, work: undefined };
  if (declared) return { ok: true, work: declared };
  if (!now) return { ok: false, error: "선언에 작업 캘린더가 없고 지금 키의 권한도 읽지 못했어요: 새 키가 작업 기록을 쓸 캘린더를 몰라요" };
  const skip = new Set(["*", places.proposals, ...(now.home ? [now.home.id] : [])]);
  const w = now.grants.filter((g) => !skip.has(g.ref) && !g.doc && meets(g, "write"));
  if (w.length !== 1) return { ok: false, error: `선언에 작업 캘린더가 없고 지금 키가 쓰는 캘린더가 ${w.length}개예요(${w.map((g) => g.name ?? g.ref).join(", ") || "없음"}): 이어받을 하나를 몰라요` };
  return { ok: true, work: w[0]!.ref };
}

/** 키가 가리키는 제품 공간의 id: 원천 어댑터가 키 모습에 둔 home(세션 설정이 키로 프로젝트를 고를 때와 같은 판단: 원천이 키로 만든 공간, 없으면 쓰는 공간이 하나일 때 그것) */
export function keySpaceOf(k: KeyView): string | undefined {
  return k.home?.id;
}

/**
 * 저장소 키가 가져야 할 권한(순수, neuron 부분에서): 제품 공간 쓰기, 작업 캘린더 쓰기(모든 자리 쓰기로도), owner가 아니면 제안함 넣기, 제보함 넣기, 프로젝트 목록 읽기.
 * owner(neuron 자신)는 제안함이 제 것이라 쓰기도 넘치지 않는다. 제보함은 쓰기로 넣어도 넘치지 않는다(넣기를 품는다)
 * @intent rule:neuron.one-click@1 rule:neuron.abstract-first@1
 */
export function keyWants(e: KeyExpect): KeyWant[] {
  const space = spaceWant(e.space);
  const all = repoKeyWants(e.work, e.places);
  // owner(neuron 자신)는 제안함이 제 것이라 쓰기도 넘치지 않고, 제보함·목록을 따로 바라지 않는다
  return e.owner ? [space, ...all.filter((w) => w.ref === e.work), { ref: e.places.proposals, name: "제안함", can: [], may: ["write"], ...(e.places.proposalsPart ? { doc: true as const } : {}) }] : [space, ...all];
}

/** 제품 공간 바람(한 곳): 그 공간 자리의 쓰기. wide가 아니라 모든 자리("*") 권한으로는 채워지지 않는다(키 모양 검사와 prepare 실패 글이 같이 쓴다) */
const spaceWant = (space: string): KeyWant => ({ ref: space, name: "제품 공간", can: HOME_CAN });
/** 권한 하나가 바람 하나의 자리에 걸리나(한 곳): 같은 자리, wide면 모든 자리("*")도, within이면 그 자리 전체도 */
const covers = (w: KeyWant, g: Grant) => g.ref === w.ref || (!!w.wide && g.ref === "*") || (!!w.within && !g.doc && g.ref === w.within);
const CAN_SAY: Record<Can, string> = { read: "읽기", write: "쓰기", add: "넣기", tail: "덧붙이기" };
/** 권한 하나가 바람의 동작 하나를 채우나: 일부만 쓰는 권한은 일부(part)를 바란 쓰기만 채운다 */
const meets = (g: Grant, c: Can, w?: KeyWant) => g.can.includes(c) && !(c === "write" && g.part && !w?.part);

/**
 * 바라는 권한과 키 모습을 견준 어긋남(순수, 원천 종류를 모른다): 바라는 것마다 그 자리(wide면 "*"도)의 권한에 빠진 것, 그리고 바라지 않은 자리의 쓰기(일부만 쓰는 것도).
 * 읽기·넣기는 넘쳐도 알리지 않는다(쓰기만 남의 것을 바꾼다). 문서 하나 단위의 쓰기는 넘친다고 보지 않는다(캘린더·공간·모든 캘린더의 쓰기만: 설정 키의 목록 쓰기 같은 문서 몫은 모양이 따로 본다)
 */
/** 읽기 넘침: shut은 닫힌 자리(neuron 공간) 읽기라 지금 다시 받을 것, wanted는 넣기만 바란 자리 읽기라 다음에 받을 때 좁아질 것 */
export type Overread = { shut: string[]; wanted: string[] };
export function keyShapeGaps(wants: readonly KeyWant[], k: KeyView, shut: readonly { ref: string; name: string }[] = []): { missing: string[]; missingAt?: string[]; extra: string[]; overread?: Overread } {
  const label = (w: KeyWant) => `${w.name}(${k.grants.find((g) => g.ref === w.ref)?.name ?? w.ref})`;
  const lacks = (w: KeyWant) => w.can.filter((c) => !k.grants.some((g) => covers(w, g) && meets(g, c, w)));
  const missing = wants.flatMap((w) => lacks(w).map((c) => `${label(w)} ${CAN_SAY[c]}`));
  // 빠진 바람의 이름(겹침 없이, 제안함·제보함 같은 neuron 몫 자리의 뜻): 검사 문이 새 판이 바꾼 바람(gate STRICTER의 key:<이름>:)을 유예하는 데 쓴다.
  // id가 아니라 이름인 것은 자리 id가 조직 값이라 틀(검사 문)에 적을 수 없어서다
  const missingAt = [...new Set(wants.filter((w) => lacks(w).length).map((w) => w.name))];
  const writable = new Set(wants.filter((w) => w.can.includes("write") || w.may?.includes("write")).map((w) => w.ref));
  const extra = k.grants.filter((g) => !g.doc && g.can.includes("write") && !writable.has(g.ref)).map((g) => `${g.name ?? g.ref} 쓰기`);
  const overread = overreadOf(wants, k, shut);
  return { missing, ...(missingAt.length ? { missingAt } : {}), extra, ...(overread.shut.length || overread.wanted.length ? { overread } : {}) };
}

/**
 * 읽기 넘침(순수, keyShapeGaps의 한 몫): 바라는 자리에 읽기 없이(넣기만) 바랐는데 키가 그 자리를 읽거나, 닫힌 자리(shut, 이식한 저장소 키에는 neuron 공간)를 읽는 것.
 * 그 밖의 읽기 넘침은 여전히 알리지 않는다(남의 자리를 읽는 것이 다 틀린 것은 아니다). 쓰기를 바라면 읽기를 품는다.
 * 2026-11-22: 옛 키가 neuron 공간 문서(선반·neuron 작업 문서)를 읽었는데 check가 넘침을 알리지 않아 어느 키를 다시 받아야 하나를 볼 길이 없었다(전화 대화 962b7670eada60672068 차례 12)
 * @intent principle:meta.check-over-memory@2 principle:code.same-check@1
 */
function overreadOf(wants: readonly KeyWant[], k: KeyView, shut: readonly { ref: string; name: string }[]): Overread {
  const reads = (w: KeyWant) => [...w.can, ...(w.may ?? [])].some((c) => c === "read" || c === "write");
  const addOnly = wants.filter((w) => !w.wide && !reads(w));
  const read = k.grants.filter((g) => g.can.includes("read"));
  const say = (name: string, g: Grant) => `${name}(${g.name ?? g.ref}) 읽기`;
  return {
    shut: read.flatMap((g) => { const s = g.doc ? undefined : shut.find((x) => x.ref === g.ref); return s ? [say(s.name, g)] : []; }),
    wanted: read.flatMap((g) => { const w = addOnly.find((x) => x.ref === g.ref && !!x.doc === !!g.doc); return w ? [say(w.name, g)] : []; }),
  };
}

/**
 * 키를 다시 받는 길(순수, 한 곳): `project-key`는 키 요청 몸만 내고 키·카드를 만들지 않는다. 몸을 원천 키 요청에 올려 사람 허락 카드를 띄우는 것은 키를 받는 곳(자리)이다.
 * "project-key로 몸을 내 키를 다시 받아요(사람 허락 카드)"로만 적어, 받는 저장소가 project-key를 돌리고 카드가 왜 안 뜨나를 다시 물었다(2026-11-22 한 소비 저장소, 전화 대화 43fd67a7e60141d11028 차례 1)
 */
export const REKEY_WAY = `\`${NEURON_CLI} project-key\`가 키 요청 몸(JSON)을 내고, 키를 받는 곳(자리)이 그 몸을 원천 키 요청에 올려 키를 다시 받아요(사람 허락 카드 하나). project-key 자신은 키도 카드도 만들지 않아요`;
/**
 * 선반을 새로 받은 자리의 키 안내(순수, 한 곳): 먼저 세워 보고, 못 읽을 때만 키를 다시 받는다. 원천이 행마다 막지 않으면(neuron의 조직 키) 받던 키로 그대로 읽힌다.
 * "처음 받으면 키를 다시 받아야 읽혀요"로 적어 두어, 이미 읽히는 자리에 사람 허락 카드를 보낼 뻔했다(2026-12-31 전화 대화 4749f4dc4a779d54ebbe 차례 2)
 * @intent principle:meta.fact-checked@1 principle:code.one-implementation@1
 */
export const SHELF_KEY_WAY = `키는 대개 그대로 둬요: 그 자리의 prepare가 "선반을 읽지 못했어요"라고 할 때만 다시 받아요(${REKEY_WAY})`;

/**
 * 읽기 넘침 글(순수, check와 `project-key check`가 같은 글): 닫힌 자리 읽기는 이 자리가 지금 다시 받을 것, 넣기만 바란 자리 읽기는 다음에 받을 때 좁아질 것.
 * 조정이 다시 받기를 닫힌 자리 읽기가 뜬 자리만 지금 하기로 정했다(허락 카드를 한꺼번에 보내지 않게, 전화 대화 962b7670eada60672068 차례 14)
 */
export function overreadSay(o: Overread | undefined): string[] {
  if (!o) return [];
  return [
    ...(o.shut.length ? [`넘치는 읽기: ${o.shut.join(", ")}. 이 자리는 지금 다시 받아요: ${REKEY_WAY}.`] : []),
    ...(o.wanted.length ? [`넘치는 읽기: ${o.wanted.join(", ")}. 옛 모양으로 받은 키라 다음에 키를 받을 때 좁아져요(이것만으로 지금 다시 받지 않아요).`] : []),
  ];
}

/**
 * 키 모양 보기의 답(순수, `project-key check`): check의 키 모양 검사(intent keyNeeds)와 같은 판단(keyShapeGaps)을 사람·에이전트가 읽는 줄로.
 * 선언 없는 자리(projectId로 선 자리)는 check가 돌지 않아 키가 모양에 모자란 곳을 볼 길이 없었다(2026-11-16 한 소비 저장소, 전화 대화 64336b31ba21a6f5ed2b 차례 2).
 * 늘 뜨는 안내 한 줄: 부모·공간 없는 문서(개인 문서)는 프로젝트 키가 쓰지 않는다(제품 공간에 만든다). 잰 값이 아니라고 밝힌다:
 * "모양에 없는 것: … 쓰기"로 적어 키에서 잰 모자람처럼 읽혔다(2026-11-21 한 소비 자리, 대화 ac7cf63f7ce93a3a9aab 차례 16)
 * declared: 견준 선언한 권한의 수(목록 칸 "받는 문서"의 자리 줄). 있으면 모양 밖이지만 선언대로라는 것을 한 줄로 밝힌다
 * @intent principle:code.same-check@1 rule:neuron.one-click@1
 */
export function keyCheckSay(who: string, space: string, gaps: { missing: readonly string[]; extra: readonly string[]; overread?: Overread }, declared = 0): { ok: boolean; lines: string[] } {
  const lines = [
    gaps.missing.length || gaps.extra.length || gaps.overread ? `${who}가 프로젝트 키 모양과 달라요(제품 공간 ${space}).` : `${who}가 프로젝트 키 모양과 맞아요(제품 공간 ${space}).`,
    ...(gaps.missing.length ? [`빠진 것: ${gaps.missing.join(", ")}. 빠진 것은 다시 받아요: ${REKEY_WAY}.`] : []),
    ...(gaps.extra.length ? [`넘치는 것(알리기만): ${gaps.extra.join(", ")}`] : []),
    ...overreadSay(gaps.overread),
    ...(declared ? [`선언한 권한 ${declared}개(목록 칸 "받는 문서"의 자리 줄, 까닭·허락과 함께)는 모양 밖이어도 넘침으로 세지 않았어요: \`${NEURON_CLI} project-docs <프로젝트>\`로 봐요.`] : []),
    `안내(키에서 잰 것이 아니라 늘 떠요): 프로젝트 키로는 부모·공간 없는 문서(개인 문서)를 만들지 않아요. 내 문서는 제품 공간(${space})에 만들어요(create_doc에 spaceId나 그 공간 문서의 parentId).`,
  ];
  return { ok: !gaps.missing.length, lines };
}

/**
 * 키가 막아 못 읽은 문서가 있을 때 그 키가 받은 것(순수, prepare의 실패 글): 키를 쥔 자리는 세션이 안 떠 자기 키를 읽을 길이 없어서,
 * 실패 글만으로 원인(키가 제품 공간을 못 받았나, 받았는데 그 문서만 막혔나)을 가르게 한다.
 * lead는 판정 한 줄(짧게, 실패 글 맨 앞에), tail은 받은 것 목록(길 수 있어 끝에): 실패 글을 앞머리만 싣는 곳(자리 알림)에서도 판정이 남게.
 * 2026-11-22: 키를 다시 받은 한 자리가 문서 하나를 404로 받아 세션이 안 떴는데, 키의 권한을 읽을 세션이 없어 원인을 몇 시간 가르지 못했다(전화 대화 2cd9735d5ba3656f458f 차례 4).
 * 처음 판(0.437.3)은 목록을 앞에 두어 자리 알림이 240자에서 잘라 판정이 안 보였다(같은 대화 차례 6)
 * @intent principle:data.fail-loudly@1 principle:meta.check-over-memory@2 principle:code.same-check@1
 */
export function keyScopeSay(keyEnv: string, k: KeyView | undefined, space: string | undefined): { lead: string; tail: string } {
  if (!k) return { lead: `원천 키 ${keyEnv} 자신의 권한은 읽지 못했어요.`, tail: "" };
  const home = k.home ? `집 공간 ${k.home.name ? `${k.home.name} ` : ""}${k.home.id}` : "집 공간 없음";
  const places = k.grants.filter((g) => !g.doc && g.can.length);
  const list = places.map((g) => `${g.name ?? g.ref}(${g.ref === "*" ? "모든 자리" : g.ref}) ${g.can.map((c) => CAN_SAY[c]).join("·")}`);
  const docs = k.grants.filter((g) => g.doc).length;
  const tail = `원천 키 ${keyEnv}${k.name ? `(${k.name})` : ""}가 받은 것: ${list.length ? list.join(", ") : "자리 권한 없음"}${docs ? `, 문서 하나씩 ${docs}개` : ""}.`;
  if (!space) return { lead: `키 ${keyEnv}: ${home}.`, tail };
  // 받았나는 키 모양 검사와 같은 판단(covers, 제품 공간 바람): 모든 자리("*") 권한은 제품 공간을 채우지 않는다. 처음 판(0.437.3~4)은 "*"도 받은 것으로 세어,
  // 모든 자리 권한만 있는 키(원천의 "모든 캘린더")에 "받았는데 못 읽었어요"가 먼저 나왔다(2026-11-22 review, 전화 대화 9cf897f77ed504f6b692 차례 1)
  const want = spaceWant(space);
  const held = places.filter((g) => covers(want, g));
  if (!held.length) return { lead: `키 ${keyEnv}가 제품 공간 ${space}을 못 받았어요(${home}): 키를 다시 받아요.`, tail: `${tail} 다시 받는 길: ${REKEY_WAY}.` };
  // 자리는 받았어도 권한이 모자랄 수 있다(문서 권한 없이 항목만 쓰는 일부 권한 등): 키 모양 검사와 같은 판단(meets)으로 가른다.
  // 0.437.5까지는 자리만 보아 "받았는데 못 읽었어요"로 원천 주인에게 넘겼다(2026-11-22 marketing, 전화 대화 2cd9735d5ba3656f458f 차례 10)
  const short = want.can.filter((c) => !held.some((g) => meets(g, c, want)));
  const got = held.map((g) => `${g.can.length ? g.can.map((c) => CAN_SAY[c]).join("·") : "권한 없음"}${g.part ? "(일부만)" : ""}`).join(", ");
  if (short.length) return { lead: `키 ${keyEnv}가 제품 공간 ${space}을 ${got}로만 받았어요(${short.map((c) => CAN_SAY[c]).join("·")} 모자람, ${home}): 키를 다시 받아요.`, tail: `${tail} 다시 받는 길: ${REKEY_WAY}.` };
  return { lead: `키 ${keyEnv}가 제품 공간 ${space}을 받았는데 못 읽었어요(${home}): 그 문서가 제품 공간 밖이거나 원천이 막아요. 원천 주인에게 그 문서와 이 키를 물어요.`, tail };
}
