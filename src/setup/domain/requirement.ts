/**
 * 기능이 장소에 바라는 것(순수 계약): 켠 기능(모듈·CI)마다 어느 장소(클라우드 환경·기기·CI)에 무엇(비밀 사본·열 호스트·설정값)이 있어야 하나를 데이터로 낸다.
 * 장소 어댑터(클라우드 환경 글, CI 저장소 비밀)는 이 목록을 제 칸으로 옮기기만 한다: 세울 때(`dna env`·init·secrets)와 볼 때(check)가 같은 목록에서 나온다.
 * 사람 할 일(Need)과 다르다: Need는 지금 빈 곳이고, 이것은 늘 있어야 하는 것이다. 키 권한 조각은 key-shape가 정본이라 여기 두지 않는다.
 * 설계: 도식 "dna 프로젝트와 바인딩" 순서 6(2026-11-07)
 * @intent rule:neuron.one-click@1 rule:neuron.source-copy@1 principle:code.same-check@1 rule:neuron.abstract-first@1
 */

/** 채우는 장소: 클라우드 환경(Claude·Codex), 사람 기기, CI(저장소 비밀) */
export const REQUIREMENT_PLACES = ["cloud", "device", "ci"] as const;
export type RequirementPlace = (typeof REQUIREMENT_PLACES)[number];

export type Header = { name: string; value: string };
/**
 * secret: 금고(vault)에 원본이 있는 비밀의 사본. env는 그 사본을 읽는 환경 변수, host·header는 프록시가 그 호스트에 붙이는 인증 머리 하나(클라우드 환경은 호스트마다 머리 하나만 받는다, 2026-11-10 인프라 주인)
 * host: 열어야 할 도메인(비밀 없이)
 * value: 비밀 아닌 설정값(환경 변수). optional이면 없어도 돈다
 * tool: 에이전트 세션에 꽂혀 있어야 할 도구의 역할(영문 소문자, 꽂힌 MCP 서버 이름과 같다). 어디에 어떤 신원으로 꽂을지는 세션 생성기가 정한다(2026-11-10 제보 10e998dc): 여기엔 주소도 계정도 없다. 세션 밖에서는 꽂혔는지 볼 수 없어, 세션을 열 때 그 기능의 안내가 없으면 없다고 말하게 한다.
 *   headers는 그 도구를 꽂을 때 요청에 붙일 머리글(이름 → 값, 비밀 아님): 이 프로젝트의 사실(정본은 neuron 선언·원천)을 도구에 알리는 신호다. 세션 생성기는 옮기기만 하고 저장하지 않는다.
 *   세션 생성기가 스스로 붙이는 머리글(인증·신원 등)과 이름이 겹치면 세션 생성기 것이 이기고 그 선언 머리글은 거절한다: 선언은 저장소마다 달라 신원을 덮으면 안 된다(조정 2026-11-12). 막는 것은 옮기는 쪽 몫이다
 */
export type Requirement =
  | { feature: string; kind: "secret"; env: string; vault?: string; host?: string; header?: Header; /** 기기에서 셸 환경 대신 두는 길(예: 키 파일) */ device?: string; places: readonly RequirementPlace[] }
  | { feature: string; kind: "host"; host: string; places: readonly RequirementPlace[] }
  | { feature: string; kind: "value"; env: string; say: string; optional?: boolean; places: readonly RequirementPlace[] }
  | { feature: string; kind: "tool"; role: string; say: string; /** 이 역할이 쓸 금고 이름들(금고 역할) */ vaults?: readonly string[]; headers?: Readonly<Record<string, string>>; places: readonly RequirementPlace[] };

/** 같은 것(종류와 이름이 같은 것)을 하나로: 장소는 합치고, 앞에 낸 기능 이름을 쓴다(여러 기능이 같은 키를 쓴다) */
export function mergeRequirements(rs: readonly Requirement[]): Requirement[] {
  const keyOf = (r: Requirement) => `${r.kind}:${r.kind === "host" ? r.host : r.kind === "tool" ? r.role : r.env}`;
  const out = new Map<string, Requirement>();
  for (const r of rs) {
    const k = keyOf(r), had = out.get(k);
    out.set(k, had ? { ...had, ...toolHeaders(had, r), places: REQUIREMENT_PLACES.filter((p) => had.places.includes(p) || r.places.includes(p)) } : r);
  }
  return [...out.values()];
}

/** 같은 도구 역할의 머리글을 합친다: 같은 이름에 다른 값이면 짐작해 고르지 않고 멈춘다(principle:data.fail-loudly) */
function toolHeaders(a: Requirement, b: Requirement): { headers?: Readonly<Record<string, string>> } {
  if (a.kind !== "tool" || b.kind !== "tool" || (!a.headers && !b.headers)) return {};
  for (const [k, v] of Object.entries(b.headers ?? {})) if (a.headers?.[k] !== undefined && a.headers[k] !== v) throw new Error(`도구 ${a.role}의 머리글 ${k}를 두 기능이 다르게 바라요(${a.headers[k]}, ${v})`);
  return { headers: { ...a.headers, ...b.headers } };
}

/** 그 장소의 것만 */
export const requirementsAt = (rs: readonly Requirement[], place: RequirementPlace) => rs.filter((r) => r.places.includes(place));

const PLACE_NAMES: Record<RequirementPlace, string> = { cloud: "클라우드 환경", device: "기기", ci: "CI" };
const what = (r: Requirement) =>
  r.kind === "secret" ? `비밀 ${r.env}${r.vault ? ` = {{vault:${r.vault}}}` : ""}${r.host ? ` → ${r.host}` : ""}` : r.kind === "host" ? `호스트 ${r.host}` : r.kind === "tool" ? `도구 역할 ${r.role}: ${r.say}` : `설정값 ${r.env}${r.optional ? "(선택)" : ""}: ${r.say}`;

/** 사람과 에이전트가 읽는 글: 기능마다 어느 장소에 무엇이 */
export function requirementsText(rs: readonly Requirement[]): string {
  const features = [...new Set(rs.map((r) => r.feature))];
  return ["기능마다 필요한 것(어느 장소에 · 무엇이)", ...features.flatMap((f) => [`  ${f}`, ...rs.filter((r) => r.feature === f).map((r) => `    ${r.places.map((p) => PLACE_NAMES[p]).join("·")}: ${what(r)}`)])].join("\n");
}

/**
 * 의존 도구 대조(순수): 켜진 기능이 의존하는 도구 역할(required)이 에이전트가 꽂은 목록(plugged)에 있나.
 * 목록을 모르면(undefined) 판정하지 않는다: 짐작해서 통과시키지도 막지도 않는다(principle:data.fail-loudly). 도구 고르기·꽂기는 에이전트 선언 몫이고 여기서 하지 않는다
 * @intent rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
export function toolsMissing(required: readonly string[], plugged: readonly string[] | undefined): { known: false } | { known: true; missing: string[] } {
  if (plugged === undefined) return { known: false };
  return { known: true, missing: required.filter((r) => !plugged.includes(r)) };
}
