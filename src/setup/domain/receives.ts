/**
 * 받는 선반(순수, 한 곳): 프로젝트 목록 행의 칸 "받는 선반"이 그 프로젝트가 받는 선반과 깊이다. 받는 표는 이 칸 하나이고(정본 하나), 모든 프로젝트 키가 이미 목록을 읽어
 * 아무것도 받지 않는 프로젝트는 키를 다시 받지 않는다. 칸은 목록 주인(neuron)이 고치고 받는 쪽은 제 칸을 고치지 못한다(스스로 넓히지 않게, "받는 문서"와 같다).
 * 칸 글은 줄마다 `<선반 행 id>:<깊이>[; 번호=<16자리>][; 태그=<적용 조건>, …][; 왜=<글>]`이다. 모르는 깊이·칸·모양이 하나라도 있으면 짐작하지 않고 실패한다.
 * 항목(의도·메모리 행)마다 맞는 줄 가운데 가장 좁은 줄(번호 2 + 태그 1)의 깊이로 싣는다. 같은 좁기의 줄이 다른 깊이를 주면 막는다.
 * 같은 칸의 `빼기:<의도 id>[; 번호=<16자리>]; 왜=<글>` 줄은 빼기다: 그 조직 규칙을 이 프로젝트(번호를 주면 그 세션)의 지시 글에서 판을 올리지 않고 뺀다. 까닭은 꼭 적고, 메타 원칙은 빼지 못한다
 * (걸음 4.5, 조정 허락 대화 63f5be317c5ed412f6fe 차례 125).
 * 같은 칸의 `묶음:<묶음 행 id>[; 번호=<16자리>]` 줄은 이름 붙인 묶음(목록에서 종류가 묶음인 행)의 받는 줄·빼기 줄을 받는다. 자리 자기 줄이 묶음보다 좁다(bundledLines).
 * 설계 문서 250f1e42(2026-12-10)
 * 2026-11-22 조정이 맡긴 일(전화 대화 962b7670eada60672068 차례 1·4), 설계 문서 3700bfd1
 * @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 principle:meta.one-source@3 principle:code.same-check@1
 */
import { AGENT_NUMBER, RECEIVE_DEPTHS, type Bundle, type BundleUse, type ProjectRecord, type Receive, type ReceiveDepth, type RuleExclude } from "../../contracts/project";
import type { KeyWant } from "../../contracts/source";
import { conditionsOf } from "../../intent/format";
import { PRODUCT } from "../../contracts/neuron-package";

const HEAD = /^([0-9A-Za-z][0-9A-Za-z-]{7,63}):([a-z]+)$/;
/** 줄 칸 이름(목록에 적는 말) */
const KEYS = { number: "번호", tags: "태그", why: "왜" } as const;

const sameTags = (a?: readonly string[], b?: readonly string[]) => [...(a ?? [])].sort().join("\n") === [...(b ?? [])].sort().join("\n");

