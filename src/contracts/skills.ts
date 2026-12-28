import { PRODUCT } from "./neuron-package";
/**
 * 스킬 선반의 계약(순수, 모양만): 에이전트가 역할에 맞는 스킬을 스스로 갖게, 스킬의 정본을 한 곳(neuron 꾸러미의 skills/)에 두고 제품이 받을 것을 선언한다.
 * 부탁: 조정 전화 대화 77e46da3fc27fd588733(2026-11-13, 허락 06:25Z). 배경: 한 소비 저장소의 remotion 스킬이 일터 하나에만 있어 다른 대화의 세션이 못 썼다.
 *
 * - 스킬 하나는 폴더 하나다: skills/<이름>/SKILL.md(열린 표준 agentskills.io/specification: 머리말의 name·description, 하네스는 이름과 한 줄만 싣고 본문은 쓸 때 읽는다)와 그 아래 파일들.
 *   "언제 쓰나"는 SKILL.md의 description 한 곳이다(선반 목록에 다시 적지 않는다).
 * - 선반 목록(skills/shelf.json)은 SKILL.md가 말하지 않는 것만 둔다: 주인(번호 하나)·라이선스·판·내용 지문, 바깥 것이면 출처(저장소·고정한 커밋·경로).
 *   판(rev)은 내용이 바뀔 때마다 올린다. 지문(hash, 폴더 파일들의 sha256)이 그것을 지킨다: 내용이 바뀌었는데 지문이 그대로면 선반 시험이 막는다(principle:meta.versioned).
 * - 세션은 선반에서만 받는다: 꾸러미에 실린 사본을 세울 때 하네스의 스킬 폴더에 둔다. 세션을 열 때 바깥(스킬 저장소)에서 새로 받지 않는다.
 * 형식(format): 칸을 더하기만 하면 판을 올리지 않고(읽는 쪽은 모르는 칸을 건너뛴다), 칸의 뜻을 바꾸거나 빼면 올린다
 * @intent principle:meta.one-source@3 principle:meta.versioned@2 principle:data.fail-loudly@1
 */

/** 선반 자리(꾸러미 루트 기준) */
export const SHELF_DIR = "skills";
export const SHELF_INDEX = `${SHELF_DIR}/shelf.json`;
export const SHELF_FORMAT = 1;
/** 스킬 폴더의 본문 파일(열린 표준) */
export const SKILL_FILE = "SKILL.md";

/** 바깥에서 들인 스킬의 출처: 저장소(github의 owner/repo)·고정한 커밋(40자)·그 저장소 안의 폴더(스킬이 아닌 원본 글을 neuron이 SKILL.md로 감쌌으면 그 파일), 있으면 바깥의 판 이름 */
export type ShelfSource = { repo: string; commit: string; path: string; version?: string };
/** 선반 목록의 한 칸(SKILL.md가 말하지 않는 것만) */
/** approval: 들이기·라이선스를 허락한 사람 글(전화 `<대화 id>#<차례>`). 돈·라이선스가 걸린 바깥 스킬은 사람이 정한다 */
/** omitted: 바깥 원본 폴더에서 싣지 않은 것(경로·glob)과 까닭. 원본과 견줄 때 빠진 것을 바뀜으로 잘못 읽지 않게 적는다 */
export type ShelfEntry = { owner: string; license: string; approval?: string; rev: number; hash: string; source?: ShelfSource; omitted?: { paths: readonly string[]; why: string } };
export type ShelfIndex = { format: number; skills: Readonly<Record<string, ShelfEntry>> };

/** 하네스에 둘 스킬 하나(하네스 중립): 이름과 폴더 안 파일들(폴더 기준 경로 → 글) */
export type ShelfSkill = { name: string; rev: number; files: readonly { path: string; text: string }[] };

/** 이름 모양(열린 표준): 소문자·숫자·하이픈, 64자까지, 하이픈으로 시작·끝나지 않고 두 번 잇지 않는다 */
export const SKILL_NAME = /^(?!-)(?!.*--)[a-z0-9-]{1,64}(?<!-)$/;
const NUMBER = /^[0-9a-f]{16}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const HASH = /^[0-9a-f]{64}$/;

/**
 * SKILL.md 머리말의 name·description(순수). 머리말이 없거나 칸이 없으면 빈 글.
 * 값이 여러 줄이어도 읽는다: 블록 표시(`>`·`|`, 뒤에 -·+·숫자)나 빈 값 뒤의 들여 쓴 줄, 한 줄 값 뒤에 들여 써 이어진 줄을 빈칸 하나로 잇는다
 * (바깥 스킬에 흔한 모양이라 `>` 한 글자로 읽히면 "언제 쓰나 없음" 검사를 지난다: 조정 검토 2026-11-13)
 */
