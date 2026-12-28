/**
 * 주인 지도의 판정(순수): 원천 행 → 제품, 주인이 하나인가, 말로 찾기, 사람이 읽는 줄·기계가 읽는 답, 사본 만들기, 고침 계획.
 * 칸과 모양은 계약(../contract.ts) 한 곳이고, 여기는 그 계약만 안다(조직 값·명령 이름·다른 neuron 층을 모른다: 부르는 쪽이 글로 준다).
 * 행은 소프트웨어만이 아니라 주인이 하나인 맡은 일이면 된다("보는 일" 같은 역할도 행이다). 행 이름은 에이전트 이름이 아니라 맡은 일로 짓는다.
 * 기대 역할(2026-11-12, 조정이 표를 정본으로 정함, 전화 대화 088af696): `맡은 것`은 지금 하는 일, `기대 역할`은 사람이 말한 일, `기대 역할 추측`은 에이전트의 짐작이다.
 * 둘 다 끝에 (누가 날짜) 꼬리표를 단다(ROLE_TAG). 에이전트의 기대 역할은 그 번호가 주인인 행들의 묶음이다(찾기에 번호를 준다)
 * @intent concept:product@2 principle:data.fixed-ids@1 principle:data.one-meaning@1
 */
import { OWNERS_FORMAT, type OwnersJson, PRODUCT_FIELDS, PRODUCTS_FORMAT, type ProductsJson } from "../contract";

/** 관계 칸 하나에 뜻 하나(principle:data.one-meaning): 누가 누구에게 어떤 관계인가. 관계 종류를 더할 때 여기에 줄만 더한다 */
export const PRODUCT_RELATIONS = {
  [PRODUCT_FIELDS.owner]: { from: "에이전트(번호)", to: "제품", meaning: "이 제품을 끝까지 맡는다" },
  [PRODUCT_FIELDS.projects]: { from: "제품", to: "프로젝트", meaning: "이 프로젝트가 이 제품을 담는다(여럿 가능)" },
  [PRODUCT_FIELDS.relies]: { from: "제품", to: "제품", meaning: "이 제품이 저 제품에 기댄다" },
} as const;

/**
 * 기대 역할 두 칸의 꼬리표: 값 끝의 `(누가 YYYY-MM-DD)`, 쉼표 뒤에 출처를 더해도 된다(예: `(조정 2026-11-12, 대화 a2525c57 차례 314)`).
 * 꼬리표가 없으면 언제 누구의 말인지 몰라 표의 문제로 막는다
 */
export const ROLE_TAG = /\(\s*([^()]*?\S)\s+(\d{4}-\d{2}-\d{2})\s*(?:[,，][^()]*)?\)\s*$/;
const ROLE_FIELDS = ["expected", "guess"] as const;

/** 제품 하나(판정하는 모양). owner는 적힌 번호들(정상이면 하나, 판정은 productProblems), relies는 기대는 제품의 이름. id는 원천 행 id(원천·기계 사본에서 읽을 때만) */
export type Product = { id?: string; name: string; does: string; owner: readonly string[]; projects: readonly string[]; relies: readonly string[]; resources: string; expected?: string; guess?: string; former?: readonly string[] };

/** 기대 역할 칸(빈 칸은 싣지 않는다: 칸이 없던 사본·행과 같은 모양) */
const roles = (v: { expected?: string; guess?: string }) => ({ ...(v.expected ? { expected: v.expected } : {}), ...(v.guess ? { guess: v.guess } : {}) });
/** 옛 이름 칸(빈 목록은 싣지 않는다: 칸이 없던 사본·행과 같은 모양) */
const formerOf = (v: { former?: readonly string[] }) => (v.former?.length ? { former: [...v.former] } : {});
/** 이름이나 옛 이름 → 지금 이름(순수). 옛 이름을 바꾼 뒤에도 옛 이름으로 적은 쪽이 같은 행을 가리키게 */
const currentNames = (products: readonly Product[]) => new Map(products.flatMap((p) => [...(p.former ?? []).map((f) => [f, p.name] as const), [p.name, p.name] as const]));
const list = (v: string): string[] => v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean);

