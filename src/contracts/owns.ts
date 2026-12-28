/**
 * 맡는 길 판정(순수, 한 곳): 계약 선언(.dna/contracts.json)의 owns로 "이 파일은 어느 제품 것인가"를 정한다. neuron check·문지기·다른 저장소의 묶음 표가 같은 함수를 쓴다.
 * 모양: owns는 글롭 목록이고 "!" 앞머리는 빼기다. 파일이 빼기 아닌 글롭 하나에 맞고 빼기 글롭 어느 것에도 맞지 않으면 그 제품 것이다(차례 없음). 글롭 문법은 contracts/glob.
 * core 꾸러미(dna-core)의 "./contracts/owns"로 나간다(2026-11-14 대화 66d5a2fe: release/test-groups.mjs가 판정을 따로 짓지 않게)
 * @intent principle:code.one-implementation@1 principle:data.one-meaning@1
 */
import { globMatches } from "./glob";

/** 이 파일이 맡는 길(owns)에 드나 */
export function matchOwns(owns: readonly string[], path: string): boolean {
  return ownsMatcher(owns)(path);
}

/** 맡는 길 → 판정 함수(여러 파일에 쓸 때 글롭을 한 번만 짓는다) */
export function ownsMatcher(owns: readonly string[]): (path: string) => boolean {
  const take = owns.filter((g) => !g.startsWith("!")).map((g) => globMatches(g));
  const drop = owns.filter((g) => g.startsWith("!")).map((g) => globMatches(g.slice(1)));
  return (f) => take.some((m) => m(f)) && !drop.some((m) => m(f));
}

/**
 * 이 파일을 맡은 제품들(계약 선언의 항목 순서대로). 비면 어느 제품도 맡지 않은 길, 둘 이상이면 겹침이다(어떻게 다룰지는 쓰는 쪽이 정한다)
 * key: 항목에서 돌려줄 값(기본은 product, 행 id)
 */
export function ownersOf<T extends { owns?: readonly string[] }>(entries: readonly T[], path: string, key: (e: T) => string = (e) => (e as unknown as { product: string }).product): string[] {
  return entries.filter((e) => e.owns?.length && matchOwns(e.owns, path)).map(key);
}
