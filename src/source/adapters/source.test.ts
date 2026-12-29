/**
 * 원천 포트(Source) 계약 시험: 같은 시험(__fixtures__/source-contract)을 어댑터마다 돌린다(메모리 안, 파일, SQL). 새 원천 종류(예: mysql)는 여기 한 줄을 더하거나 자기 구현 시험에서 같은 계약을 부른다.
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { afterEach, expect, it } from "vitest";
import type { Source } from "../../contracts/source";
import { memorySource } from "../../setup/adapters/memory-source";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FILE_SOURCE, SQL_SOURCE } from "../../setup/adapters/builtin-sources";
import { hranaGate, type HranaGate } from "./__fixtures__/hrana";
import { SQL_KIND } from "./sql-kind";
import { type Make, sourceContract } from "./__fixtures__/source-contract";

/** 파일 원천의 맨 위 문서 id: 원천 자리 id 모양(isSourceRef)이어야 파일 원천이 받는다 */
const FILE_HOME = "6f1d0c2e-8a4b-4c3d-9e5f-0a1b2c3d4e5f";
/** 파일 원천 하나: 빈 임시 폴더에 맨 위 문서 FILE_HOME 하나(바깥 계정 없이) */
function fileHome(): string {
  const dir = mkdtempSync(join(tmpdir(), "dna-file-source-"));
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs", `${FILE_HOME}.json`), JSON.stringify({ id: FILE_HOME, parent: null, title: ".dna", body: "", revision: 1, created: new Date(0).toISOString(), values: {} }));
  return dir;
}

/** SQL 원천 하나: 빈 SQLite 파일을 연 Hrana 창구(시험용)에 집 하나(부모 없는 문서)를 세운 것. 창구는 시험마다 닫는다 */
const gates: HranaGate[] = [];
async function sqlHome(): Promise<{ source: Source; home: string }> {
  const g = await hranaGate(join(mkdtempSync(join(tmpdir(), "dna-sql-source-")), "dna.db"), "tok");
  gates.push(g);
  const home = await SQL_SOURCE.admin({ origin: g.origin, key: "tok" }).makeHome!(".dna");
  if (!home.ok) throw new Error(home.error);
  return { source: SQL_SOURCE.adapter({} as never, { origin: g.origin, key: "tok" }), home: home.id };
}

/** 원천 종류(SOURCE_KINDS)의 어댑터: 메모리 안 어댑터는 시험의 흉내라 종류가 아니다(지은 id 모양을 보지 않는다) */
const KINDS = new Set(["file", "sql"]);
const ADAPTERS: [string, Make][] = [
  ["memory", () => ({ source: memorySource(["home"]), home: "home" })],
  ["file", () => ({ source: FILE_SOURCE.adapter({} as never, { origin: fileHome(), key: "" }), home: FILE_HOME })],
  ["sql", sqlHome],
];

afterEach(async () => { for (const g of gates.splice(0)) await g.close(); });

for (const [name, make] of ADAPTERS) sourceContract(name, make, KINDS.has(name));

it("SQL 원천: 선언에 옛 기본 키 이름을 적은 곳도 새 이름으로 읽고, 스스로 정한 이름은 그대로 둔다", () => {
  const keyEnv = (d: object) => SQL_KIND.resolve({ kind: "sql", origin: "https://db.sql.test", ...d });
  expect(keyEnv({})).toMatchObject({ source: { keyEnv: "NEURON_SQL_KEY" } });
  expect(keyEnv({ keyEnv: "DNA_SQL_KEY" })).toMatchObject({ source: { keyEnv: "NEURON_SQL_KEY" } });
  expect(keyEnv({ keyEnv: "MY_DB_KEY" })).toMatchObject({ source: { keyEnv: "MY_DB_KEY" } });
});
