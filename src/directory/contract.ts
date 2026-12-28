/**
 * 주인 지도(조직 디렉터리)를 읽는 계약(순수, 모양만, 아무것도 가져오지 않는다). 읽는 쪽은 이 계약 하나로 읽는다: neuron의 지시 글 생성기·훅·의도 사본을 몰라도 되고,
 * neuron을 깔지 않은 곳은 파일(아래 PRODUCTS_JSON)을 이 모양대로 직접 읽거나 꾸러미 dna-directory(읽는 함수·명령 dna-owner)를 쓴다. 사람이 읽는 판: docs/directory.md.
 *
 * 지도의 원본은 원천의 제품 표 데이터베이스 하나다(행 하나가 제품 하나, 주인 번호는 꼭 하나). 사본 둘이 같은 원천·같은 판에서 함께 나온다:
 * 기계 사본 intents/products.json(읽는 쪽이 읽는 것, 이 계약)과 사람이 읽는 사본 intents/products.md(읽는 코드 없음).
 * 사본은 neuron 저장소 main과 neuron 꾸러미에 실리고, 원천 표가 바뀌면 products-copy 워크플로가 몇 분 안에 새 판으로 낸다.
 *
 * products.json 형식 1:
 *   { "format": 1, "source": "<원천 제품 표 id>", "revision": <원천 판>,
 *     "products": [{ "id", "name", "owner", "relies": [<행 id>…], "projects": [<이름>…], "does", "resources", "expected"?, "guess"? }] }
 *   칸의 뜻은 PRODUCT_KEYS. 주인이 없거나 둘인 표, 기대는 제품이 표에 없는 표, 행 id가 없는 표는 이 파일로 나가지 않는다(만들 때 막는다).
 *
 * 판(principle:meta.versioned): 칸을 더하기만 하면 format을 올리지 않는다(읽는 쪽은 모르는 칸을 건너뛴다). 칸의 이름·뜻을 바꾸거나 칸을 빼면 format을 올리고,
 * 파일 이름과 자리는 그대로 둔다. 칸을 바꾸기 전에 그 칸을 읽는 쪽(DirectoryReader 목록, 쓰는 조직의 층에 둔다) 주인에게 먼저 보여 준다.
 * @intent concept:product@2 principle:data.fixed-ids@1 principle:data.one-meaning@1 principle:meta.versioned@2 principle:meta.one-source@3
 */

/** 기계 사본의 자리(neuron 저장소 뿌리·neuron 꾸러미 뿌리 기준) */
export const PRODUCTS_JSON = "intents/products.json";
/** 사람이 읽는 사본의 자리(읽는 코드는 없다: 기계는 PRODUCTS_JSON을 읽는다) */
export const PRODUCTS_COPY = "intents/products.md";
/** 기계 사본 모양의 판 */
export const PRODUCTS_FORMAT = 1;

/**
 * 제품 한 줄의 칸: JSON 열쇠 → 원천 표의 칸 이름(사람이 읽는 사본의 줄 이름과 같다)과 뜻. id·name은 원천 행 자체(id, 제목)라 칸 이름이 없다.
 * 관계 칸(owner·projects·relies)은 칸마다 뜻 하나다(principle:data.one-meaning)
 */
export const PRODUCT_KEYS = {
  id: { field: null, meaning: "원천 행의 고정 id. 판 사이에 바뀌지 않는다: 맞출 때는 이것으로(이름은 바뀔 수 있다)" },
  name: { field: null, meaning: "제품 이름(원천 행 제목). 맡은 일로 짓는다: 일이 다른 번호로 넘어가도 이름은 그대로, 주인만 바뀐다" },
  owner: { field: "주인", meaning: "이 제품을 끝까지 맡는 번호 하나(16자리). 연락처 이름은 바뀌니 번호만 둔다" },
  relies: { field: "기대는 제품", meaning: "이 제품이 기대는 제품들의 행 id. \"X에 기대는 쪽\" = relies에 X의 id가 든 제품들(따로 적지 않는다)" },
  projects: { field: "속한 프로젝트", meaning: "이 제품을 담는 프로젝트 이름들(여럿 가능)" },
  does: { field: "맡은 것", meaning: "지금 하는 일(빈 글일 수 있다)" },
  resources: { field: "자원과 고치는 길", meaning: "쓰는 자원과 고칠 때 누구에게 무엇으로 부탁하나(빈 글일 수 있다)" },
  expected: { field: "기대 역할", meaning: "사람이 기대한다고 말한 일, 끝에 (말한 사람 YYYY-MM-DD) 꼬리표. 없으면 칸이 없다" },
  guess: { field: "기대 역할 추측", meaning: "에이전트의 짐작, 끝에 (짐작한 쪽 YYYY-MM-DD) 꼬리표. 없으면 칸이 없다" },
  former: { field: "옛 이름", meaning: "이 제품의 예전 이름들. 찾기·기대는 제품·고치기에서 지금 이름과 같이 이 행을 가리킨다(이름을 바꿔도 옛 이름으로 부르던 쪽이 깨지지 않게). 없으면 칸이 없다" },
} as const;
export type ProductKey = keyof typeof PRODUCT_KEYS;