export function skillHead(text: string): { name: string; description: string } {
  const lines = (/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "").split(/\r?\n/);
  const field = (k: string) => {
    const at = lines.findIndex((l) => new RegExp(`^${k}:(\\s|$)`).test(l));
    if (at < 0) return "";
    const first = lines[at]!.slice(k.length + 1).trim();
    const rest: string[] = [];
    for (const l of lines.slice(at + 1)) { if (/^\s+\S/.test(l) || (rest.length && !l.trim())) rest.push(l.trim()); else break; }
    const block = /^[>|][+-]?\d*$/.test(first);
    const parts = block || !first ? rest : [first, ...rest];
    return parts.filter(Boolean).join(" ").trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  };
  return { name: field("name"), description: field("description") };
}

/** 선반 목록 글 → 목록(순수). 못 읽으면 까닭 */
export function parseShelf(text: string | null): { ok: true; index: ShelfIndex } | { ok: false; error: string } {
  if (text === null) return { ok: false, error: `선반 목록 ${SHELF_INDEX}이 꾸러미에 없어요` };
  let j: unknown;
  try { j = JSON.parse(text); } catch (e) { return { ok: false, error: `선반 목록 ${SHELF_INDEX}을 읽지 못했어요: ${(e as Error).message}` }; }
  const o = j as Partial<ShelfIndex>;
  if (o?.format !== SHELF_FORMAT || typeof o.skills !== "object" || o.skills === null) return { ok: false, error: `선반 목록 ${SHELF_INDEX}의 모양이 달라요(format ${SHELF_FORMAT}과 skills가 있어야 해요)` };
  return { ok: true, index: o as ShelfIndex };
}

/**
 * 선반의 문제(순수): 목록과 폴더가 짝이 맞나, 칸이 다 있나, 이름이 SKILL.md와 같나, 바깥 것은 커밋으로 고정했나, 주인이 제품 표의 번호인가.
 * dirs: 선반 폴더 이름 → 그 폴더의 SKILL.md 글(없으면 null). owners: 제품 표에 있는 주인 번호들. 지문이 내용과 맞는지는 꾸러미를 읽는 시험이 본다(해시는 순수 층 밖)
 * @intent principle:code.decisive-checks@1
 */
export function shelfProblems(index: ShelfIndex, dirs: Readonly<Record<string, string | null>>, owners: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const name of Object.keys(dirs)) if (!index.skills[name]) out.push(`선반 폴더 ${SHELF_DIR}/${name}이 목록 ${SHELF_INDEX}에 없어요: 주인·라이선스·판을 적어요`);
  for (const [name, e] of Object.entries(index.skills)) {
    const at = `선반 스킬 ${name}`;
    if (!SKILL_NAME.test(name)) out.push(`${at}: 이름은 소문자·숫자·하이픈 64자까지예요(열린 표준)`);
    const body = dirs[name];
    if (body === undefined || body === null) { out.push(`${at}: ${SHELF_DIR}/${name}/${SKILL_FILE}이 없어요`); continue; }
    const head = skillHead(body);
    if (head.name !== name) out.push(`${at}: ${SKILL_FILE}의 name(${head.name || "없음"})이 폴더 이름과 달라요`);
    if (!head.description) out.push(`${at}: ${SKILL_FILE}에 description(언제 쓰나)이 없어요`);
    if (!NUMBER.test(e.owner ?? "")) out.push(`${at}: 주인(owner)은 번호 하나(16자)예요`);
    else if (!owners.has(e.owner)) out.push(`${at}: 주인 ${e.owner}이 제품 표의 주인이 아니에요`);
    if (!e.license?.trim()) out.push(`${at}: 라이선스(license)가 없어요`);
    if (e.approval !== undefined && !/^[0-9a-f]{20}#\d+$/.test(e.approval)) out.push(`${at}: 허락(approval)은 전화 \`<대화 id 20자>#<차례>\`예요`);
    if (!(Number.isInteger(e.rev) && e.rev >= 1)) out.push(`${at}: 판(rev)은 1부터의 정수예요`);
    if (!HASH.test(e.hash ?? "")) out.push(`${at}: 지문(hash)은 sha256 64자예요`);
    if (e.omitted && (!e.omitted.paths?.length || !e.omitted.why?.trim())) out.push(`${at}: 싣지 않은 것(omitted)은 경로(paths)와 까닭(why)이 함께 있어요`);
    if (e.source) {
      if (!/^[\w.-]+\/[\w.-]+$/.test(e.source.repo ?? "")) out.push(`${at}: 출처 repo는 owner/repo예요`);
      if (!COMMIT.test(e.source.commit ?? "")) out.push(`${at}: 바깥 스킬은 커밋(40자)으로 고정해요(가지 이름은 판이 아니에요)`);
      if (!e.source.path?.trim()) out.push(`${at}: 출처 path(그 저장소 안의 폴더나 파일)가 없어요`);
    }
  }
  return out;
}

