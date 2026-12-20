/**
 * 한 실행 안의 읽기는 문서마다 한 번(사본 자리마다 나눠 쓰는 답): 포트를 짓는 곳마다 같은 문서를 다시 읽지 않는다.
 * 2026-12-20 rules --json 한 번이 프로젝트 목록을 차례로 세 번 읽었다(선언 고르기·받는 선반·읽는 프로젝트, 전화 대화 537c1de5ba2cdf810210 차례 1).
 * 쓰기 뒤에는 그 답을 버려, 쓴 뒤 다시 읽는 쪽이 쓰기 전 답을 받지 않는다
 * @intent principle:meta.measure@3
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { projectStoreFor, sourceDocsFor, sourceWritesFor, useSourcePrimary, useSourceSnapshots, type SourcePrimary } from "./app";
import type { SourceStore } from "./setup/domain/source-schema";
import { snapshotPolicyOf } from "./setup/domain/source-snapshot";

const S = { origin: "https://docs.test", originEnv: "DOCS_ORIGIN", docPath: "/docs/{id}", header: "x-docs-key", keyEnv: "DOCS_KEY" };
let reads: string[] = [];
const primary: SourcePrimary = {
  source: {
    async read(ref) { reads.push(ref); return { ok: true, revision: 1, body: "", rows: [] }; },
    async rows() { return { ok: true, rows: [] }; },
    async add() { return { ok: true, id: "n1" }; },
    async set() { return { ok: true }; },
    async setText() { return { ok: true }; },
    async append() { return { ok: true }; },
    async addFields() { return { ok: true }; },
    async addDoc() { return { ok: true, id: "n2" }; },
    async daysLeft() { return null; },
    async writable() { return true; },
    async space() { return "sp"; },
  },
  store: () => ({}) as unknown as SourceStore,
  admin: { async standing() { return { ok: false as const, error: "x" }; }, async addTop() { return { ok: true as const, id: "t" }; } },
  origin: "https://neuron.test",
  scope: "number:1",
};

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dna-run-reads-"));
  reads = [];
  useSourcePrimary(primary);
  // 띄우는 길이 아닌 명령(rules): 기기 사본으로 답하지 않는다. 한 실행 안의 답만 남는다
  useSourceSnapshots({ dir, policy: snapshotPolicyOf("rules", new Set()) });
});
afterEach(() => {
  useSourceSnapshots(null);
  useSourcePrimary(null);
  rmSync(dir, { recursive: true, force: true });
});

it("프로젝트 목록 포트를 세 번 지어도 목록은 한 번 읽는다", async () => {
  for (let i = 0; i < 3; i++) expect((await projectStoreFor(S, {})!.all!()).ok).toBe(true);
  expect(reads).toHaveLength(1);
});

it("쓰기 뒤에는 다시 읽는다", async () => {
  await sourceDocsFor(S, {})!.read("d1");
  await sourceDocsFor(S, {})!.read("d1");
  await sourceWritesFor(S, {})!.set("r1", { a: 1 });
  await sourceDocsFor(S, {})!.read("d1");
  expect(reads).toEqual(["d1", "d1"]);
});
