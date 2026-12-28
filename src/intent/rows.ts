/**
 * 의도를 데이터베이스 문서의 행으로 둘 때(원천 문서 칸): 행 하나가 의도 하나, 칸이 id·종류·판·관계다.
 * 스키마는 neuron이 선언하고 원천은 칸 제약(필수·고유·줄지 않음)으로 쓰는 순간 막는다. 원천은 neuron을 모른다.
 * 행은 지금 사본과 같은 Markdown(format.ts 모양)으로 그려, 그 뒤(사본·지시·검사·impact)는 글 원천과 같은 길 하나로 간다
 * @intent rule:neuron.versions@1 rule:neuron.checks-guard@1
 */
import { INTENT_ATTRS, INTENT_KINDS, INTENT_RELATIONS, OLD_ID_PREFIXES, type IntentAttr, type IntentAttrs, type IntentKind, type IntentRelation } from "./vocabulary";

/** 의도 데이터베이스의 칸 이름(사람이 원천에서 보는 이름. 관계 칸 이름은 관계 머리말 그대로) */
export const INTENT_FIELDS = { id: "id", kind: "종류", rev: "판" } as const;

export type FieldSpec = { name: string; type: "text" | "number" | "select" | "relation"; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: readonly string[] };
/** 의도 데이터베이스가 가져야 할 칸. 관계는 다른 의도 행을 가리키고, 의도가 아닌 것(모델 칸)이나 아직 글 원천에 있는 의도를 가리키는 관계는 글 칸(주소를 `로 감싸 적는다) */
export const INTENT_SCHEMA: readonly FieldSpec[] = [
  { name: INTENT_FIELDS.id, type: "text", required: true, unique: true },
  { name: INTENT_FIELDS.kind, type: "select", required: true, options: Object.values(INTENT_KINDS) },
  { name: INTENT_FIELDS.rev, type: "number", required: true, noDecrease: true },
  ...(Object.entries(INTENT_RELATIONS) as [IntentRelation, (typeof INTENT_RELATIONS)[IntentRelation]][]).map(([name, r]) => ({ name, type: Object.hasOwn(INTENT_KINDS, r.to) ? "relation" as const : "text" as const })),
  // 속성 칸은 모두 고를 수 있다(없으면 예전 데이터베이스 그대로): 어디에·언제 싣나
  ...(Object.entries(INTENT_ATTRS) as [IntentAttr, (typeof INTENT_ATTRS)[IntentAttr]][]).map(([name, a]): FieldSpec => (a.options ? { name, type: "select", options: a.options } : { name, type: "text" })),
];

/** 행 하나(어댑터가 읽은 모양): 칸 이름 → 값. 선택은 선택지 이름, 관계는 가리킨 행과 그 행의 값(한 겹) */
export type RowLike = { title: string; body: string; values: Readonly<Record<string, string | number | readonly RelatedRow[]>> };
/** 관계가 가리킨 행 하나(한 겹): 못 읽었으면 values가 비고 unread에 까닭(cause network면 원천이 늦음, 아니면 키가 그 문서를 못 봄) */
type RelatedRow = { id?: string; values: Readonly<Record<string, unknown>>; unread?: { error: string; cause?: string } };

/** 가리킨 행을 못 읽은 까닭(사람이 읽는 말): 키 범위와 원천이 늦은 것을 가른다. 까닭을 모르면(예전 사본) 모른다고 쓴다 */
export function unreadSay(t: RelatedRow): string {
  const at = t.id ? `(${t.id})` : "";
  if (t.unread?.cause === "network") return `가리킨 행${at}을 원천이 늦거나 끊겨 읽지 못했어요(${t.unread.error}): 다시 돌리면 읽힐 수 있어요`;
  if (t.unread) return `가리킨 행${at}을 이 키로 볼 수 없어요(${t.unread.error}): 가리킨 의도가 이 키가 받은 문서 밖에 있어요`;
  return `가리킨 행${at}을 읽지 못했어요(까닭 모름, 키가 그 문서를 보는지 봐요)`;
}
export type RowIntent = { id: string; kind: IntentKind; title: string; rev: number; text: string; links: { relation: IntentRelation; to: string }[]; attrs?: IntentAttrs; stray?: IntentRelation[] };

const oneLine = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).join(" ");
/** 속성 줄(없으면 없다). 관계 줄과 같은 모양이라 parseIntents가 되읽는다 */
const attrLines = (x: RowIntent, indent = "") => (Object.keys(INTENT_ATTRS) as IntentAttr[]).flatMap((a) => (x.attrs?.[a] ? [`${indent}- ${a}: ${x.attrs[a]}`] : []));

const KIND_OF = Object.fromEntries((Object.entries(INTENT_KINDS) as [IntentKind, string][]).flatMap(([k, label]) => [[k, k], [label, k]])) as Record<string, IntentKind>;