/** 선언한 스킬 중 선반에 없는 것(순수): 조용히 빼지 않고 알린다(principle:data.fail-loudly) */
export function missingSkills(declared: readonly string[], index: ShelfIndex): string[] {
  return declared.filter((n) => !index.skills[n]);
}

/** 사람이 읽는 선반 목록 한 줄씩(순수): `neuron skills`가 보여 준다 */
export function renderShelf(index: ShelfIndex, heads: Readonly<Record<string, { description: string }>>): string {
  const names = Object.keys(index.skills).sort();
  if (!names.length) return "선반에 스킬이 없어요";
  return names.map((n) => {
    const e = index.skills[n]!;
    const from = e.source ? `${e.source.repo}@${e.source.commit.slice(0, 7)}${e.source.version ? ` (${e.source.version})` : ""}` : `${PRODUCT} 선반`;
    return `${n} · 판 ${e.rev} · 주인 ${e.owner} · ${e.license}${e.approval ? ` · 허락 ${e.approval}` : ""} · ${from}${e.omitted ? `\n  싣지 않음: ${e.omitted.paths.join(", ")} (${e.omitted.why})` : ""}\n  ${heads[n]?.description ?? ""}`;
  }).join("\n");
}

/**
 * 후보 목록(skills/candidates.json): 선반 돌보기 루틴(깨움 dna-skills-shelf)이 찾은, 아직 싣지 않은 바깥 스킬과 싣지 않기로 한 것.
 * 실은 것은 선반 목록이 정본이라 여기 두지 않는다(실으면 이 줄을 지운다). 싣지 않은 것은 까닭과 함께 남겨 다음 돌보기가 다시 올리지 않는다.
 * 쓰는 제품 주인은 어느 저장소에서든 `neuron skills`로 본다. 부탁: 조정 전화 대화 3a48518d69fa5f5be7bd 차례 4("최신 스킬 등 오픈소스 등 주기적으로 리서치해서 선반 관리하는 장치")
 */
export const CANDIDATES_INDEX = `${SHELF_DIR}/candidates.json`;
export const CANDIDATES_FORMAT = 1;
export const CANDIDATE_STATES = ["candidate", "rejected"] as const;
/** 후보 한 줄: 출처(커밋 고정)·라이선스·누가 쓸지(주인 번호들)·상태·처음 본 날·까닭(무엇이고 왜 후보인가, 싣지 않으면 왜) */
export type Candidate = { source: ShelfSource; license: string; for: readonly string[]; state: (typeof CANDIDATE_STATES)[number]; seen: string; why: string };
export type CandidatesIndex = { format: number; candidates: Readonly<Record<string, Candidate>> };

/** 후보 목록 글 → 목록(순수). 파일이 없으면 빈 목록 */
export function parseCandidates(text: string | null): { ok: true; index: CandidatesIndex } | { ok: false; error: string } {
  if (text === null) return { ok: true, index: { format: CANDIDATES_FORMAT, candidates: {} } };
  let j: unknown;
  try { j = JSON.parse(text); } catch (e) { return { ok: false, error: `후보 목록 ${CANDIDATES_INDEX}을 읽지 못했어요: ${(e as Error).message}` }; }
  const o = j as Partial<CandidatesIndex>;
  if (o?.format !== CANDIDATES_FORMAT || typeof o.candidates !== "object" || o.candidates === null) return { ok: false, error: `후보 목록 ${CANDIDATES_INDEX}의 모양이 달라요(format ${CANDIDATES_FORMAT}과 candidates가 있어야 해요)` };
  return { ok: true, index: o as CandidatesIndex };
}

