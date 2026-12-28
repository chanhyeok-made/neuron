/**
 * 시험용 가짜 저장 종류(틀 밖): 틀의 문(src/frame.ts)만 가져와 문서 저장 종류 하나를 원천 칸 한 줄로 짓는다.
 * 저장은 이 프로세스의 메모리(globalThis 아래 자리마다 문서 표)이고, 거래는 한 프로세스 안의 차례 줄이다.
 * "새 저장 종류는 틀 파일을 고치지 않는다"의 증거: 이 파일은 문 밖을 가져오지 않고(src/frame.test.ts가 import를 본다), 틀의 원천 계약 시험을 그대로 통과한다(조정 전화 대화 76bf7680a066959c2b71 차례 37 끝난 기준 3)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { type DocStore, type InstalledSource, type KeyProbe, type StoreDoc, storeSourceKind, type WireAnswer, type WireAt } from "../frame";

/** 저장 짓기: 스스로 완결된 이름 있는 함수(입구 스크립트에 옮겨 실린다) */
export function fakeMemoryStore(at: WireAt, _waitMs: number): DocStore {
  if (!at.where.startsWith("mem:")) throw { wire: { error: "가짜 저장은 mem: 자리만 받아요: " + at.where, unreached: true } };
  const g = globalThis as { __fakeStores?: Record<string, { docs: Record<string, StoreDoc>; line: Promise<unknown> }> };
  const place = ((g.__fakeStores ??= {})[at.where] ??= { docs: {}, line: Promise.resolve() });
  const copy = (d: StoreDoc): StoreDoc => JSON.parse(JSON.stringify(d)) as StoreDoc;
  const all = () => Object.values(place.docs).map(copy).sort((a, b) => (a.order + a.id < b.order + b.id ? -1 : 1));
  return {
    name: "가짜 저장",
    place: at.where,
    load: (id) => (place.docs[id] ? copy(place.docs[id]!) : null),
    kids: (id) => all().filter((d) => d.parent === id),
    all,
    save: (d) => { place.docs[d.id] = copy(d); },
    tx: (work) => {
      const run = place.line.then(work, work);
      place.line = run.catch(() => undefined);
      return run;
    },
  };
}
export function fakeKeyNeeded(): boolean {
  return false;
}
export async function fakeUnkeyedSay(_at: WireAt, _ref: string, _waitMs: number): Promise<{ missing: string; fix: string } | null> {
  return null;
}
export function fakeDocLink(origin: string, ref: string): string {
  return origin + "#" + ref;
}
export function fakeKeyHome(_answer: WireAnswer): { kind: "bad"; reason: string } {
  return { kind: "bad", reason: "가짜 저장엔 키가 없어요" };
}
export function fakeKeyName(_json: unknown): string | undefined {
  return undefined;
}
const FAKE_KEY_PROBE: KeyProbe = { call: { op: "none" }, homeOfAnswer: fakeKeyHome, nameOfAnswer: fakeKeyName, uses: [] };

export const FAKE_STORE_SOURCE: InstalledSource = storeSourceKind({
  kind: {
    label: "가짜 저장",
    resolve: (d) => ({ ok: true, source: { kind: "mem", origin: String(d.origin ?? "mem:default") } }),
    originEnvOf: () => null,
    trustProblems: () => [],
    box: (home) => ({ ref: home.proposals, keyRef: home.proposals, part: true }),
  },
  name: "가짜 저장",
  store: fakeMemoryStore,
  waitMs: 0,
  keyNeeded: fakeKeyNeeded,
  unkeyedSay: fakeUnkeyedSay,
  docLink: fakeDocLink,
  probe: FAKE_KEY_PROBE,
  guide: { renew: "가짜 저장엔 키가 없어요.", newKey: "가짜 저장엔 키가 없어요." },
});