/** 칸 글 → 받는 선반(순수). 빈 글은 빈 목록 */
export function receivesOf(text: string): { ok: true; receives: Receive[]; excludes?: RuleExclude[]; bundles?: BundleUse[] } | { ok: false; error: string } {
  const out: Receive[] = [];
  const excludes: RuleExclude[] = [];
  const bundles: BundleUse[] = [];
  for (const raw of text.split("\n").map((x) => x.trim()).filter(Boolean)) {
    if (raw.startsWith(BUNDLE_HEAD)) {
      const b = bundleUseOf(raw);
      if (!b.ok) return b;
      if (bundles.some((u) => u.bundle === b.use.bundle && u.number === b.use.number)) return { ok: false, error: `묶음 ${b.use.bundle}를 같은 번호로 두 번 받아요: 한 줄로 합쳐요` };
      bundles.push(b.use);
      continue;
    }
    if (raw.startsWith(EXCLUDE_HEAD)) {
      const x = excludeOf(raw);
      if (!x.ok) return x;
      if (excludes.some((e) => e.id === x.exclude.id && e.number === x.exclude.number)) return { ok: false, error: `${x.exclude.id}를 같은 번호로 두 번 빼요: 한 줄로 합쳐요` };
      excludes.push(x.exclude);
      continue;
    }
    const [head, ...rest] = raw.split(";").map((x) => x.trim());
    const m = HEAD.exec(head ?? "");
    if (!m) return { ok: false, error: `"${raw}"는 <선반 행 id>:<깊이> 모양으로 시작하지 않아요` };
    if (!(RECEIVE_DEPTHS as readonly string[]).includes(m[2]!)) return { ok: false, error: `${m[1]}의 깊이 "${m[2]}"를 몰라요(되는 것: ${RECEIVE_DEPTHS.join(", ")})` };
    const r: { shelf: string; depth: ReceiveDepth; number?: string; tags?: string[]; why?: string } = { shelf: m[1]!, depth: m[2] as ReceiveDepth };
    // 왜는 글 끝까지다(까닭에 ;가 있어도 된다)
    for (let k = 0; k < rest.length; k++) {
      const part = rest[k]!;
      const eq = part.indexOf("=");
      const key = eq < 0 ? part : part.slice(0, eq).trim(), value = eq < 0 ? "" : part.slice(eq + 1).trim();
      if (key === KEYS.why) { r.why = [value, ...rest.slice(k + 1)].join("; ").trim(); break; }
      if (!value) return { ok: false, error: `"${raw}"의 "${part}"는 <칸>=<값> 모양이 아니에요(칸: ${Object.values(KEYS).join(", ")})` };
      if (key === KEYS.number) {
        if (!AGENT_NUMBER.test(value)) return { ok: false, error: `"${raw}"의 번호 "${value}"는 16자리 번호가 아니에요` };
        r.number = value;
      } else if (key === KEYS.tags) r.tags = conditionsOf(value);
      else return { ok: false, error: `"${raw}"의 칸 "${key}"를 몰라요(칸: ${Object.values(KEYS).join(", ")})` };
    }
    if (out.some((x) => x.shelf === r.shelf && x.number === r.number && sameTags(x.tags, r.tags))) return { ok: false, error: `${r.shelf}에 번호·태그가 같은 줄이 두 번 있어요: 한 줄로 합쳐요` };
    out.push({ shelf: r.shelf, depth: r.depth, ...(r.number ? { number: r.number } : {}), ...(r.tags?.length ? { tags: r.tags } : {}), ...(r.why ? { why: r.why } : {}) });
  }
  return { ok: true, receives: out, ...(excludes.length ? { excludes } : {}), ...(bundles.length ? { bundles } : {}) };
}

/** 묶음 줄의 머리 */
export const BUNDLE_HEAD = "묶음:";
const ROW_ID = /^[0-9A-Za-z][0-9A-Za-z-]{7,63}$/;

/** 묶음 줄 하나(순수): `묶음:<묶음 행 id>[; 번호=…]`. 모르는 칸은 짐작하지 않고 실패한다 */
function bundleUseOf(raw: string): { ok: true; use: BundleUse } | { ok: false; error: string } {
  const [head, ...rest] = raw.split(";").map((x) => x.trim());
  const id = head!.slice(BUNDLE_HEAD.length).trim();
  if (!ROW_ID.test(id)) return { ok: false, error: `"${raw}"의 "${id}"는 묶음 행 id가 아니에요` };
  let number: string | undefined;
  for (const part of rest) {
    const eq = part.indexOf("=");
    const key = eq < 0 ? part : part.slice(0, eq).trim(), value = eq < 0 ? "" : part.slice(eq + 1).trim();
    if (key === KEYS.number && AGENT_NUMBER.test(value)) { number = value; continue; }
    if (key === KEYS.number) return { ok: false, error: `"${raw}"의 번호 "${value}"는 16자리 번호가 아니에요` };
    return { ok: false, error: `"${raw}"의 칸 "${key}"를 몰라요(묶음 줄의 칸: ${KEYS.number})` };
  }
  return { ok: true, use: { bundle: id, ...(number ? { number } : {}) } };
}