/** 후보 목록의 문제(순수): 칸이 다 있나, 출처를 커밋으로 고정했나, 누가 쓸지가 제품 표의 번호인가, 이미 선반에 있지 않나 */
export function candidateProblems(c: CandidatesIndex, shelf: ShelfIndex, owners: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const [name, e] of Object.entries(c.candidates)) {
    const at = `후보 ${name}`;
    if (!SKILL_NAME.test(name)) out.push(`${at}: 이름은 소문자·숫자·하이픈 64자까지예요(열린 표준)`);
    if (shelf.skills[name]) out.push(`${at}: 이미 선반에 있어요(실었으면 후보 줄을 지워요)`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(e.source?.repo ?? "")) out.push(`${at}: 출처 repo는 owner/repo예요`);
    if (!COMMIT.test(e.source?.commit ?? "")) out.push(`${at}: 출처는 커밋(40자)으로 고정해요`);
    if (!e.source?.path?.trim()) out.push(`${at}: 출처 path가 없어요`);
    if (!e.license?.trim()) out.push(`${at}: 라이선스(license)가 없어요(모르면 "모름"이라 적고 관문에서 봐요)`);
    if (!Array.isArray(e.for)) out.push(`${at}: 누가 쓸지(for)는 주인 번호 목록이에요(아직 없으면 빈 목록)`);
    else for (const n of e.for) if (!owners.has(n)) out.push(`${at}: 쓸 주인 ${n}이 제품 표의 주인이 아니에요`);
    if (!(CANDIDATE_STATES as readonly string[]).includes(e.state)) out.push(`${at}: 상태(state)는 ${CANDIDATE_STATES.join("·")}예요(실은 것은 선반 목록이 정본이라 후보에서 지워요)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.seen ?? "")) out.push(`${at}: 처음 본 날(seen)은 YYYY-MM-DD예요`);
    if (!e.why?.trim()) out.push(`${at}: 까닭(why)이 없어요`);
  }
  return out;
}

/** 사람이 읽는 후보 목록(순수): `neuron skills`가 선반 아래에 보여 준다 */
export function renderCandidates(c: CandidatesIndex): string {
  const names = Object.keys(c.candidates).sort();
  if (!names.length) return "후보: 없어요";
  const line = (n: string) => { const e = c.candidates[n]!; return `${n} · ${e.license} · ${e.source.repo}@${e.source.commit.slice(0, 7)} ${e.source.path} · 쓸 주인 ${e.for.join(", ") || "아직 없음"} · ${e.seen}\n  ${e.why}`; };
  const of = (s: Candidate["state"]) => names.filter((n) => c.candidates[n]!.state === s);
  return [`후보(${CANDIDATES_INDEX}):`, ...of("candidate").map(line), ...(of("rejected").length ? ["싣지 않기로 한 것:", ...of("rejected").map(line)] : [])].join("\n");
}

/** 원본에서 바뀐 파일 가운데 그 스킬의 경로(폴더면 그 아래, 파일이면 그 파일)에 든 것(순수) */
export function filesUnder(path: string, files: readonly string[]): string[] {
  const p = path.replace(/^\.?\/+|\/+$/g, "");
  return p === "" || p === "." ? [...files] : files.filter((f) => f === p || f.startsWith(`${p}/`));
}

/** 바깥 스킬 하나의 원본 견주기 결과: 고정 커밋 → 원본 기본 가지 머리 사이에 그 경로에서 바뀐 파일 */
export type UpstreamResult = { name: string; repo: string; commit: string } & ({ ok: true; head: string; changed: readonly string[]; truncated: boolean } | { ok: false; error: string });

/**
 * 원본 견주기 하나의 판정(순수, 한 곳): 바뀜·그대로·모름(비교가 잘렸는데 이 경로에 든 파일이 안 보임)·못 봄.
 * 잘린 비교에서 이 경로가 안 보인다고 "그대로"로 세면, 잘린 뒤쪽의 바뀜을 조용히 놓친다(principle:data.fail-loudly)
 * @intent principle:data.fail-loudly@1
 */
export type UpstreamVerdict = "changed" | "same" | "unknown" | "failed";
export function upstreamVerdict(r: UpstreamResult): UpstreamVerdict {
  if (!r.ok) return "failed";
  if (r.changed.length) return "changed";
  return r.truncated ? "unknown" : "same";
}

/** 사람이 읽는 원본 견주기(순수): 바뀐 것을 먼저 */
export function renderUpstream(rs: readonly UpstreamResult[]): string {
  if (!rs.length) return "바깥에서 들인 스킬이 없어요";
  const of = (v: UpstreamVerdict) => rs.filter((r) => upstreamVerdict(r) === v);
  const [changed, same, unknown, failed] = [of("changed"), of("same"), of("unknown"), of("failed")];
  const short = (s: string) => s.slice(0, 7);
  return [
    `원본이 바뀐 것 ${changed.length}개 · 그대로 ${same.length}개 · 모르는 것 ${unknown.length}개 · 못 본 것 ${failed.length}개`,
    ...changed.map((r) => r.ok ? `- ${r.name}: ${r.repo} ${short(r.commit)} → ${short(r.head)}에서 ${r.changed.length}개 파일이 바뀌었어요${r.truncated ? "(비교가 잘려 더 있을 수 있어요)" : ""}: ${r.changed.slice(0, 5).join(", ")}${r.changed.length > 5 ? " …" : ""}` : ""),
    ...unknown.map((r) => r.ok ? `- ${r.name}: ${r.repo} ${short(r.commit)} → ${short(r.head)} 비교가 잘려 이 경로가 바뀌었는지 몰라요: 원본에서 직접 견줘요` : ""),
    ...failed.map((r) => r.ok ? "" : `- ${r.name}: ${r.repo}를 보지 못했어요: ${r.error}`),
    ...(same.length ? [`그대로: ${same.map((r) => r.name).join(", ")}`] : []),
  ].join("\n");
}
