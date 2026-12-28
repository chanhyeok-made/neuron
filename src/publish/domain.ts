/**
 * 공개 저장소에 넣기의 판정(순수): 대상 가지의 머리와 넣을 맨 위 항목으로 무엇을 할지 고르고, 넣는 커밋의 글을 짓는다.
 * 넣는 쪽은 꺼내는 법을 모른다: 저장소마다 제 공개 트리를 폴더로 꺼내고 제 검사를 통과한 뒤 이 걸음을 부른다(docs/publish.md).
 * 원본 여럿이 한 대상의 폴더를 나눠 맡는다(이름 있는 원본): 원본마다 맡는 맨 위 길(`.`은 남이 맡지 않은 나머지)을 인자로 주고,
 * 커밋 꼬리에 원본마다 세 줄(Source-Commit·Source-Tree·Source-Paths)을 두며 남의 줄은 머리에서 그대로 옮긴다. 판정은 늘 머리 하나만 읽는다.
 * - 대상 가지가 없으면 부모 없는 첫 커밋(옛 역사를 싣지 않는다).
 * - 있으면 그 머리를 부모로 이어 쌓는다(다시 쓰지 않는다). 남의 길은 머리의 것을 그대로 두고 내 길만 갈아 끼운다.
 * - 머리가 이 걸음이 넣은 커밋이 아니면(꼬리가 없다) 거절. 내 길만 모은 트리가 내 꼬리의 트리와 다르면 내 길이 손으로 바뀐 것이라 거절(남의 길은 보지 않는다).
 * - 내 길의 트리가 머리의 것과 같으면 커밋하지 않는다.
 * - 머리의 내 원본(Source-Commit)이 이번 원본의 조상이 아니면 거절: 늦게 돈 옛 판이 새 판 위에 옛 트리를 되밀지 않게(원본 저장소에 그 커밋이 없으면 알 수 없어 멈춘다)
 * - 내 길이 남의 길과 겹치거나, 꺼낸 폴더에 맡지 않은 길이 있으면 실패(부른 쪽의 잘못이라 다시 해도 같다).
 * 커밋 글은 부른 쪽이 준 제목과 꼬리뿐이다: 원본 커밋 글은 싣지 않는다(사람 이름·번호·대화가 샌다)
 * 이름 없이 부르면 옛 꼴(원본 하나가 대상 전부를 맡고 꼬리는 Source-Commit·Public-Tree 두 줄)이다: 같은 판정의 원본 하나짜리로 돈다
 * @until 2027-01-31 이름 없는 옛 꼴(LEGACY, 꼬리 Public-Tree): 부르는 곳이 모두 --source-name을 주면 걷는다. 2026-12-31에서 미룬 까닭: 우리 공개 워크플로(publish.yml)가 공개 이름(저장소 변수 PUBLIC_NAME)이 없으면 이 꼴로 부르고, 그 이름은 아직 정해지지 않았다
 * @intent principle:data.fail-loudly@1 principle:code.pure-largest@1 principle:meta.one-source@3
 */

/** 넣은 커밋의 꼬리: 원본마다 어느 커밋에서 나왔나, 그 원본의 길만 모은 트리, 맡는 길 */
export const SOURCE_TRAILER = "Source-Commit";
export const SOURCE_TREE_TRAILER = "Source-Tree";
export const SOURCE_PATHS_TRAILER = "Source-Paths";
/** 옛 꼴(이름 없는 원본 하나)의 넣은 트리 */
export const TREE_TRAILER = "Public-Tree";
/** 남이 맡지 않은 나머지 맨 위 것 */
export const REST = ".";

/** 트리의 맨 위 항목 하나(git ls-tree 한 줄) */
export type Entry = { readonly mode: string; readonly type: string; readonly sha: string; readonly name: string };

/** 대상 가지의 머리(없으면 none) */
export type TargetHead = { readonly none: true } | { readonly sha: string; readonly tree: string; readonly message: string; readonly entries: readonly Entry[] };

/** 꼬리에 적힌 원본 하나. 옛 꼴은 이름이 null이고 길은 나머지 하나다 */
export type SourceLine = { readonly name: string | null; readonly commit: string; readonly tree: string; readonly paths: readonly string[] };

/** 넣는 쪽: 원본 이름(null이면 옛 꼴), 맡는 길, 꺼낸 폴더의 맨 위 항목, 원본 커밋 */
export type Mine = { readonly name: string | null; readonly own: readonly string[]; readonly entries: readonly Entry[]; readonly source: string };