/** 묶음 줄 → 칸 글(순수, bundleUseOf의 거꾸로) */
export const bundlesText = (us: readonly BundleUse[]): string => us.map((u) => [`${BUNDLE_HEAD}${u.bundle}`, ...(u.number ? [`${KEYS.number}=${u.number}`] : [])].join("; ")).join("\n");

/**
 * 묶음 칸 글 → 묶음 한 벌(순수): 묶음 안에는 묶음 줄(한 단계만)과 번호(번호는 받는 자리 줄에서 고른다)를 두지 않는다. 틀리면 error에 까닭
 */
export function bundleOf(id: string, name: string, text: string): Bundle {
  const r = receivesOf(text);
  if (!r.ok) return { id, name, receives: [], excludes: [], error: r.error };
  if (r.bundles?.length) return { id, name, receives: [], excludes: [], error: `묶음 안에 묶음 줄(${bundlesText(r.bundles)})이 있어요: 묶음은 한 단계만 둬요` };
  const numbered = [...r.receives.filter((x) => x.number).map((x) => receivesText([x])), ...(r.excludes ?? []).filter((x) => x.number).map((x) => excludesText([x]))];
  if (numbered.length) return { id, name, receives: [], excludes: [], error: `묶음 줄에 번호가 있어요(${numbered.join(" / ")}): 번호는 받는 자리의 묶음 줄에 적어요` };
  return { id, name, receives: r.receives, excludes: r.excludes ?? [] };
}

/**
 * 이 세션이 받는 줄(순수): 자리 자기 줄에 이 세션의 묶음 줄을 펼쳐 더한다. 좁은 쪽이 이긴다(자리 > 묶음 > 조직):
 * 자리 자기 줄이 가리키는 선반은 묶음의 그 선반 줄을 쓰지 않고, 빼기는 합치되 같은 id면 자리 것을 쓴다. 묶음이 목록에 없거나 틀렸으면 짐작하지 않고 실패한다
 */
export function bundledLines(self: Pick<ProjectRecord, "name" | "receives" | "excludes" | "bundles">, bundles: readonly Bundle[], number: string | undefined): { ok: true; receives: Receive[]; excludes: RuleExclude[]; used: Bundle[] } | { ok: false; error: string } {
  const receives = sessionReceives(self.receives ?? [], number);
  const excludes = sessionExcludes(self.excludes ?? [], number);
  const own = new Set(receives.map((r) => r.shelf));
  const used: Bundle[] = [];
  for (const u of self.bundles ?? []) {
    if (u.number && u.number !== number) continue;
    const b = bundles.find((x) => x.id === u.bundle);
    if (!b) return { ok: false, error: `${self.name}가 받는 묶음 ${u.bundle}는 목록에 묶음으로 없어요: 목록 주인(${PRODUCT})에게 그 줄을 빼 달라고 해요` };
    if (b.error) return { ok: false, error: `${self.name}가 받는 묶음 ${b.name}(${b.id})의 칸이 틀렸어요(${b.error}): 목록 주인(${PRODUCT})에게 고쳐 달라고 해요` };
    if (used.includes(b)) continue;
    used.push(b);
    receives.push(...b.receives.filter((r) => !own.has(r.shelf)));
    for (const x of b.excludes) if (!excludes.some((e) => e.id === x.id)) excludes.push(x);
  }
  return { ok: true, receives, excludes, used };
}

/** 빼기 줄의 머리 */
export const EXCLUDE_HEAD = "빼기:";
const RULE_ID = /^[a-z]+:[^\s;]+$/;
/** 메타 원칙은 빼지 못한다: 모든 일에 참인 원칙이라 한 자리에서 빼면 그 층이 깨진다 */
const META_PREFIX = "principle:meta.";

