/**
 * 조직 요약(GET /v1/orgs/{조직}/summary, 문서 docs/org-summary.md): 한 조직의 neuron 사실을 세어 한 장으로 낸다. 저장하지 않고 부를 때마다 센다.
 * 이 파일은 순수(행 → 요약)다. 행 읽기와 볼 수 있나 거르기는 문(door.orgSummary)이 한다.
 * 제보함·프로젝트 목록은 이름이 아니라 칸 모양으로 알아본다(서버는 조직의 문서 id를 모른다): 제보함은 제보 칸(종류·상태·보낸 곳)을 가진 데이터베이스, 프로젝트 목록은 칸 ".dna"를 가진 데이터베이스다
 * @intent principle:data.facts-only@3 principle:code.pure-largest@1 principle:meta.lean-context@2
 */
import { FEEDBACK_FIELDS, FEEDBACK_STATES } from "../../src/contracts/feedback";
import { INTENT_KINDS, type IntentKind } from "../../src/intent/vocabulary";
import { PROJECT_LIST_FIELDS } from "../../src/contracts/project";

/** 모양의 판: 칸의 뜻이 바뀌면 올린다(가리키는 쪽이 판으로 안다) */
export const SUMMARY_V = 1;

/** 열린 제보: 아직 끝나지 않은 상태(새로·보는 중) */
const OPEN_STATES: readonly string[] = [FEEDBACK_STATES.new, FEEDBACK_STATES.looking];
const FEEDBACK_MARKS = [FEEDBACK_FIELDS.kind, FEEDBACK_FIELDS.state, FEEDBACK_FIELDS.from];

/** 데이터베이스 문서 하나(칸 이름만 본다) */
export type DbDoc = { id: string; title: string; fields: readonly string[] };
/** 데이터베이스 행 하나 */
export type DbRow = { id: string; doc: string; title: string; values: Record<string, unknown> };
export type SummaryIn = {
  /** linked: 이은 계정 층 조직 id(없으면 null) */
  org: { id: string; name: string | null; linked: string | null; plan: string };
  at: string;
  members: { people: number; agents: number };
  /** 볼 수 있는 항목의 종류 하나씩 */
  kinds: readonly string[];
  docs: readonly DbDoc[];
  rows: readonly DbRow[];
  /** 기다리는 제안(못 읽었으면 그 까닭) */
  proposals: { waiting: number; overdue: number } | { error: string };
};
export type Inbox = { id: string; title: string; total: number; open: number; states: Record<string, number> };
export type Project = { id: string; name: string; repo: string | null; number: string | null; kind: string | null };
export type OrgSummary = {
  v: typeof SUMMARY_V;
  at: string;
  org: SummaryIn["org"];
  members: SummaryIn["members"];
  items: { total: number; kinds: Record<string, number> };
  intents: Record<IntentKind, number>;
  products: number;
  projects: Project[];
  feedback: { open: number; total: number; inboxes: Inbox[] };
  proposals: SummaryIn["proposals"];
};

/** 프로젝트 목록·제보함을 알아보는 칸 모양(문이 그 문서의 행만 읽게 함께 쓴다) */
export const isProjectList = (d: DbDoc) => d.fields.includes(PROJECT_LIST_FIELDS.home);
export const isInbox = (d: DbDoc) => FEEDBACK_MARKS.every((f) => d.fields.includes(f));

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const byTitle = <T extends { title?: string; name?: string; id: string }>(a: T, b: T) => (a.title ?? a.name ?? "").localeCompare(b.title ?? b.name ?? "") || a.id.localeCompare(b.id);

export function orgSummary(x: SummaryIn): OrgSummary {
  const kinds: Record<string, number> = {};
  for (const k of x.kinds) kinds[k] = (kinds[k] ?? 0) + 1;
  const intents = Object.fromEntries(Object.keys(INTENT_KINDS).map((k) => [k, kinds[k] ?? 0])) as Record<IntentKind, number>;
  const lists = new Set(x.docs.filter(isProjectList).map((d) => d.id));
  const projects = x.rows.filter((r) => lists.has(r.doc)).map((r): Project => ({
    id: r.id, name: r.title,
    repo: text(r.values[PROJECT_LIST_FIELDS.repo]), number: text(r.values[PROJECT_LIST_FIELDS.number]), kind: text(r.values[PROJECT_LIST_FIELDS.kind]),
  })).sort(byTitle);
  const inboxes = x.docs.filter(isInbox).map((d): Inbox => {
    const states: Record<string, number> = {};
    let total = 0;
    for (const r of x.rows) {
      if (r.doc !== d.id) continue;
      total++;
      // 상태 칸이 빈 행도 센다(빠뜨리지 않는다): 빈 상태는 "" 줄로
      const s = text(r.values[FEEDBACK_FIELDS.state]) ?? "";
      states[s] = (states[s] ?? 0) + 1;
    }
    return { id: d.id, title: d.title, total, open: OPEN_STATES.reduce((n, s) => n + (states[s] ?? 0), 0), states };
  }).sort(byTitle);
  return {
    v: SUMMARY_V, at: x.at, org: x.org, members: x.members,
    items: { total: x.kinds.length, kinds },
    intents,
    products: kinds.product ?? 0,
    projects,
    feedback: { open: inboxes.reduce((n, i) => n + i.open, 0), total: inboxes.reduce((n, i) => n + i.total, 0), inboxes },
    proposals: x.proposals,
  };
}