/**
 * 표의 문제(순수): 이름·옛 이름이 겹침, 주인이 없거나 둘 이상, 기대 역할 꼬리표 없음, 기대는 제품이 표에 없음. 하나라도 있으면 표를 받아들이지 않는다
 * @intent principle:code.decisive-checks@1
 */
export function productProblems(products: readonly Product[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    if (seen.has(p.name)) out.push(`제품 "${p.name}"이 두 번 있어요: 이름은 하나만`);
    seen.add(p.name);
    if (p.owner.length === 0) out.push(`제품 "${p.name}"의 주인이 없어요: ${PRODUCT_FIELDS.owner} 칸에 번호 하나를 적어요`);
    else if (p.owner.length > 1) out.push(`제품 "${p.name}"의 주인이 ${p.owner.length}이에요(${p.owner.join(", ")}): 하나만 둬요. 여럿이 쓰는 것은 그 도구 행의 "${PRODUCT_FIELDS.resources}"에 적어요`);
    for (const k of ROLE_FIELDS) {
      const v = p[k]?.trim();
      if (v && !ROLE_TAG.test(v)) out.push(`제품 "${p.name}"의 "${PRODUCT_FIELDS[k]}" 끝에 (${k === "expected" ? "말한 사람" : "짐작한 쪽"} YYYY-MM-DD) 꼬리표가 없어요: 언제 누구의 ${k === "expected" ? "말" : "짐작"}인지 적어요`);
    }
  }
  // 옛 이름은 지금 이름들을 다 본 뒤에 맞댄다(행 차례와 상관없이 옛 이름 쪽을 알린다)
  for (const p of products) for (const f of p.former ?? []) {
    if (seen.has(f)) out.push(`제품 "${p.name}"의 옛 이름 "${f}"이 다른 이름과 겹쳐요: 이름·옛 이름은 표 안에서 하나만`);
    seen.add(f);
  }
  for (const p of products) for (const r of p.relies) if (!seen.has(r)) out.push(`제품 "${p.name}"이 기대는 "${r}"이 표에 없어요`);
  return out;
}

/**
 * 원천 표의 행들 → 제품들(순수): 행 제목이 이름, 칸 값은 글(쉼표로 여럿). 제목이 빈 행은 제품이 아니라 건너뛴다.
 * 기대는 제품에 옛 이름으로 적힌 것은 지금 이름으로 푼다(이름을 바꿔도 남의 행을 고치지 않게). 표에 없는 이름은 그대로 두어 productProblems가 알린다
 */
export function productsOfRows(rows: readonly { id?: string; title: string; values: Readonly<Record<string, unknown>> }[]): Product[] {
  const text = (r: { values: Readonly<Record<string, unknown>> }, name: string) => String(r.values[name] ?? "").trim();
  const read: Product[] = rows.filter((r) => r.title.trim()).map((r) => ({
    ...(r.id ? { id: r.id } : {}),
    name: r.title.trim(),
    does: text(r, PRODUCT_FIELDS.does),
    owner: list(text(r, PRODUCT_FIELDS.owner)),
    projects: list(text(r, PRODUCT_FIELDS.projects)),
    relies: list(text(r, PRODUCT_FIELDS.relies)),
    resources: text(r, PRODUCT_FIELDS.resources),
    ...roles({ expected: text(r, PRODUCT_FIELDS.expected), guess: text(r, PRODUCT_FIELDS.guess) }),
    ...formerOf({ former: list(text(r, PRODUCT_FIELDS.former)) }),
  }));
  const now = currentNames(read);
  return read.map((p) => ({ ...p, relies: p.relies.map((r) => now.get(r) ?? r) }));
}

/**
 * 제품들 → 기계 사본(순수). 행 id가 없거나, 표에 문제가 있으면 만들지 않고 문제를 돌려준다
 * @intent principle:data.fail-loudly@1
 */
