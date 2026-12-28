/**
 * 문지기가 읽는 두 JSON 가운데 저장소의 계약 선언(.neuron/contracts.json, 옛 자리 .dna/contracts.json)의 계약(순수, 모양만). 다른 하나인 제품 표의 기계 사본(intents/products.json)은 주인 지도(src/directory)가 정한다.
 * 문지기(인프라 주인의 GitHub App)는 PR이 건드린 파일을 contracts.json의 paths에 대 보고, 맞은 제품(id)에 기대는 제품들의 주인을 products.json에서 찾는다.
 * neuron은 이 둘을 만들 뿐 판정(표시를 받았나, 닫힌 쪽 판정)은 모른다. 설계: 문서 84c30a8d, 전화 대화 becc59728fa8675df9f3(2026-11-11~12 인프라 주인·neuron·조정).
 *
 * 판(format): 맨 위 칸 format이 모양의 판이다. 칸을 더하기만 하면 판을 올리지 않고(읽는 쪽은 모르는 칸을 건너뛴다),
 * 칸의 뜻을 바꾸거나 칸을 빼면 판을 올린다. 파일 이름과 자리는 그대로 둔다(principle:meta.versioned).
 *
 * products.json(주인 지도의 기계 사본)의 모양·판·읽는 함수는 따로 선 단위 src/directory/contract.ts 한 곳이다(사람이 읽는 판 docs/directory.md).
 *
 * contracts.json 형식 1 (각 저장소의 .neuron/contracts.json(옛 자리 .dna/contracts.json), 선언의 contracts에서 dna apply가 만든다):
 *   { "format": 1, "project": "<이 저장소의 프로젝트 이름>", "source": "<원천 제품 표 id>",
 *     "contracts": [{ "product": "<제품 행 id>", "name": "<만들 때의 제품 이름>", "paths": ["<글롭>"…], "owns": ["<글롭>"|"!<글롭>"…] }],
 *     "pushers": [{ "actor": <GitHub 주체 id(수)>, "name": "<손 이름>", "paths": ["<글롭>"|"!<글롭>"…] }] }
 *   - 읽는 쪽은 product(id)로 products.json과 맞춘다. name은 사람이 읽는 메모다.
 *   - paths(계약): 바꾸면 그 제품에 "기대는 쪽"의 주인이 본다. 계약이 없는 제품도 paths는 늘 싣는다(빈 목록): 읽는 쪽이 paths 없는 항목을 닫힌 쪽으로 본다(2026-11-14).
 *   - owns(맡는 길, 칸을 더한 것이라 형식 1 그대로): "이 길은 이 제품 것"이다. 바꾸면 그 제품의 주인이 본다. paths와 뜻이 달라 섞지 않는다(principle:data.one-meaning).
 *     "!"로 시작하는 글롭은 빼기다: 파일이 빼기 아닌 글롭 하나에 맞고 빼기 글롭 어느 것에도 맞지 않으면 그 제품 것이다(차례 없음). 없으면 맡은 길이 없다.
 *     같은 파일이 두 제품의 owns에 들면 dna check가 막는다(읽는 쪽도 따로 막는다).
 *   - pushers(미리 허락한 손, 칸을 더한 것이라 형식 1 그대로): 주인들이 main의 선언에 한 번 적은 "이 손이 이 길만 바꾸면 주인 표시 없이 지나간다"다.
 *     actor는 미는 GitHub 주체의 id(수, 이름은 바뀔 수 있어 id로), name은 사람이 읽는 메모, paths는 그 손이 바꿔도 되는 길(owns와 같은 문법, "!"는 빼기).
 *     누가 밀었는지는 읽는 쪽(문지기)이 GitHub 밀기 기록에서 읽는다: neuron은 찍지 않고 판정(어느 표시를 건너뛰나)도 모른다(2026-11-14 대화 e0bde31f4249057fceb7).
 *     손은 모두 저장소가 선언의 pushers에 적는다. name "dna-update" 줄은 새 판 받기 PR을 가르던 것이라 2026-12-26부터 싣지 않는다(그 PR을 걷었다).
 *     같은 actor가 두 줄이면 dna check가 막는다. 없으면 미리 허락한 손이 없다.
 *   - paths의 글롭 문법(glob.ts globRegex와 같다): 저장소 루트 기준 "/" 경로, `**`는 폴더를 건너고(0개도), `*`·`?`는 한 마디 안에서만, `{a,b}`는 고르기.
 *     글롭 글자(* ? {)가 없는 경로는 그 파일과 그 아래 모든 파일에 맞는다(폴더 "a/b"는 "a/b/c.ts"에도 맞는다).
 *   - product id가 products.json에 없거나 그 제품의 주인이 하나가 아니면 닫힌 쪽(빨강)으로 판정한다(조용히 초록으로 풀지 않는다, principle:data.fail-loudly).
 * @intent concept:product@2 principle:data.fixed-ids@1 principle:meta.one-source@3 principle:meta.versioned@2
 */