export type PublishPlan =
  | { readonly kind: "first" | "next"; readonly parent: string | null; readonly entries: readonly Entry[]; readonly lines: readonly SourceLine[] }
  | { readonly kind: "same"; readonly head: string }
  | { readonly kind: "refuse"; readonly why: string }
  | { readonly kind: "fail"; readonly why: string }
  | { readonly kind: "unknown"; readonly why: string };

/** 원본 저장소에서 본 조상 관계: older가 newer의 조상(같은 커밋 포함)인가, 원본 저장소에 없어 모르나 */
export type Ancestry = (older: string, newer: string) => boolean | "unknown";
/** 맨 위 항목들로 지은 트리의 sha */
export type TreeOf = (entries: readonly Entry[]) => string;

/** 커밋 글 끝 문단의 `이름: 값` 꼬리(같은 이름이 여럿일 수 있어 차례대로) */
export function trailerLinesOf(message: string): Array<[string, string]> {
  const paras = message.trim().split(/\n\s*\n/);
  const last = paras.length > 1 ? paras[paras.length - 1]! : "";
  return last.split("\n").flatMap((l): Array<[string, string]> => { const m = /^([A-Za-z][A-Za-z0-9-]*):\s*(.+)$/.exec(l.trim()); return m ? [[m[1]!, m[2]!.trim()]] : []; });
}

/** 꼬리 하나씩(같은 이름이면 마지막 것): 옛 꼴을 읽을 때 */
export function trailersOf(message: string): Record<string, string> {
  return Object.fromEntries(trailerLinesOf(message));
}

const SHA = /^[0-9a-f]{40}$/;
/** 원본 이름: 공개 꼬리에 실리니 짧은 소문자 이름만 */
export const SOURCE_NAME = /^[a-z0-9][a-z0-9._-]{0,39}$/;

/** 머리의 꼬리를 원본 줄로 읽는다. 넣은 커밋이 아니면(꼬리가 없거나 깨졌다) 까닭 */
export function sourcesOf(message: string): { readonly lines: readonly SourceLine[]; readonly legacy: boolean } | { readonly why: string } {
  const all = trailerLinesOf(message);
  const t = Object.fromEntries(all);
  if (t[TREE_TRAILER] !== undefined) {
    const commit = t[SOURCE_TRAILER];
    if (!commit || !SHA.test(commit) || !SHA.test(t[TREE_TRAILER]!)) return { why: `옛 꼴 꼬리(${SOURCE_TRAILER}·${TREE_TRAILER})가 깨졌어요` };
    return { lines: [{ name: null, commit, tree: t[TREE_TRAILER]!, paths: [REST] }], legacy: true };
  }
  const by = new Map<string, { commit?: string; tree?: string; paths?: string[] }>();
  for (const [k, v] of all) {
    if (k !== SOURCE_TRAILER && k !== SOURCE_TREE_TRAILER && k !== SOURCE_PATHS_TRAILER) continue;
    const m = /^(\S+) (\S+)$/.exec(v);
    if (!m || !SOURCE_NAME.test(m[1]!)) return { why: `꼬리 줄 \`${k}: ${v}\`이 \`${k}: <원본> <값>\` 꼴이 아니에요` };
    const s = by.get(m[1]!) ?? {};
    if (k === SOURCE_TRAILER) s.commit = m[2]!;
    else if (k === SOURCE_TREE_TRAILER) s.tree = m[2]!;
    else s.paths = m[2]!.split(",");
    by.set(m[1]!, s);
  }
  if (by.size === 0) return { why: `꼬리(${SOURCE_TRAILER}·${SOURCE_TREE_TRAILER}·${SOURCE_PATHS_TRAILER})가 없어요` };
  const lines: SourceLine[] = [];
  for (const [name, s] of by) {
    if (!s.commit || !SHA.test(s.commit) || !s.tree || !SHA.test(s.tree) || !s.paths || ownProblem(s.paths)) return { why: `원본 ${name}의 꼬리 세 줄이 모두 있지 않거나 깨졌어요` };
    lines.push({ name, commit: s.commit, tree: s.tree, paths: s.paths });
  }
  return { lines, legacy: false };
}

/**
 * 맡는 길 하나의 글자: 꼬리 줄(`Source-Paths: <원본> <길,…>`)이 빈칸과 쉼표로 나뉘니, 쓰는 쪽도 그 둘이 없는 글자만 받는다.
 * 넣을 때와 머리를 읽을 때가 이 한 판정을 써서, 넣을 수 있는 길은 늘 다시 읽힌다(빈칸 든 길을 넣은 뒤 다음 넣기가 「손으로 바뀜」으로 막히던 구멍)
 */
