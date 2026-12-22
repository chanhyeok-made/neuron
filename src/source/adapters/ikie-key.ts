import type { Can, Grant, KeyProbe, KeyView, Result, SourceSpace, WireAnswer } from "../frame";
/**
 * ikie 키 자신의 답(GET /api/v1/agent/key)을 원천 계약의 키 모습(KeyView)으로(순수, ikie 답 모양은 이 파일만 안다).
 * 키의 공간·이름을 아는 함수는 스스로 완결되어 훅 스크립트에도 글로 옮겨 싣는다(IKIE_KEY_PROBE, 깔린 원천 표 src/our/sources.ts의 이 종류 줄이 단다)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */

/**
 * 원천 키가 가리키는 제품 공간(순수, 키 → 공간은 이 하나만 쓴다): 원천이 그 키로 만든 공간(made)이 먼저, 없으면 문서를 쓸 수 있는 공간이 하나일 때 그것.
 * 둘 이상이면 고르지 않는다(짐작하지 않는다). 원천 답(GET /api/v1/agent/key의 access)의 madeSpace·spaces를 그대로 넘긴다
 */
export function ikieKeyHome(made: unknown, spaces: unknown): SourceSpace | undefined {
  const m = made as { id?: unknown; name?: unknown } | null | undefined;
  if (m && typeof m.id === "string" && m.id) return { id: m.id, ...(typeof m.name === "string" ? { name: m.name } : {}) };
  const list = Array.isArray(spaces) ? (spaces as { id?: unknown; name?: unknown; docs?: unknown }[]).filter((x) => x && typeof x.id === "string" && x.id && x.docs === "write") : [];
  const ids = [...new Set(list.map((x) => x.id as string))];
  if (ids.length !== 1) return undefined;
  const one = list.find((x) => x.id === ids[0])!;
  return { id: ids[0]!, ...(typeof one.name === "string" ? { name: one.name } : {}) };
}

/** 원천 답(GET /api/v1/agent/key를 원천 길로 보낸 답) → 키의 공간 또는 까닭(순수) */
export function ikieKeyHomeOfAnswer(answer: WireAnswer): { kind: "ok"; space: SourceSpace } | { kind: "bad"; reason: string } {
  if (answer.refused) return { kind: "bad", reason: "원천이 키를 받지 않았어요(" + answer.error + "): 키가 틀렸거나 끝났어요" };
  if (answer.unreached) return { kind: "bad", reason: answer.error ?? "원천이 답하지 않았어요" };
  if (answer.error) return { kind: "bad", reason: "원천 " + answer.error };
  const text = answer.text ?? "";
  let a: { madeSpace?: unknown; spaces?: unknown } | undefined;
  try {
    a = (JSON.parse(text) as { access?: { madeSpace?: unknown; spaces?: unknown } }).access;
  } catch {
    return { kind: "bad", reason: "원천 답이 JSON이 아니에요" };
  }
  const space = a ? ikieKeyHome(a.madeSpace, a.spaces) : undefined;
  return space ? { kind: "ok", space } : { kind: "bad", reason: "이 키는 공간 하나를 가리키지 않아요(만든 공간이 없고 쓰는 공간이 하나가 아니에요): 프로젝트 몫 키를 줘요" };
}

/** 원천 답(GET /api/v1/agent/key의 몸, JSON으로 읽은 것) → 키 이름(순수). 없으면 undefined */
export function ikieKeyName(json: unknown): string | undefined {
  const n = json && typeof json === "object" ? (json as { name?: unknown }).name : undefined;
  return typeof n === "string" && n ? n : undefined;
}

/** ikie 캘린더·공간 권한의 값(items·docs·propose)과 문서 하나의 권한(access): 이 밖의 값은 모르는 값이다 */
const IKIE_LEVELS = ["none", "read", "write"] as const;
const IKIE_DOC_ACCESS = ["none", "read", "append", "tail", "write"] as const;

