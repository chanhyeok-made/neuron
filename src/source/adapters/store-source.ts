/**
 * 원천 포트(Source)를 문서 저장 길 위에(파일·SQL·바깥 저장 종류): 읽기·쓰기 모두 그 종류의 보내기(storeSendOf가 저장 짓기로 지은 것) 하나로 한다(입구 스크립트가 싣는 것과 같은 함수).
 * 키 정보: 끝나지 않는다. 쓸 수 있나는 저장이 행마다 판정하면(neuron) 그 답을, 아니면 보이면 쓸 수 있다. 종류는 보내기와 닿는 곳(WireAt)만 준다
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import type { DocField, FieldDef, Result, Source, SourceDoc, WireAnswer, WireAt } from "../../contracts/source";
import { storeAddCall, storeAddDocCall, storeAddedOf, storeAddFieldsCall, storeAppendCall, storeReadCall, storeSetCall, storeSetTextCall, storeSpaceCall, type StoreCall, type StoreField, type StoreSend } from "./store-wire";

export type { StoreSend };
/** 문서 저장 원천 하나에 닿는 길: 보내기·닿는 곳·기다림(0이면 그 보내기의 기본)·사람이 읽는 이름 */
export type StoreAt = { readonly send: StoreSend; readonly at: WireAt; readonly waitMs: number; readonly name: string };
/** 문서 저장 원천의 키 정보(SourceKeyInfo 모양): 끝나지 않고, 쓸 수 있나는 저장의 답을 따른다. 키 이름은 없다 */
export type StoreKeyInfo = { daysLeft(): Promise<null>; writable(id: string): Promise<boolean>; space(id: string): Promise<string | undefined> };

/** 요청 하나를 보내고 답을 Result로(실패는 까닭 그대로) */
export async function storeAsk(s: StoreAt, call: StoreCall): Promise<Result<{ json: unknown }>> {
  const a = await s.send(s.at, call, s.waitMs);
  return a.error !== undefined ? { ok: false, error: a.error } : { ok: true, json: a.json };
}
export const storeDone = (r: Result<{ json: unknown }>): Result<object> => (r.ok ? { ok: true } : r);
export const storeMade = (s: StoreAt, r: Result<{ json: unknown }>): Result<{ id: string }> => {
  if (!r.ok) return r;
  const id = storeAddedOf(r.json);
  return id ? { ok: true, id } : { ok: false, error: s.name + "이 만든 자리를 돌려주지 않았어요" };
};
/** 원천 포트의 칸 → 저장의 칸: 관계가 자기 자신을 가리키면 그 데이터베이스(다른 부분을 가리키는 관계는 세우기 PartWrites가 대상을 찾아 준다) */
export const storeField = (f: FieldDef, self: string, target: string | null = null): StoreField => ({
  name: f.name,
  type: f.type,
  ...(f.required ? { required: true } : {}),
  ...(f.unique ? { unique: true } : {}),
  ...(f.noDecrease ? { noDecrease: true } : {}),
  ...(f.options ? { options: f.options } : {}),
  ...(f.type === "relation" && (f.to === "self" ? self : target) ? { target: f.to === "self" ? self : target! } : {}),
});

export function storeSource(s: StoreAt): Source & StoreKeyInfo {
  const ask = (call: StoreCall) => storeAsk(s, call);
  return {
    async read(ref, opts) {
      const r = await ask(storeReadCall(ref, opts?.rows !== false));
      if (!r.ok) return { ok: false, error: r.error, cause: "missing" };
      const d = r.json as SourceDoc & { fields?: DocField[] };
      return { ok: true, ...d };
    },
    async rows(ref) {
      const d = await this.read(ref);
      if (!d.ok) return d;
      return d.rows ? { ok: true, rows: d.rows.map((x) => ({ id: x.id, title: x.title, body: x.body, values: x.values, revision: x.revision })) } : { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
    },
    // 넣기만(appendOnly)도 같은 길이다: 이 원천엔 행마다의 권한이 없다
    async add(ref, row) { return storeMade(s, await ask(storeAddCall(ref, row))); },
    async set(row, values) { return storeDone(await ask(storeSetCall(row, values))); },
    async setText(row, t) { return storeDone(await ask(storeSetTextCall(row, t))); },
    async append(row, text) { return storeDone(await ask(storeAppendCall(row, text))); },
    async addFields(ref, fields) { return storeDone(await ask(storeAddFieldsCall(ref, fields.map((f) => storeField(f, ref))))); },
    async addDoc(parent, title, body) { return storeMade(s, await ask(storeAddDocCall(parent, title, body))); },
    async daysLeft() { return null; },
    // 쓸 수 있나: 행마다 권한이 있는 저장(neuron)은 쓰기와 같은 판정을 space 답의 writable로 준다. 답이 없는 저장(파일·SQL, writable을 모르는 옛 서버)은 보이면 쓸 수 있다
    async writable(id) {
      const r = await ask(storeSpaceCall(id));
      if (!r.ok) return false;
      const w = (r.json as { writable?: unknown }).writable;
      return typeof w === "boolean" ? w : true;
    },
    async space(id) {
      const r = await ask(storeSpaceCall(id));
      return r.ok ? String((r.json as { space?: unknown }).space ?? "") || undefined : undefined;
    },
  };
}

/**
 * 원천 포트를 다른 원천 길로 돌린다(쓰기 넘김, 대화 e2d87d4b7d9755ca36b7): 원천 포트의 읽기·쓰기는 길(to)로 가고, 키 정보와 원천 포트 밖의 것은 감싼 원천(from)에서 물려받는다.
 * 바뀌었나 묻기(stamps)는 걷는다: 감싼 원천의 표는 길의 글을 가리키지 않는다(사본 층이 옛 글을 같다고 내지 않게)
 * @intent rule:org.source-in-neuron@1
 */
export function sourceOver<S extends Source>(from: S, to: Source): S {
  const port: Source = { read: to.read.bind(to), rows: to.rows.bind(to), add: to.add.bind(to), set: to.set.bind(to), setText: to.setText.bind(to), append: to.append.bind(to), addFields: to.addFields.bind(to), addDoc: to.addDoc.bind(to) };
  return Object.assign(Object.create(from) as S, port, { stamps: undefined });
}
