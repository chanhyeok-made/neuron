/**
 * SQL 원천의 선언 쪽(순수, SourceKind): Hrana HTTP(libsql·sqld·Turso) 위의 SQLite DB 하나를 원천으로 쓴다(여러 PC가 같은 원천). 선언은 { kind: "sql", origin: "https://…", keyEnv?, originEnv? }.
 * 표는 neuron이 모양을 정한 것(dna_docs) 하나만 쓰고 남의 표는 읽지 않는다(설계 9611e4f1 "ㄴ(SQL)의 범위").
 * 키는 DB를 낸 곳에서 사람이 만든 토큰 하나다(key.setupEnv 없음: neuron이 키를 만들지 않는다). 작업 기록 도구는 없다(workTool 없음)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { BoxHome, ProposalBox, SourceConfig, SourceKind } from "../../contracts/source";
import { PRODUCT } from "../../contracts/neuron-package";

/** SQL 원천 키(DB 토큰)가 든 환경 변수의 기본 이름 */
export const SQL_KEY_ENV = "NEURON_SQL_KEY";
/** 선언에 적힌 옛 기본 이름: 입구가 그 값을 새 이름으로 옮기므로(contracts/env-names) 새 이름으로 읽는다. @until 2027-03-31 옛 기본 이름 DNA_SQL_KEY 읽기 */
const OLD_KEY_NAME = "DNA_SQL_KEY";
/** 선언에 적는 SQL 원천 */
export type SqlSourceDecl = { kind: "sql"; origin: string; keyEnv?: string; originEnv?: string };

const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const FIELDS = ["kind", "origin", "keyEnv", "originEnv"] as const;

function resolve(d: Readonly<Record<string, unknown>>): ReturnType<SourceKind["resolve"]> {
  const problems: string[] = [];
  for (const k of Object.keys(d)) if (!(FIELDS as readonly string[]).includes(k)) problems.push(`intent.source.${k}는 SQL 원천이 받지 않는 칸이에요(받는 칸: origin·keyEnv·originEnv)`);
  if (!isText(d.origin)) problems.push("intent.source.origin은 SQL 원천(Hrana HTTP)의 주소예요(SQL 원천은 기본 자리가 없어요)");
  else if (!/^https?:\/\/[^/]/.test(d.origin)) problems.push(`intent.source.origin(${d.origin})은 http(s) 주소예요(libsql://이면 https://로 바꿔 적어요)`);
  for (const k of ["keyEnv", "originEnv"] as const) if (d[k] !== undefined && !isText(d[k])) problems.push(`intent.source.${k}는 비지 않은 글이에요`);
  if (problems.length) return { ok: false, problems };
  return { ok: true, source: { kind: "sql", origin: (d.origin as string).replace(/\/+$/, ""), keyEnv: isText(d.keyEnv) && d.keyEnv !== OLD_KEY_NAME ? d.keyEnv : SQL_KEY_ENV, ...(isText(d.originEnv) ? { originEnv: d.originEnv } : {}) } };
}

/** 데이터로 받은 선언: SQL 원천의 주소는 neuron이 아는 값이 없어 키가 갈 곳을 믿을 수 없다. 받지 않는다(저장소의 선언으로 쓴다) */
const trustProblems = (s: Readonly<Record<string, unknown>>, at: string): string[] =>
  [`${at}.origin(${String(s.origin)})은 데이터로 받은 선언에서 받지 않아요: SQL 원천의 주소는 ${PRODUCT}이 아는 값이 없어 키(DB 토큰)가 갈 곳을 믿을 수 없어요(저장소의 선언으로 써요)`];

/** 제안함은 늘 neuron 집의 부분이다 */
const box = (h: BoxHome): ProposalBox => ({ ref: h.proposals, keyRef: h.proposals, part: true });

export const SQL_KIND: SourceKind = {
  label: "SQL",
  resolve,
  originEnvOf: (s: SourceConfig) => s.originEnv ?? null,
  trustProblems,
  box,
  key: { name: (project) => `sql-key-${project}` },
};