const OWN_PATH = /^[A-Za-z0-9._@+-]+$/;

/** 맡는 길 목록의 잘못(맨 위 이름이나 `.`만, 겹치지 않게). 없으면 null */
export function ownProblem(own: readonly string[]): string | null {
  if (own.length === 0) return "맡는 길이 비었어요";
  for (const p of own) if (p !== REST && (!OWN_PATH.test(p) || p === ".." || p === ".git")) return `맡는 길 ${JSON.stringify(p)}는 맨 위 이름 하나나 \`.\`이어야 해요(영문·숫자·.·_·@·+·-만, 빈칸·쉼표·/ 없이. 예: dna, app,web,.)`;
  if (new Set(own).size !== own.length) return `맡는 길이 겹쳐요: ${own.join(",")}`;
  return null;
}

/** 원본 줄들에서 이름 있는 길의 주인과 나머지의 주인 */
function owners(lines: readonly SourceLine[]): { named: Map<string, string | null>; rest: SourceLine | undefined } {
  const named = new Map<string, string | null>();
  for (const l of lines) for (const p of l.paths) if (p !== REST) named.set(p, l.name);
  return { named, rest: lines.find((l) => l.paths.includes(REST)) };
}

/** 그 원본이 머리에서 맡은 맨 위 항목: 이름 있는 길 + (나머지를 맡으면) 남의 이름 있는 길이 아닌 모든 것 */
function entriesOwned(entries: readonly Entry[], line: SourceLine, lines: readonly SourceLine[]): Entry[] {
  const others = new Set(lines.filter((l) => l.name !== line.name).flatMap((l) => l.paths.filter((p) => p !== REST)));
  const rest = line.paths.includes(REST);
  return entries.filter((e) => line.paths.includes(e.name) || (rest && !others.has(e.name)));
}

const byName = (a: Entry, b: Entry) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const who = (name: string | null) => name ?? "(이름 없는 원본)";