export function productsJsonOf(source: string, revision: number, products: readonly Product[]): { ok: true; json: ProductsJson } | { ok: false; problems: string[] } {
  const problems = [...productProblems(products), ...products.filter((p) => !p.id).map((p) => `제품 "${p.name}"에 원천 행 id가 없어요`)];
  if (problems.length) return { ok: false, problems };
  const idOf = new Map(products.flatMap((p) => [p.name, ...(p.former ?? [])].map((n) => [n, p.id!] as const)));
  return { ok: true, json: { format: PRODUCTS_FORMAT, source, revision, products: products.map((p) => ({ id: p.id!, name: p.name, owner: p.owner[0]!, relies: p.relies.map((r) => idOf.get(r)!), projects: [...p.projects], does: p.does, resources: p.resources, ...roles(p), ...formerOf(p) })) } };
}

/**
 * 기계 사본 → 제품들(순수, productsJsonOf의 거꾸로): 기대는 제품의 id를 이름으로 푼다. 표에 없는 id는 그대로 두어 productProblems가 알린다
 */
export function productsOfJson(json: ProductsJson): Product[] {
  const nameOf = new Map(json.products.map((p) => [p.id, p.name]));
  return json.products.map((p) => ({
    id: p.id, name: p.name, does: p.does ?? "", owner: p.owner ? [p.owner] : [], projects: [...p.projects], relies: p.relies.map((r) => nameOf.get(r) ?? r), resources: p.resources ?? "", ...roles(p), ...formerOf(p),
  }));
}

/**
 * 말 → 맞는 제품들(순수): 주인 번호가 같은 것(그 에이전트가 맡은 행 모두), 없으면 이름이나 옛 이름이 같은 것, 없으면 이름에 그 말이 든 것,
 * 없으면 맡은 것·자원·기대 역할에 든 것(대소문자 무시). 앞 단계에서 찾으면 뒤 단계는 보지 않는다:
 * 설명에 흔한 말("사람")이 이름에 든 제품("사람만 할 일")보다 앞서지 않게. 맞는 것이 없으면 빈 목록.
 * exact면 앞의 두 단계(번호·이름이 통째로 같은 것)만 본다: 기계가 읽는 길(--json)은 비슷한 말로 짐작하지 않는다
 */
export function findProducts(products: readonly Product[], query: string, opts: { exact?: boolean } = {}): Product[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const has = (t: string) => t.toLowerCase().includes(q);
  const tiers = [(p: Product) => p.owner.some((o) => o.toLowerCase() === q), (p: Product) => [p.name, ...(p.former ?? [])].some((n) => n.toLowerCase() === q), (p: Product) => has(p.name), (p: Product) => has(p.does) || has(p.resources) || has(p.expected ?? "") || has(p.guess ?? "")];
  for (const tier of opts.exact ? tiers.slice(0, 2) : tiers) { const hit = products.filter(tier); if (hit.length) return hit; }
  return [];
}

/** 표를 모를 때 묻는 곳(부르는 쪽이 준다: 디렉터리는 조직의 사람·명령 이름을 모른다). none은 표에 없을 때 덧붙일 말, cli는 사람이 읽는 찾기 명령 */
export type AskHint = { none: string; cli: string };

/**
 * 찾은 제품을 사람이 읽는 줄로(순수): 주인은 번호만 적는다(연락처 이름은 바뀌니 전화기의 연락처로 본다).
 * all을 주면 그 제품에 기대는 쪽(relies에 이 이름이 든 제품과 그 주인)도 적는다: 계약을 바꿀 때 보여 줄 상대
 */
