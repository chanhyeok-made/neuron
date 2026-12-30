/**
 * 주인 찾기의 문(순수): 받은 말(argv)과 기계 사본 글 → 답. `neuron owner`와 따로 선 명령 `neuron-owner`가 이 한 함수로 답한다(같은 일을 하는 구현은 하나).
 * 사본을 읽고 쓰는 일(파일·표준 출력)은 부르는 쪽이 한다: 이 문은 계약(contract.ts)과 판정(domain)만 안다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1 concept:product@2
 */
import { parseProductsJson } from "./contract";
import { type AskHint, findProducts, ownersJsonOf, productProblems, productsOfJson, renderOwners } from "./domain/products";

/** 답: 종료 코드, 표준 출력에 쓸 글(없으면 빈 글), 표준 오류에 쓸 줄들 */
export type OwnerAnswer = { code: number; out: string; err: string[] };

/**
 * `<말> [--json]` → 답. 사람이 읽는 길은 비슷한 말로도 찾고, --json은 번호·이름이 통째로 같은 것만 답한다(모양은 계약의 OwnersJson).
 * 사본이 없거나 깨졌으면 짐작하지 않고 1로 끝낸다. 표의 문제(주인 둘 등)는 답과 함께 오류 줄로 알린다
 */
export function ownerAnswer(argv: readonly string[], table: string | null, hint: AskHint): OwnerAnswer {
  const json = argv.includes("--json");
  const query = argv.filter((a) => !a.startsWith("--")).join(" ");
  if (!query.trim()) return { code: 1, out: "", err: [`쓰는 법: ${hint.cli.replace(/<말>$/, "<제품 이름이나 주인 번호>")} [--json]`] };
  const parsed = parseProductsJson(table);
  if (!parsed.ok) return { code: 1, out: "", err: [`${parsed.error}. ${hint.none}`] };
  const products = productsOfJson(parsed.json);
  const err = productProblems(products).map((p) => `제품 표 문제: ${p}`);
  if (json) {
    const r = ownersJsonOf(findProducts(products, query, { exact: true }), query, products, hint);
    return r.ok ? { code: 0, out: JSON.stringify(r.json), err } : { code: 1, out: "", err: [...err, r.error] };
  }
  const found = findProducts(products, query);
  return { code: found.length ? 0 : 1, out: renderOwners(found, query, products, hint), err };
}
