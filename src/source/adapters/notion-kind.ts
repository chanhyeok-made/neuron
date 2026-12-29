/**
 * Notion 원천의 선언 쪽(순수, SourceKind): Notion 쪽 하나(사람이 연결을 준 쪽) 아래에 neuron이 모양을 정한 장부 데이터베이스 하나를 원천으로 쓴다(여러 PC가 같은 원천).
 * 선언은 { kind: "notion", origin: "<쪽 주소·쪽 id·API 주소>", keyEnv?, originEnv? }이고, 풀린 자리는 늘 API 주소(https://api.notion.com/v1/pages/<쪽 id>)다.
 * 키는 Notion 연결(integration)의 토큰 하나다(key.setupEnv 없음: neuron이 키를 만들지 않는다, 사람이 Notion에서 만들어 금고에 둔다). 작업 기록 도구는 없다(workTool 없음).
 * 틀 밖의 구현 예다: 틀의 문(src/frame.ts)만 가져온다(조정 전화 대화 76bf7680a066959c2b71 차례 37)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { BoxHome, ProposalBox, SourceConfig, SourceKind } from "../frame";

/** Notion 원천 키(연결 토큰)가 든 환경 변수의 기본 이름 */
export const NOTION_KEY_ENV = "NEURON_NOTION_KEY";
/** 선언에 적힌 옛 기본 이름: 입구가 그 값을 새 이름으로 옮기므로(contracts/env-names) 새 이름으로 읽는다. @until 2027-03-31 옛 기본 이름 DNA_NOTION_KEY 읽기 */
const OLD_KEY_NAME = "DNA_NOTION_KEY";
/** Notion API의 자리 */
export const NOTION_API = "https://api.notion.com";
/** 선언에 적는 Notion 원천 */
export type NotionSourceDecl = { kind: "notion"; origin: string; keyEnv?: string; originEnv?: string };

const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const FIELDS = ["kind", "origin", "keyEnv", "originEnv"] as const;
const HEX32 = /[0-9a-fA-F]{32}/;

/**
 * 적은 자리 → API 주소(못 읽으면 null): 쪽 id(32자, 줄표가 있어도), Notion 쪽 주소(https://www.notion.so/…-<id>), API 주소(<API>/v1/pages/<id>).
 * API 주소의 앞(호스트와 앞 길)은 적은 그대로 둔다: 시험의 가짜 Notion과 자리의 열쇠 창구(http://127.0.0.1:<포트>/o/<이름>)가 같은 길로 선다. 바깥에서 받은 선언은 trustProblems가 호스트를 본다
 */
export function notionOriginOf(text: string): string | null {
  const t = text.trim();
  const id = (s: string) => HEX32.exec(s.replace(/-/g, ""))?.[0]?.toLowerCase() ?? null;
  const api = /^(https?:\/\/[^?#]+)\/v1\/pages\/([0-9a-fA-F-]{32,36})\/?$/.exec(t);
  if (api) { const p = id(api[2]!); return p ? `${api[1]}/v1/pages/${p}` : null; }
  if (/^[0-9a-fA-F-]{32,36}$/.test(t)) { const p = id(t); return p ? `${NOTION_API}/v1/pages/${p}` : null; }
  const page = /^https:\/\/(?:www\.)?notion\.(?:so|site)\/([^?#]*)/.exec(t);
  if (page) { const last = page[1]!.split("/").pop() ?? ""; const m = /([0-9a-fA-F]{32})$/.exec(last.replace(/-/g, "")); return m ? `${NOTION_API}/v1/pages/${m[1]!.toLowerCase()}` : null; }
  return null;
}

function resolve(d: Readonly<Record<string, unknown>>): ReturnType<SourceKind["resolve"]> {
  const problems: string[] = [];
  for (const k of Object.keys(d)) if (!(FIELDS as readonly string[]).includes(k)) problems.push(`intent.source.${k}는 Notion 원천이 받지 않는 칸이에요(받는 칸: origin·keyEnv·originEnv)`);
  const origin = isText(d.origin) ? notionOriginOf(d.origin) : null;
  if (!isText(d.origin)) problems.push(`intent.source.origin은 neuron이 쓸 Notion 쪽이에요(쪽 주소나 쪽 id, Notion 원천은 기본 자리가 없어요)`);
  else if (!origin) problems.push(`intent.source.origin(${d.origin})에서 Notion 쪽 id(32자)를 못 읽었어요: 쪽 주소(https://www.notion.so/…)나 쪽 id를 적어요`);
  for (const k of ["keyEnv", "originEnv"] as const) if (d[k] !== undefined && !isText(d[k])) problems.push(`intent.source.${k}는 비지 않은 글이에요`);
  if (problems.length || !origin) return { ok: false, problems };
  return { ok: true, source: { kind: "notion", origin, keyEnv: isText(d.keyEnv) && d.keyEnv !== OLD_KEY_NAME ? d.keyEnv : NOTION_KEY_ENV, ...(isText(d.originEnv) ? { originEnv: d.originEnv } : {}) } };
}

/** 데이터로 받은 선언: 키(연결 토큰)는 Notion API로만 간다. 풀린 자리가 Notion API가 아니면 받지 않는다 */
const trustProblems = (s: Readonly<Record<string, unknown>>, at: string): string[] => {
  const origin = isText(s.origin) ? notionOriginOf(s.origin) : null;
  return origin === null || origin.startsWith(NOTION_API + "/") ? [] : [`${at}.origin(${String(s.origin)})은 데이터로 받은 선언에서 받지 않아요: Notion 원천의 키는 ${NOTION_API}로만 가요`];
};

/** 제안함은 늘 neuron 집의 부분이다 */
const box = (h: BoxHome): ProposalBox => ({ ref: h.proposals, keyRef: h.proposals, part: true });

export const NOTION_KIND: SourceKind = {
  label: "Notion",
  resolve,
  originEnvOf: (s: SourceConfig) => s.originEnv ?? null,
  trustProblems,
  box,
  key: { name: (project) => `notion-key-${project}` },
};