import { globMatches } from "./glob";
import { ownsMatcher } from "./owns";
import { PLACE_DIR } from "./place";
import { NEURON_CLI } from "./cli-name";
import type { ProductsJson } from "../directory";

/** 저장소의 계약 선언 자리(저장소 루트 기준) */
export const CONTRACTS_FILE = `${PLACE_DIR}/contracts.json`;
/** 계약 선언 모양의 판 */
export const CONTRACTS_FORMAT = 1;

export type ContractsJson = { format: number; project: string; source: string; contracts: { product: string; name: string; paths: string[]; owns?: string[] }[]; pushers?: Pusher[] };
/** 선언 한 제품의 값: 계약 글롭 목록(옛 모양), 또는 계약(paths)과 맡는 길(owns) */
export type ContractDecl = readonly string[] | { readonly paths?: readonly string[]; readonly owns?: readonly string[] };
const declPaths = (d: ContractDecl): readonly string[] => (Array.isArray(d) ? d : (d as { paths?: readonly string[] }).paths ?? []);
const declOwns = (d: ContractDecl): readonly string[] => (Array.isArray(d) ? [] : (d as { owns?: readonly string[] }).owns ?? []);
/** 미리 허락한 손 하나(선언의 값): 미는 GitHub 주체의 id와 그 손이 바꿔도 되는 길 */
export type PusherDecl = { readonly actor: number; readonly paths: readonly string[] };
/** 선언의 pushers 칸: 손 이름 → 손 하나. actor 없는 줄은 걷은 새 판 받기 손(dna-update)의 옛 줄만이다. @until 2027-01-31 actor 없는 갈래 */
export type PushersDecl = Readonly<Record<string, PusherDecl | { readonly paths: readonly string[] }>>;
export type Pusher = { actor: number; name: string; paths: string[] };
/** 걷은 새 판 받기 손의 옛 줄(actor 없이 paths만)인가: 막지 않고 버린다(선언에 그 줄이 남은 저장소의 check가 새 판에 깨지지 않게). @until 2027-01-31 이 함수 */
const retiredHand = (name: string, v: unknown): boolean => name === "dna-update" && !!v && typeof v === "object" && !("actor" in v);
/** 선언의 pushers 가운데 실을 손 */
export const handsOf = (decl: PushersDecl | undefined): Record<string, PusherDecl> => Object.fromEntries(Object.entries(decl ?? {}).filter(([name, v]) => !retiredHand(name, v))) as Record<string, PusherDecl>;

/** 사본(기계 사본·계약 선언) → 파일 글(순수): 두 칸 들여쓰기, 끝 줄바꿈 */
export const renderJson = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

/**
 * 선언(제품 이름 → 글롭들) → 계약 선언 파일(순수). 막는 것은 셋이다: 표에 없는 이름, 이 프로젝트에 속하지 않는 제품, 아무 파일에도 맞지 않는 글롭.
 * "속한다"는 표의 "속한 프로젝트"에 이 프로젝트 이름이 있다는 뜻 하나다: 여러 저장소에 걸친 제품(예: 합치기 규칙)은 표에 그 프로젝트들을 적는다(예외를 두지 않는다)
 * @intent principle:code.decisive-checks@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1
 */