/**
 * agent/key 답의 access → 키 모습(순수). access가 객체가 아니면 답이 없는 것으로 undefined, id 없는 자리는 뺀다.
 * 캘린더(picked)·공간(spaces)·모든 캘린더(all, 자리 "*", 이름 "모든 캘린더")의 권한 { items, docs, propose }:
 * 글(docs)을 읽거나 쓰면 read, 항목·글 가운데 하나라도 쓰면 write(둘 다가 아니면 part), 제안 쓰기면 add. 아무것도 없어도 권한은 남긴다(키가 그 자리를 안다).
 * 문서 하나(docs)의 access: write → 읽기·더하기·쓰기, append → 더하기, tail → 덧붙이기(끝에 글만, ikie #1804), read → 읽기, none → 권한 없음(자리를 남기지 않는다).
 * 값이 비면(없음·null) none으로 읽고, 모르는 값은 버리지 않고 실패한다(빼면 빠진 것·넘치는 것 판정이 조용히 바뀐다).
 * 공간은 ikieKeyHome(만든 공간, 쓰는 공간 하나)
 */
export function ikieKeyView(name: string | undefined, access: unknown): Result<{ key: KeyView }> | undefined {
  if (!access || typeof access !== "object") return undefined;
  const o = access as Record<string, unknown>;
  const odd: string[] = [];
  const level = (v: unknown, at: string): string => {
    if (v === undefined || v === null) return "none";
    if (typeof v === "string" && (IKIE_LEVELS as readonly string[]).includes(v)) return v;
    odd.push(`${at} = ${JSON.stringify(v)}`);
    return "none";
  };
  const placeOf = (v: unknown, at: string): { can: Can[]; part?: true } => {
    const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const items = level(p.items, at + ".items"), docs = level(p.docs, at + ".docs"), propose = level(p.propose, at + ".propose");
    const writes = items === "write" || docs === "write";
    const can: Can[] = [...(docs !== "none" ? ["read" as const] : []), ...(writes ? ["write" as const] : []), ...(propose === "write" ? ["add" as const] : [])];
    return { can, ...(writes && !(items === "write" && docs === "write") ? { part: true as const } : {}) };
  };
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]).map((x, i) => [x, i] as const).filter(([x]) => x && typeof x.id === "string" && x.id) : []);
  const place = (key: string) => ([x, i]: readonly [Record<string, unknown>, number]): Grant => ({ ref: x.id as string, ...(typeof x.name === "string" ? { name: x.name } : {}), ...placeOf(x, `${key}[${i}]`) });
  const docCan: Record<string, Can[]> = { write: ["read", "add", "write"], append: ["add"], tail: ["tail"], read: ["read"], none: [] };
  const doc = ([x, i]: readonly [Record<string, unknown>, number]): Grant[] => {
    const a = x.access;
    if (typeof a !== "string" || !(IKIE_DOC_ACCESS as readonly string[]).includes(a)) { odd.push(`docs[${i}].access = ${JSON.stringify(a)}`); return []; }
    if (a === "none") return [];
    return [{ ref: x.id as string, ...(typeof x.title === "string" ? { name: x.title } : {}), can: docCan[a]!, doc: true }];
  };
  const grants: Grant[] = [
    ...(o.all && typeof o.all === "object" ? [{ ref: "*", name: "모든 캘린더", ...placeOf(o.all, "all") }] : []),
    ...list(o.picked).map(place("picked")),
    ...list(o.spaces).map(place("spaces")),
    ...list(o.docs).flatMap(doc),
  ];
  if (odd.length) return { ok: false, error: `ikie 키 답에 neuron이 모르는 권한 값이 있어요(${odd.join(", ")}): 짐작하지 않아요. neuron의 ikie 키 어댑터(source/adapters/ikie-key)가 이 값을 읽도록 neuron에 알려요` };
  const home = ikieKeyHome(o.madeSpace, o.spaces);
  return { ok: true, key: { ...(name ? { name } : {}), ...(home ? { home } : {}), grants } };
}

/** 훅 스크립트에 옮겨 싣는 함수(세션 시작 훅이 키의 공간·이름을 묻는다): 깔린 원천 표(src/our/sources.ts)의 ikie 줄이 쓴다 */
export const IKIE_KEY_PROBE: KeyProbe = { call: { method: "GET", path: "/api/v1/agent/key" }, homeOfAnswer: ikieKeyHomeOfAnswer, nameOfAnswer: ikieKeyName, uses: [ikieKeyHome] };