/** 빼기 줄 하나(순수): `빼기:<의도 id>[; 번호=…]; 왜=<글>`. 까닭이 없거나 메타 원칙이면 짐작하지 않고 실패한다 */
function excludeOf(raw: string): { ok: true; exclude: RuleExclude } | { ok: false; error: string } {
  const [head, ...rest] = raw.split(";").map((x) => x.trim());
  const id = head!.slice(EXCLUDE_HEAD.length).trim();
  if (!RULE_ID.test(id)) return { ok: false, error: `"${raw}"의 "${id}"는 의도 id(<종류>:<이름>)가 아니에요` };
  if (id.startsWith(META_PREFIX)) return { ok: false, error: `${id}는 메타 원칙이라 빼지 못해요(모든 일에 참인 원칙)` };
  let number: string | undefined, why: string | undefined;
  for (let k = 0; k < rest.length; k++) {
    const part = rest[k]!;
    const eq = part.indexOf("=");
    const key = eq < 0 ? part : part.slice(0, eq).trim(), value = eq < 0 ? "" : part.slice(eq + 1).trim();
    if (key === KEYS.why) { why = [value, ...rest.slice(k + 1)].join("; ").trim(); break; }
    if (key === KEYS.number && AGENT_NUMBER.test(value)) { number = value; continue; }
    if (key === KEYS.number) return { ok: false, error: `"${raw}"의 번호 "${value}"는 16자리 번호가 아니에요` };
    return { ok: false, error: `"${raw}"의 칸 "${key}"를 몰라요(빼기 줄의 칸: ${KEYS.number}, ${KEYS.why})` };
  }
  if (!why) return { ok: false, error: `"${raw}"에 까닭(${KEYS.why}=…)이 없어요: 빼기는 까닭을 꼭 적어요` };
  return { ok: true, exclude: { id, ...(number ? { number } : {}), why } };
}

/** 빼기 → 칸 글(순수, excludeOf의 거꾸로) */
export const excludesText = (xs: readonly RuleExclude[]): string =>
  xs.map((x) => [`${EXCLUDE_HEAD}${x.id}`, ...(x.number ? [`${KEYS.number}=${x.number}`] : []), `${KEYS.why}=${x.why}`].join("; ")).join("\n");

/** 칸 글 전체(순수): 받는 줄, 빼기 줄, 묶음 줄 차례 */
export const receivesFieldText = (rs: readonly Receive[], xs: readonly RuleExclude[] = [], us: readonly BundleUse[] = []): string => [receivesText(rs), excludesText(xs), bundlesText(us)].filter(Boolean).join("\n");

/** 이 세션의 빼기(순수): 번호가 붙은 줄은 그 번호의 세션에만 */
export const sessionExcludes = (xs: readonly RuleExclude[], number: string | undefined): RuleExclude[] => xs.filter((x) => !x.number || x.number === number);

/** 받는 선반 → 칸 글(순수, receivesOf의 거꾸로): 한 줄에 하나 */
export const receivesText = (rs: readonly Receive[]): string =>
  rs.map((r) => [`${r.shelf}:${r.depth}`, ...(r.number ? [`${KEYS.number}=${r.number}`] : []), ...(r.tags?.length ? [`${KEYS.tags}=${r.tags.join(", ")}`] : []), ...(r.why ? [`${KEYS.why}=${r.why}`] : [])].join("; ")).join("\n");

/**
 * 칸 바꾸기(순수, neuron receive): 받는 쪽이 제 칸을 고치면 원천에 묻기 전에 실패한다. 줄의 선반은 목록에서 종류가 선반인 행이어야 한다(메타·전역 원칙·남의 프로젝트는 줄로 닿지 않는다).
 * 묶음 줄은 목록의 묶음 행만 가리킨다. 고치는 행이 묶음이면(bundles에 있다) 묶음 안 규칙(묶음 줄·번호 없음, bundleOf)을 지킨다.
 * 준 줄로 칸을 통째로 바꾼다(빈 목록이면 비운다)
 */