export function contractsJsonOf(decl: Readonly<Record<string, ContractDecl>>, table: ProductsJson, project: string, files: readonly string[], pushers: Readonly<Record<string, PusherDecl>> = {}): { ok: true; json: ContractsJson } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const contracts: ContractsJson["contracts"] = [];
  const hits = (g: string) => files.some(globMatches(g));
  const owned = new Map<string, string>();
  for (const [name, d] of Object.entries(decl)) {
    const paths = declPaths(d);
    const owns = declOwns(d);
    // 옛 이름(표의 「옛 이름」 칸)으로 적은 선언도 그 행이다: 제품 이름을 바꿔도 선언을 쓴 저장소의 check가 깨지지 않게(옛 이름의 뜻, src/directory/contract.ts)
    const p = table.products.find((x) => x.name === name || (x.former ?? []).includes(name));
    if (!p) { problems.push(`계약의 제품 "${name}"이 제품 표에 없어요: 표의 이름을 그대로 적어요(표: \`${NEURON_CLI} owner <말>\`로 찾기)`); continue; }
    if (!p.projects.includes(project)) problems.push(`제품 "${name}"은 이 프로젝트(${project})에 속하지 않아요(속한 프로젝트: ${p.projects.join(", ") || "없음"}): 이 저장소가 그 제품을 담으면 조정에게 표의 "속한 프로젝트"에 더해 달라고 부탁해요`);
    for (const g of paths) if (!hits(g)) problems.push(`제품 "${name}"의 계약 경로 \`${g}\`에 맞는 파일이 없어요: 옮겼으면 선언을 고쳐요`);
    // 맡는 길: 빼기 아닌 글롭마다 맞는 파일이 있어야 하고(옮긴 길이 남지 않게), 한 파일은 한 제품 것만이다
    for (const g of owns.filter((x) => !x.startsWith("!"))) if (!hits(g)) problems.push(`제품 "${name}"의 맡는 길 \`${g}\`에 맞는 파일이 없어요: 옮겼으면 선언을 고쳐요`);
    if (owns.length) {
      const mine = ownsMatcher(owns);
      for (const f of files.filter(mine)) {
        const other = owned.get(f);
        if (other) problems.push(`\`${f}\`가 두 제품("${other}"·"${name}")의 맡는 길에 들어요: 한 파일은 한 제품 것이에요(빼기 "!"로 갈라요)`);
        else owned.set(f, name);
      }
    }
    contracts.push({ product: p.id, name, paths: [...paths], ...(owns.length ? { owns: [...owns] } : {}) });
  }
  if (problems.length) return { ok: false, problems };
  const hands = Object.entries(pushers).map(([name, p]) => ({ actor: p.actor, name, paths: [...p.paths] }));
  return { ok: true, json: { format: CONTRACTS_FORMAT, project, source: table.source, contracts, ...(hands.length ? { pushers: hands } : {}) } };
}

/**
 * 미리 허락한 손 선언의 모양 검사(순수): 이름마다 actor는 양의 정수, paths는 저장소 루트 기준 글롭 하나 이상("!"는 빼기, 빼기만은 안 된다).
 * 같은 actor 두 줄도 막는다.
 * 맞는 파일이 없는 글롭은 막지 않는다: 손은 새 파일을 만들거나 옛 파일을 지우기도 한다
 */