export function planPublish(head: TargetHead, mine: Mine, ancestry: Ancestry, treeOf: TreeOf): PublishPlan {
  const bad = ownProblem(mine.own);
  if (bad) return { kind: "fail", why: bad };
  if (mine.name === null && (mine.own.length !== 1 || mine.own[0] !== REST)) return { kind: "fail", why: "맡는 길(--own)을 주려면 원본 이름(--source-name)도 줘요" };
  // 꺼낸 폴더는 공개 저장소와 같은 모양으로 맡는 길만 담는다
  const ownsRest = mine.own.includes(REST);
  if (!ownsRest) {
    const stray = mine.entries.filter((e) => !mine.own.includes(e.name)).map((e) => e.name);
    if (stray.length) return { kind: "fail", why: `꺼낸 폴더에 맡지 않은 길이 있어요: ${stray.join(", ")}(맡는 길 ${mine.own.join(",")})` };
  }
  const missing = mine.own.filter((p) => p !== REST && !mine.entries.some((e) => e.name === p));
  if (missing.length) return { kind: "fail", why: `맡는 길이 꺼낸 폴더에 없어요: ${missing.join(", ")}` };
  const myLine = (): SourceLine => ({ name: mine.name, commit: mine.source, tree: treeOf(mine.entries), paths: [...mine.own].sort() });

  if ("none" in head) return { kind: "first", parent: null, entries: [...mine.entries].sort(byName), lines: [myLine()] };

  const read = sourcesOf(head.message);
  if ("why" in read) return { kind: "refuse", why: `대상 머리 ${head.sha.slice(0, 12)}는 이 걸음이 넣은 커밋이 아니에요(${read.why}): 공개 쪽이 손으로 바뀌었어요. 덮어쓰지 않아요` };
  if (read.legacy !== (mine.name === null)) return { kind: "fail", why: read.legacy ? "대상은 옛 꼴(이름 없는 원본 하나)로 넣은 저장소예요: 이름 있는 원본은 새 대상에 넣어요" : "대상은 원본 이름으로 나눠 넣는 저장소예요: --source-name과 --own을 줘요" };
  const prev = read.lines.find((l) => l.name === mine.name);
  const others = read.lines.filter((l) => l.name !== mine.name);
  const o = owners(others);
  // 겹침: 남의 이름 있는 길, 나머지 둘, 나머지를 맡으면 꺼낸 폴더에 남의 길
  const clash = mine.own.filter((p) => p !== REST && o.named.has(p));
  if (clash.length) return { kind: "fail", why: `맡는 길이 남의 길과 겹쳐요: ${clash.map((p) => `${p}(${who(o.named.get(p)!)})`).join(", ")}` };
  if (ownsRest && o.rest) return { kind: "fail", why: `나머지(\`.\`)는 이미 ${who(o.rest.name)}가 맡아요` };
  if (ownsRest) {
    const theirs = mine.entries.filter((e) => o.named.has(e.name)).map((e) => `${e.name}(${who(o.named.get(e.name)!)})`);
    if (theirs.length) return { kind: "fail", why: `꺼낸 폴더에 남이 맡는 길이 있어요: ${theirs.join(", ")}` };
  }

  // 머리에서 지금 내 것: 꼬리의 내 줄이 맡던 길(처음 들면 없다)
  const held = prev ? entriesOwned(head.entries, prev, read.lines) : [];
  if (prev && treeOf(held) !== prev.tree) return { kind: "refuse", why: `대상 머리 ${head.sha.slice(0, 12)}에서 ${who(mine.name)}의 길(${prev.paths.join(",")})이 넣은 트리(${prev.tree.slice(0, 12)})와 달라요: 공개 쪽이 손으로 바뀌었어요. 덮어쓰지 않아요` };
  // 처음 맡는 이름 있는 길이 머리에 이미 있으면 남의 나머지에 든 것이다
  const taken = mine.own.filter((p) => p !== REST && !prev?.paths.includes(p) && head.entries.some((e) => e.name === p));
  if (taken.length) return { kind: "fail", why: `맡으려는 길이 이미 ${who(o.rest?.name ?? null)}의 나머지에 있어요: ${taken.join(", ")}(그 원본이 먼저 빼야 해요)` };

  const line = myLine();
  if (prev && line.tree === prev.tree && line.paths.join(",") === [...prev.paths].sort().join(",")) return { kind: "same", head: head.sha };
  if (prev) {
    const a = ancestry(prev.commit, mine.source);
    if (a === "unknown") return { kind: "unknown", why: `대상 머리가 넣은 원본 ${prev.commit.slice(0, 12)}를 원본 저장소에서 찾지 못해 이번 원본 ${mine.source.slice(0, 12)}보다 앞인지 몰라요(얕게 받은 저장소면 역사째 받아요)` };
    if (!a) return { kind: "refuse", why: `대상 머리가 넣은 원본 ${prev.commit.slice(0, 12)}가 이번 원본 ${mine.source.slice(0, 12)}의 조상이 아니에요: 옛 판이 새 판 위에 되밀거나 갈라진 원본이에요. 덮어쓰지 않아요` };
  }
  const heldNames = new Set(held.map((e) => e.name));
  const kept = head.entries.filter((e) => !heldNames.has(e.name));
  const lines = [...others, line].sort((a, b) => who(a.name).localeCompare(who(b.name)));
  return { kind: "next", parent: head.sha, entries: [...kept, ...mine.entries].sort(byName), lines };
}

/** 넣는 커밋의 글: 제목 한 줄과 꼬리(옛 꼴은 두 줄, 이름 있는 원본은 원본마다 세 줄) */
export function publishMessage(title: string, lines: readonly SourceLine[], tree: string): string {
  const legacy = lines.length === 1 && lines[0]!.name === null;
  const tail = legacy
    ? [`${SOURCE_TRAILER}: ${lines[0]!.commit}`, `${TREE_TRAILER}: ${tree}`]
    : lines.flatMap((l) => [`${SOURCE_TRAILER}: ${l.name} ${l.commit}`, `${SOURCE_TREE_TRAILER}: ${l.name} ${l.tree}`, `${SOURCE_PATHS_TRAILER}: ${l.name} ${l.paths.join(",")}`]);
  return `${title.trim()}\n\n${tail.join("\n")}\n`;
}

/** 넣는 이의 이름·메일(`이름 <메일>`): 이 기계의 git 이름을 쓰지 않으려고 부른 쪽이 꼭 준다 */
export function identityOf(text: string | undefined): { name: string; email: string } | { error: string } {
  const m = /^\s*([^<>]*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(text ?? "");
  if (!m || !m[1]) return { error: `넣는 이를 \`이름 <메일>\` 꼴로 줘요(받은 것: ${text === undefined ? "없음" : JSON.stringify(text)}). 이 기계의 git 이름은 쓰지 않아요(공개 커밋에 사람 이름이 새요)` };
  return { name: m[1], email: m[2]! };
}