/** 원천 표의 칸 이름(영문 열쇠 → 한글 칸). 표 DB의 칸과 사람이 읽는 사본의 줄 이름이 같다 */
export const PRODUCT_FIELDS = { does: "맡은 것", owner: "주인", projects: "속한 프로젝트", relies: "기대는 제품", resources: "자원과 고치는 길", expected: "기대 역할", guess: "기대 역할 추측", former: "옛 이름" } as const satisfies { [K in Exclude<ProductKey, "id" | "name">]: (typeof PRODUCT_KEYS)[K]["field"] };

/** 기계 사본의 제품 한 줄 */
export type DirectoryProduct = { id: string; name: string; owner: string; relies: string[]; projects: string[]; does?: string; resources?: string; expected?: string; guess?: string; former?: string[] };
/** 기계 사본 전체 */
export type ProductsJson = { format: number; source: string; revision: number; products: DirectoryProduct[] };

/**
 * 기계 사본 글 → 값(순수, 들어오는 경계에서 한 번 본다). 없거나 깨졌거나 모르는 판이거나 줄 모양이 틀리면 짐작하지 않고 까닭을 돌려준다
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
export function parseProductsJson(text: string | null): { ok: true; json: ProductsJson } | { ok: false; error: string } {
  if (text === null) return { ok: false, error: `주인 지도의 기계 사본(${PRODUCTS_JSON})이 없어요: 표를 싣는 판으로 올려요` };
  let v: unknown;
  try { v = JSON.parse(text); } catch (e) { return { ok: false, error: `${PRODUCTS_JSON}을 읽지 못했어요: ${(e as Error).message}` }; }
  const o = v as Partial<ProductsJson>;
  if (o?.format !== PRODUCTS_FORMAT) return { ok: false, error: `${PRODUCTS_JSON}의 형식 ${String(o?.format)}을 이 판이 몰라요(아는 것: ${PRODUCTS_FORMAT})` };
  if (typeof o.source !== "string" || !Array.isArray(o.products)) return { ok: false, error: `${PRODUCTS_JSON}의 모양이 형식 ${PRODUCTS_FORMAT}과 달라요` };
  const str = (x: unknown) => typeof x === "string";
  const strs = (x: unknown) => Array.isArray(x) && x.every(str);
  const bad = o.products.findIndex((p) => !p || !str(p.id) || !str(p.name) || !str(p.owner) || !strs(p.relies) || !strs(p.projects) || (["does", "resources", "expected", "guess"] as const).some((k) => p[k] !== undefined && !str(p[k])) || (p.former !== undefined && !strs(p.former)));
  if (bad >= 0) return { ok: false, error: `${PRODUCTS_JSON}의 products[${bad}] 모양이 형식 ${PRODUCTS_FORMAT}과 달라요(id·name·owner는 글, relies·projects는 글 목록)` };
  return { ok: true, json: o as ProductsJson };
}

/**
 * 주인 찾기의 답 모양 형식 1(`dna owner <말> --json`과 `dna-owner <말> --json`이 같은 것을 낸다).
 * { "format": 1, "query": "<말>", "products": [{ "name", "owner": "<번호 하나>", "does", "resources", "projects": [..], "relies": ["<기대는 제품 이름>"..],
 *   "users": [{ "name": "<이 제품에 기대는 제품>", "owner": "<그 주인 번호>" }..], "expected"?, "guess"?, "former"?: ["<옛 이름>"..] }] }
 * 말과 이름·옛 이름·주인 번호가 통째로 같은 것(대소문자 무시)만 답한다. 판 규칙은 기계 사본과 같다
 */
export const OWNERS_FORMAT = 1;
export type OwnersJson = { format: number; query: string; products: { name: string; owner: string; does: string; resources: string; projects: string[]; relies: string[]; users: { name: string; owner: string }[]; expected?: string; guess?: string; former?: string[] }[] };

/** 읽는 쪽 한 줄의 모양: 누가(표의 제품 이름), 어떤 길로, 어느 모양(기계 사본·주인 찾기 답)의 어떤 칸을. 실제 목록은 쓰는 조직의 층에 둔다(틀은 조직의 제품 이름을 모른다) */
export type DirectoryReader = { who: string; way: string; reads: "products.json" | "owners.json"; keys: readonly string[] };