export function pushersDeclProblems(decl: unknown): string[] {
  if (decl === undefined) return [];
  if (!decl || typeof decl !== "object" || Array.isArray(decl)) return ["pushers는 손 이름 → { actor, paths }예요(예: { \"release-bot\": { actor: 123, paths: [\"CHANGELOG.md\"] } })"];
  const out: string[] = [];
  const seen = new Map<number, string>();
  const bad = (g: unknown) => typeof g !== "string" || !g.trim() || g.startsWith("/") || g.split("/").includes("..");
  for (const [name, v] of Object.entries(decl as Record<string, unknown>)) {
    if (!name.trim()) { out.push("pushers에 빈 손 이름이 있어요"); continue; }
    if (retiredHand(name, v)) continue;
    const o = v as { actor?: unknown; paths?: unknown } | null;
    if (!o || typeof o !== "object" || Array.isArray(o) || Object.keys(o).some((k) => k !== "actor" && k !== "paths")) { out.push(`pushers.${name}: { actor, paths }를 적어요`); continue; }
    if (typeof o.actor !== "number" || !Number.isSafeInteger(o.actor) || o.actor <= 0) out.push(`pushers.${name}: actor는 미는 GitHub 주체의 id(양의 정수)예요(gh api users/<로그인> -q .id): ${JSON.stringify(o.actor)}`);
    if (!Array.isArray(o.paths) || !o.paths.length) { out.push(`pushers.${name}: paths에 그 손이 바꿔도 되는 글롭을 하나 이상 적어요`); continue; }
    for (const g of o.paths) if (bad(typeof g === "string" && g.startsWith("!") ? g.slice(1) : g)) out.push(`pushers.${name}: 저장소 루트 기준 경로 글롭(빼기는 "!" 앞머리)이 아니에요: ${JSON.stringify(g)}`);
    if (o.paths.every((g) => typeof g === "string" && g.startsWith("!"))) out.push(`pushers.${name}: paths에 빼기("!")만 있어요`);
    if (typeof o.actor === "number") { const other = seen.get(o.actor); if (other) out.push(`pushers: "${other}"·"${name}"가 같은 actor(${o.actor})예요: 한 손은 한 줄이에요`); else seen.set(o.actor, name); }
  }
  return out;
}

/** 선언 칸의 모양 검사(순수): 이름마다 빈 글 아닌 글롭이 하나 이상, 저장소 밖(절대 경로·..)을 가리키지 않는다 */
export function contractsDeclProblems(decl: unknown): string[] {
  if (!decl || typeof decl !== "object" || Array.isArray(decl)) return ["contracts는 제품 이름 → 경로 글롭 목록, 또는 { paths, owns }예요(예: { \"전화망\": [\"src/protocol/**\"] }, { \"자리\": { owns: [\"listen/**\", \"!listen/x/**\"] } })"];
  const out: string[] = [];
  const bad = (g: unknown) => typeof g !== "string" || !g.trim() || g.startsWith("/") || g.split("/").includes("..");
  for (const [name, v] of Object.entries(decl as Record<string, unknown>)) {
    if (!name.trim()) out.push("contracts에 빈 제품 이름이 있어요");
    const isList = Array.isArray(v);
    const o = (isList ? { paths: v } : v) as { paths?: unknown; owns?: unknown } | null;
    if (!o || typeof o !== "object" || Object.keys(o).some((k) => k !== "paths" && k !== "owns")) { out.push(`contracts.${name}: 글롭 목록이나 { paths, owns }를 적어요`); continue; }
    const paths = o.paths === undefined ? [] : o.paths, owns = o.owns === undefined ? [] : o.owns;
    if (!Array.isArray(paths) || !Array.isArray(owns)) { out.push(`contracts.${name}: paths·owns는 글롭 목록이에요`); continue; }
    if (!paths.length && !owns.length) { out.push(`contracts.${name}: ${isList ? "경로 글롭을" : "paths나 owns에 글롭을"} 하나 이상 적어요`); continue; }
    for (const g of paths) if (bad(g) || String(g).startsWith("!")) out.push(`contracts.${name}: 저장소 루트 기준 경로 글롭이 아니에요: ${JSON.stringify(g)}`);
    for (const g of owns) if (bad(typeof g === "string" && g.startsWith("!") ? g.slice(1) : g)) out.push(`contracts.${name}: 맡는 길이 저장소 루트 기준 경로 글롭(빼기는 "!" 앞머리)이 아니에요: ${JSON.stringify(g)}`);
    if (owns.length && owns.every((g) => typeof g === "string" && g.startsWith("!"))) out.push(`contracts.${name}: 맡는 길에 빼기("!")만 있어요: 맡을 글롭을 하나 이상 적어요`);
  }
  return out;
}