export function changedReceives(callerId: string | undefined, target: Pick<ProjectRecord, "id" | "name" | "kind" | "receives" | "receivesError" | "excludes" | "bundles">, all: readonly ProjectRecord[], lines: readonly string[], bundles: readonly Bundle[] = []): { ok: true; receives: Receive[]; excludes: RuleExclude[]; bundles: BundleUse[]; same: boolean } | { ok: false; error: string } {
  const asBundle = bundles.find((b) => b.id === target.id);
  if (callerId === target.id) return { ok: false, error: `${target.name} 자리에서는 제 "받는 선반" 칸을 고치지 못해요: 스스로 넓히지 않게 목록 주인(${PRODUCT})에게 부탁해요` };
  if (target.kind === "shelf") return { ok: false, error: `${target.name}는 선반이에요: 선반은 받지 않고 주기만 해요` };
  if (target.receivesError) return { ok: false, error: `${target.name}의 "받는 선반" 칸이 지금 틀려 있어요(${target.receivesError}): 새 줄을 모두 다시 줘요` };
  const r = receivesOf(lines.join("\n"));
  if (!r.ok) return { ok: false, error: `${r.error}(아무것도 바꾸지 않았어요)` };
  if (asBundle) {
    const b = bundleOf(asBundle.id, asBundle.name, lines.join("\n"));
    if (b.error) return { ok: false, error: `${b.error}(아무것도 바꾸지 않았어요)` };
  }
  for (const x of r.receives) {
    const s = all.find((p) => p.id === x.shelf);
    if (!s) return { ok: false, error: `프로젝트 목록에 ${x.shelf}가 없어요(아무것도 바꾸지 않았어요)` };
    if (s.kind !== "shelf") return { ok: false, error: `${s.name}(${s.id})는 선반이 아니에요: 받는 선반 줄은 종류가 선반인 행만 가리켜요(남의 프로젝트 규칙은 "읽는 프로젝트" 칸)` };
  }
  for (const u of r.bundles ?? []) if (!bundles.some((b) => b.id === u.bundle)) return { ok: false, error: `${u.bundle}는 목록에 묶음으로 없어요: 묶음 줄은 종류가 묶음인 행만 가리켜요(아무것도 바꾸지 않았어요)` };
  const excludes = r.excludes ?? [], uses = r.bundles ?? [];
  return { ok: true, receives: r.receives, excludes, bundles: uses, same: receivesFieldText(r.receives, excludes, uses) === receivesFieldText(target.receives ?? [], target.excludes ?? [], target.bundles ?? []) };
}

/** 이 세션의 줄(순수): 번호가 붙은 줄은 그 번호의 세션에만 맞는다. 번호를 모르는 자리(클라우드 등)는 번호 없는 줄만 */
export const sessionReceives = (rs: readonly Receive[], number: string | undefined): Receive[] => rs.filter((r) => !r.number || r.number === number);

/** 줄의 좁기: 번호 2 + 태그 1. 가장 좁은 줄이 이긴다 */
const narrowness = (r: Receive) => (r.number ? 2 : 0) + (r.tags?.length ? 1 : 0);

/**
 * 항목 하나의 깊이(순수): 그 선반의 이 세션 줄(sessionReceives를 지난 것) 가운데 항목에 맞는 가장 좁은 줄.
 * 맞는다: 태그가 있는 줄은 항목의 적용 조건과 겹칠 때만(세션 when은 보지 않는다, 좁은 쪽이 이긴다). 태그가 없는 줄은 항목에 적용 조건이 있고 세션 when이 있으면 그 when과 겹칠 때만.
 * 맞는 줄이 없으면 none. 같은 좁기의 맞는 줄이 다른 깊이를 주면 짐작하지 않고 실패한다
 */