export function renderOwners(found: readonly Product[], query: string, all: readonly Product[], hint: AskHint): string {
  if (!found.length) return `"${query}"에 맞는 제품이 표에 없어요: ${hint.none}`;
  const users = (p: Product) => all.filter((x) => x.relies.includes(p.name)).map((x) => `${x.name}(${x.owner.join(", ") || "주인 없음"})`);
  const rows = found.map((p) => [`${p.name}: 주인 ${p.owner.join(", ") || "(없음)"}`, p.former?.length && `  옛 이름: ${p.former.join(", ")}`, p.does && `  맡은 것: ${p.does}`, p.expected && `  기대 역할(사람이 말함): ${p.expected}`, p.guess && `  기대 역할 추측(짐작): ${p.guess}`, p.resources && `  자원과 고치는 길: ${p.resources}`, p.relies.length ? `  기대는 제품: ${p.relies.join(", ")}` : "", users(p).length ? `  기대는 쪽: ${users(p).join(", ")}` : ""].filter(Boolean).join("\n")).join("\n");
  return `${rows}\n(이 번호를 전화기 send의 to에 넣어요. 연락처 이름은 전화기의 연락처로 봐요)`;
}

/**
 * 찾은 제품 → 기계가 읽는 답(순수, 모양은 계약의 OwnersJson). 맞는 것이 없거나 맞은 제품의 주인이 하나가 아니면 만들지 않고 까닭을 돌려준다
 * @intent principle:data.fail-loudly@1
 */
export function ownersJsonOf(found: readonly Product[], query: string, all: readonly Product[], hint: AskHint): { ok: true; json: OwnersJson } | { ok: false; error: string } {
  if (!found.length) return { ok: false, error: `"${query}": 이름이나 주인 번호가 이 말과 똑같은 제품이 표에 없어요: --json은 비슷한 이름으로 짐작하지 않아요. 표의 이름은 \`${hint.cli}\`(--json 없이)로 찾아요` };
  const bad = found.filter((p) => p.owner.length !== 1);
  if (bad.length) return { ok: false, error: bad.map((p) => `제품 "${p.name}"의 주인이 하나가 아니에요(${p.owner.join(", ") || "없음"}): 표가 틀렸어요. ${hint.none}`).join(" / ") };
  return { ok: true, json: { format: OWNERS_FORMAT, query, products: found.map((p) => ({
    name: p.name, owner: p.owner[0]!, does: p.does, resources: p.resources, projects: [...p.projects], relies: [...p.relies],
    users: all.filter((x) => x.relies.includes(p.name)).map((x) => ({ name: x.name, owner: x.owner[0] ?? "" })),
    ...roles(p), ...formerOf(p),
  })) } };
}

/** 제품들 → 사람이 읽는 사본 글(순수): 머리 `## 이름`마다 제품 하나, 아래 `- 칸: 값` 줄. 빈 칸은 줄을 쓰지 않는다 */
export function renderProductsCopy(products: readonly Product[]): string {
  return products.map((p) => [
    `## ${p.name}`,
    p.former?.length ? `- ${PRODUCT_FIELDS.former}: ${p.former.join(", ")}` : "",
    p.does && `- ${PRODUCT_FIELDS.does}: ${p.does}`,
    p.owner.length ? `- ${PRODUCT_FIELDS.owner}: ${p.owner.join(", ")}` : "",
    p.projects.length ? `- ${PRODUCT_FIELDS.projects}: ${p.projects.join(", ")}` : "",
    p.relies.length ? `- ${PRODUCT_FIELDS.relies}: ${p.relies.join(", ")}` : "",
    p.resources && `- ${PRODUCT_FIELDS.resources}: ${p.resources}`,
    p.expected && `- ${PRODUCT_FIELDS.expected}: ${p.expected}`,
    p.guess && `- ${PRODUCT_FIELDS.guess}: ${p.guess}`,
  ].filter(Boolean).join("\n")).join("\n\n");
}

/** 원천 표 DB의 칸(제품 이름은 행 제목). 주인은 필수로 두지 않는다: 빈 행이 있어도 표를 만들고, 주인 없는 행은 productProblems가 알린다 */
export const PRODUCT_SCHEMA: readonly { name: string; type: "text" }[] = Object.values(PRODUCT_FIELDS).map((name) => ({ name, type: "text" as const }));

