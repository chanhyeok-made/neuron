/**
 * 돌연변이 보고서 파일: 읽어 요약하고, 모양이 틀리면 까닭을 담아 던진다
 * @intent principle:data.fail-loudly@1
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { mutationReportAt } from "./mutation-report";

const dir = mkdtempSync(join(tmpdir(), "dna-mutation-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("mutationReportAt", () => {
  it("보고서를 읽어 요약하고, 틀린 보고서·없는 파일은 던진다", async () => {
    const good = join(dir, "good.json"), bad = join(dir, "bad.json");
    writeFileSync(good, JSON.stringify({ files: { "x.ts": { mutants: [{ status: "Killed", coveredBy: ["1"], killedBy: ["1"] }] } }, testFiles: { "x.test.ts": { tests: [{ id: "1", name: "잡음" }] } } }));
    writeFileSync(bad, JSON.stringify({ files: {} }));
    expect((await mutationReportAt(good).read()).coveredScore).toBe(1);
    await expect(mutationReportAt(bad).read()).rejects.toThrow("testFiles");
    await expect(mutationReportAt(join(dir, "none.json")).read()).rejects.toThrow();
  });
});