export function depthOf(lines: readonly Receive[], itemTags: readonly string[], when?: ReadonlySet<string>): { ok: true; depth: ReceiveDepth; line?: Receive } | { ok: false; error: string } {
  const fits = lines.filter((l) => (l.tags?.length ? itemTags.some((t) => l.tags!.includes(t)) : !when || !itemTags.length || itemTags.some((t) => when.has(t))));
  if (!fits.length) return { ok: true, depth: "none" };
  const top = Math.max(...fits.map(narrowness));
  const best = fits.filter((l) => narrowness(l) === top);
  const depths = [...new Set(best.map((l) => l.depth))];
  if (depths.length > 1) return { ok: false, error: `같은 좁기의 받는 선반 줄이 다른 깊이(${depths.join(", ")})를 줘요: ${best.map((l) => receivesText([l])).join(" / ")}. 한 줄을 더 좁히거나 깊이를 맞춰요` };
  return { ok: true, depth: depths[0]!, line: best[0]! };
}

/** 키 바람 이름: 받는 선반의 .dna 읽기 */
export const SHELF_WANT = "받는 선반";

/**
 * 받는 선반의 .dna(순수, neuron project-key): 칸의 선반마다 그 .dna 하나. 문서 읽기는 그 아래 부분(규칙·맥락·메모리)까지라 선반 하나가 한 바람이다.
 * 칸이 틀렸거나 줄의 선반이 목록에 없거나 선반이 아니면 몸을 내지 않는다(빠진 채 받으면 키를 다시 받을 때 잃는다)
 */
export function receivedHomes(self: ProjectRecord, all: readonly ProjectRecord[], bundles: readonly Bundle[] = []): { ok: true; homes: string[] } | { ok: false; error: string } {
  if (self.receivesError) return { ok: false, error: `${self.name}의 "받는 선반" 칸을 읽지 못했어요(${self.receivesError}): 목록 주인(${PRODUCT})에게 고쳐 달라고 해요` };
  const homes: string[] = [];
  // 묶음의 선반도 받는 선반이다(번호와 상관없이 그 자리 키는 모두 읽는다, 자기 줄과 같이)
  const fromBundles: Receive[] = [];
  for (const u of self.bundles ?? []) {
    const b = bundles.find((x) => x.id === u.bundle);
    if (!b || b.error) return { ok: false, error: `${self.name}의 "받는 선반" 묶음 줄 ${u.bundle}는 ${b ? `칸이 틀렸어요(${b.error})` : "목록에 묶음으로 없어요"}: 목록 주인(${PRODUCT})에게 고쳐 달라고 해요` };
    fromBundles.push(...b.receives);
  }
  for (const id of [...new Set([...(self.receives ?? []), ...fromBundles].map((r) => r.shelf))]) {
    const s = all.find((p) => p.id === id);
    if (!s || s.kind !== "shelf") return { ok: false, error: `${self.name}의 "받는 선반" 줄 ${id}는 목록에 ${s ? "선반이 아니에요" : "없어요"}: 목록 주인(${PRODUCT})에게 그 줄을 빼 달라고 해요` };
    homes.push(s.home);
  }
  return { ok: true, homes };
}

/** 바라는 것에 받는 선반 읽기를 더한다(순수): 몸에 이미 있는 문서(받는 문서·neuron 몫 자리)를 다시 주면 어느 동작이 맞는지 몰라 실패한다 */
export function withShelfReads(wants: readonly KeyWant[], homes: readonly string[]): { ok: true; wants: KeyWant[] } | { ok: false; error: string } {
  const clash = homes.filter((h) => wants.some((w) => w.doc && w.ref === h));
  if (clash.length) return { ok: false, error: `받는 선반의 .dna ${clash.join(", ")}는 키 몸에 이미 있어요("받는 문서"나 ${PRODUCT} 몫 자리): 한쪽에서 빼요` };
  return { ok: true, wants: [...wants, ...homes.map((h): KeyWant => ({ ref: h, name: SHELF_WANT, can: ["read"], doc: true }))] };
}