/** 행 → 의도. 모양이 틀린 행은 problems로(쓰는 순간 원천이 막지만, 칸 제약을 끈 데이터베이스도 있다) */
export function intentsOfRows(rows: readonly RowLike[]): { intents: RowIntent[]; problems: string[]; unread: Set<string> } {
  const intents: RowIntent[] = [];
  const problems: string[] = [];
  /** 관계가 가리킨 행을 읽지 못한(키가 그 문서를 못 본) 의도: 관계를 모른다 */
  const unread = new Set<string>();
  for (const r of rows) {
    const id = r.values[INTENT_FIELDS.id], kind = Object.hasOwn(KIND_OF, String(r.values[INTENT_FIELDS.kind] ?? "")) ? KIND_OF[String(r.values[INTENT_FIELDS.kind] ?? "")] : undefined, rev = r.values[INTENT_FIELDS.rev];
    if (typeof id !== "string" || !kind || typeof rev !== "number") { problems.push(`행 "${r.title}": id·종류·판이 비었거나 모양이 달라요`); continue; }
    if (![kind, ...OLD_ID_PREFIXES].some((p) => id.startsWith(`${p}:`))) problems.push(`행 "${r.title}": id ${id}가 종류 ${kind}로 시작하지 않아요`);
    const links: RowIntent["links"] = [];
    const stray: IntentRelation[] = [];
    for (const relation of Object.keys(INTENT_RELATIONS) as IntentRelation[]) {
      const v = r.values[relation];
      if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
      // 이 종류가 쓰지 않는 관계: 의도에는 넣지 않고(뜻이 없다) 떼야 할 칸으로 남긴다. 고치기(intent edit)가 그 칸을 비운다
      if (INTENT_RELATIONS[relation].from !== kind) { stray.push(relation); problems.push(`행 "${r.title}": ${INTENT_KINDS[kind]}에는 "${relation}"를 쓰지 않아요(\`intent edit ${id} --why "<까닭>"\`이 그 칸을 비워요)`); continue; }
      if (typeof v === "string") { for (const m of v.matchAll(/`([^`]+)`/g)) links.push({ relation, to: m[1]! }); continue; }
      if (typeof v === "number") continue;
      for (const t of v) {
        const to = t.values[INTENT_FIELDS.id];
        if (typeof to === "string") links.push({ relation, to });
        else { unread.add(id); problems.push(`행 "${r.title}": "${relation}"가 ${unreadSay(t)}`); }
      }
    }
    const attrs: IntentAttrs = {};
    for (const a of Object.keys(INTENT_ATTRS) as IntentAttr[]) {
      const v = r.values[a];
      if (v === undefined || v === "") continue;
      if (typeof v !== "string") { problems.push(`행 "${r.title}": "${a}"는 글이나 선택이어야 해요`); continue; }
      const options = INTENT_ATTRS[a].options as readonly string[] | null;
      if (options && !options.includes(v)) { problems.push(`행 "${r.title}": "${a}"는 ${options.join("·")} 가운데 하나예요(지금 ${v})`); continue; }
      attrs[a] = oneLine(v);
    }
    intents.push({ id, kind, title: r.title.trim(), rev, text: r.body.trim(), links, ...(Object.keys(attrs).length ? { attrs } : {}), ...(stray.length ? { stray } : {}) });
  }
  return { intents, problems, unread };
}

/** 의도 → 사본 글(format.ts parseIntents가 같은 의도로 되읽는 모양). 원칙은 목록 한 줄, 나머지는 종류마다 ## 묶음 아래 ### 하나 */
export function renderIntents(intro: string, intents: readonly RowIntent[]): string {
  // 문서 글 끝의 --- 아래(함께 보기·차례 링크)는 의도 뒤에 둔다: 글 원천에서도 그 자리이고, 지시에 실을 때 --- 아래를 뺀다
  const cut = intro.indexOf("\n---\n");
  const [head, tail] = cut < 0 ? [intro, ""] : [intro.slice(0, cut), intro.slice(cut + 1)];
  const parts = [head.trim()].filter(Boolean);
  const principles = intents.filter((x) => x.kind === "principle");
  if (principles.length) parts.push(principles.map((x) => [`- **${x.title.replace(/\.$/, "")}.** ${[oneLine(x.text), `\`${x.id}\` · 판 ${x.rev}`].filter(Boolean).join(" ")}`, ...attrLines(x, "  ")].join("\n")).join("\n"));
  for (const kind of (Object.keys(INTENT_KINDS) as IntentKind[]).filter((k) => k !== "principle")) {
    const of = intents.filter((x) => x.kind === kind);
    if (!of.length) continue;
    parts.push(`## ${INTENT_KINDS[kind]}`);
    for (const x of of) {
      const rels = Object.keys(INTENT_RELATIONS).flatMap((rel) => { const to = x.links.filter((l) => l.relation === rel).map((l) => `\`${l.to}\``); return to.length ? [`- ${rel}: ${to.join(", ")}`] : []; });
      parts.push([`### ${x.title}`, `\`${x.id}\` · 판 ${x.rev}`, ...(x.text ? ["", x.text] : []), ...rels, ...attrLines(x)].join("\n"));
    }
  }
  return `${[...parts, ...(tail.trim() ? [tail.trim()] : [])].join("\n\n")}\n`;
}