/** 칸 이름이나 영문 열쇠(owner·does·projects·relies·resources·expected·guess·former) → 표의 칸 이름. 모르면 undefined(물려받은 이름은 열쇠가 아니다) */
export function productFieldNamed(name: string): string | undefined {
  const t = name.trim();
  if ((Object.values(PRODUCT_FIELDS) as string[]).includes(t)) return t;
  return Object.hasOwn(PRODUCT_FIELDS, t) ? (PRODUCT_FIELDS as Record<string, string>)[t] : undefined;
}

type TableRow = { id: string; title: string; values: Readonly<Record<string, unknown>> };
/** 고침 하나의 계획(순수): 어느 행의 무슨 칸을 쓰나(row 없으면 새 행), 또는 왜 안 되나 */
export type ProductEdit = { ok: true; row?: string; title: string; values: Record<string, string>; retitle?: true } | { ok: false; error: string };
/** 고침 하나: 칸 하나 쓰기(set), 새 행(add), 이름 바꾸기(rename: 지금 이름은 옛 이름 칸에 남아 옛 이름으로도 찾힌다) */
export type ProductEditInput = { kind: "set"; product: string; field: string; value: string } | { kind: "add"; product: string; owner: string } | { kind: "rename"; product: string; to: string };

/**
 * 고침을 미리 표에 대 보고 계획한다(순수): 고친 뒤의 표에 문제가 새로 생기면 쓰지 않는다. 고치기 전부터 있던 문제는 막지 않는다(그 고침 탓이 아니다).
 * 보기(check)와 쓰기가 같은 판정(productProblems)을 쓴다(principle:code.same-check)
 * @intent principle:code.same-check@1 principle:data.fail-loudly@1
 */
export function planProductEdit(rows: readonly TableRow[], edit: ProductEditInput): ProductEdit {
  const name = edit.product.trim();
  if (!name) return { ok: false, error: "제품 이름이 비었어요" };
  const formerOfRow = (r: TableRow) => list(String(r.values[PRODUCT_FIELDS.former] ?? ""));
  const target = rows.find((r) => r.title.trim() === name) ?? rows.find((r) => formerOfRow(r).includes(name));
  let planned: { row?: string; title: string; values: Record<string, string>; retitle?: true };
  if (edit.kind === "set") {
    const field = productFieldNamed(edit.field);
    if (!field) return { ok: false, error: `모르는 칸이에요: ${edit.field}(받는 칸: ${Object.values(PRODUCT_FIELDS).join("·")})` };
    if (!target) return { ok: false, error: `표에 "${name}"이 없어요: 이름을 그대로 적거나, 새 제품이면 products add로 더해요` };
    planned = { row: target.id, title: target.title.trim(), values: { [field]: edit.value.trim() } };
  } else if (edit.kind === "rename") {
    const to = edit.to.trim();
    if (!target) return { ok: false, error: `표에 "${name}"이 없어요: 지금 이름이나 옛 이름을 그대로 적어요` };
    const now = target.title.trim();
    if (!to || to === now) return { ok: false, error: `새 이름이 비었거나 지금 이름("${now}")과 같아요` };
    // 지금 이름은 옛 이름으로 남기고, 새 이름이 옛 이름에 있었으면 뺀다(되돌리기도 같은 길)
    const former = [...formerOfRow(target).filter((f) => f !== to && f !== now), now];
    planned = { row: target.id, title: to, values: { [PRODUCT_FIELDS.former]: former.join(", ") }, retitle: true };
  } else {
    if (target) return { ok: false, error: `표에 "${name}"이 이미 있어요: 칸을 고치려면 products set을 써요` };
    planned = { title: name, values: { [PRODUCT_FIELDS.owner]: edit.owner.trim() } };
  }
  const after = planned.row ? rows.map((r) => (r.id === planned.row ? { ...r, title: planned.title, values: { ...r.values, ...planned.values } } : r)) : [...rows, { id: "(새 행)", title: name, values: planned.values }];
  const before = new Set(productProblems(productsOfRows(rows)));
  const fresh = productProblems(productsOfRows(after)).filter((p) => !before.has(p));
  if (fresh.length) return { ok: false, error: `이 고침은 표를 틀리게 해요: ${fresh.join(" / ")}` };
  return { ok: true, ...planned };
}
