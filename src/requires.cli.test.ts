/**
 * `dna requires <하네스> --json`: 세션 생성기와의 경계. 선언 없는 폴더에서도 돌고, 이 판이 그 하네스에서 시작 훅 증거를 내는지(startProof)와 받는 호출 관측 판(hookObservation, 호출자가 없으면 빈 목록)을 함께 준다
 * @intent principle:code.ports-adapters@1
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { harnessIds, harnessTable } from "./assembly";
import { startProofFor } from "./contracts/start-proof";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));

describe("dna requires --json (선언 없는 폴더)", () => {
  it.each(harnessIds())("%s: startProof는 계약(startProofFor)대로 나온다(하네스 바이너리가 없어도)", (h) => {
    const cwd = mkdtempSync(join(tmpdir(), "dna-requires-"));
    const r = spawnSync(process.execPath, [BIN, "requires", h, "--json"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, NEURON_CLAUDE_BIN: join(cwd, "none"), NEURON_CODEX_BIN: join(cwd, "none") } });
    const json = JSON.parse(r.stdout);
    expect(json).toMatchObject({ harness: h, startProof: startProofFor(h, harnessTable()), hookObservation: ({ codex: [1], "claude-code": [1] } as Record<string, number[]>)[h] ?? [], said: [1] });
  }, 60_000);
});
