/**
 * 원천 포트(SourceStore) 계약 시험: 같은 시험(__fixtures__/store-contract)을 어댑터마다 돌린다(메모리 안, 파일, SQL). 새 원천(예: mysql)은 여기 한 줄을 더하거나 자기 구현 시험에서 같은 계약을 부른다.
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { afterEach } from "vitest";
import type { SourceStore } from "../domain/source-schema";
import { PLAIN_PARTS } from "./part-store";
import { memorySource } from "./memory-source";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FILE_SOURCE, SQL_SOURCE } from "./builtin-sources";
import { hranaGate, type HranaGate } from "../../source/adapters/__fixtures__/hrana";
import { type StoreAdapter, sourceStoreContract } from "./__fixtures__/store-contract";

/** 파일 원천의 맨 위 문서 id: 원천 자리 id 모양(isSourceRef)이어야 파일 원천이 받는다 */
const FILE_HOME = "6f1d0c2e-8a4b-4c3d-9e5f-0a1b2c3d4e5f";
/** 파일 원천 하나: 빈 임시 폴더에 맨 위 문서 FILE_HOME 하나(바깥 계정 없이) */
function fileHome(): string {
  const dir = mkdtempSync(join(tmpdir(), "dna-file-source-"));
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs", `${FILE_HOME}.json`), JSON.stringify({ id: FILE_HOME, parent: null, title: ".dna", body: "", revision: 1, created: new Date(0).toISOString(), values: {} }));
  return dir;
}

/** SQL 원천 하나: 빈 SQLite 파일을 연 Hrana 창구(시험용)에 집 하나를 세운 것. 창구는 시험마다 닫는다 */
const gates: HranaGate[] = [];
afterEach(async () => { for (const g of gates.splice(0)) await g.close(); });
async function sqlStore(): Promise<SourceStore> {
  const g = await hranaGate(join(mkdtempSync(join(tmpdir(), "dna-sql-source-")), "dna.db"), "tok");
  gates.push(g);
  const at = { origin: g.origin, key: "tok" };
  const home = await SQL_SOURCE.admin(at).makeHome!(".dna");
  if (!home.ok) throw new Error(home.error);
  return SQL_SOURCE.store(at, home.id, SQL_SOURCE.adapter({} as never, at));
}

/** 어댑터마다 데이터베이스가 아닌 그냥 문서로 그리는 부분(contracts/worklog.ts) */
const ADAPTERS: StoreAdapter[] = [
  ["메모리 안", () => memorySource(), new Set()],
  ["파일", () => { const at = { origin: fileHome(), key: "" }; return FILE_SOURCE.store(at, FILE_HOME, FILE_SOURCE.adapter({} as never, at)); }, PLAIN_PARTS],
  ["SQL", sqlStore, PLAIN_PARTS],
];

sourceStoreContract(ADAPTERS);
