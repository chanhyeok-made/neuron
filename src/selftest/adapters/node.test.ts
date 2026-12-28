/**
 * 스스로 시험의 기기 자리: 하네스 세션 안에서 돌리면(세션 표시 변수) 자식 명령으로 볼 수 없는 로그인을 보지 않는다.
 * 자식에게 넘기는 환경에서는 그 표시를 지워도(감싼 세션으로 보지 않게) 판단은 받은 환경으로 한다(2026-11-08 한 소비 저장소 세션에서 빨강)
 * @guards src/selftest/adapters/node.ts
 */
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLAUDE_CODE_PROBE } from "../../setup/domain/harness/claude-code";
import { nodeSelftestPlace } from "./node";

const fakeClaude = () => {
  const dir = mkdtempSync(join(tmpdir(), "dna-fake-claude-"));
  const bin = join(dir, "claude");
  writeFileSync(bin, '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.319 (Claude Code)"; exit 0; fi\necho \'{"loggedIn": false}\'; exit 1\n');
  chmodSync(bin, 0o755);
  return bin;
};
// 이 시험은 로그인 검사만 본다: 관찰이 띄우는 시작 훅(.dna/agent.mjs boot)은 빈 스크립트로 둔다.
// 저장소의 진짜 boot는 원천을 읽어 한 번에 6초 넘게 걸리고 그 출력은 여기서 보지 않는다(2026-11-16 시험 시간 측정, 34초 중 대부분)
const emptyRoot = () => {
  const root = mkdtempSync(join(tmpdir(), "dna-st-root-"));
  mkdirSync(join(root, ".dna"));
  writeFileSync(join(root, ".dna/agent.mjs"), "");
  return root;
};

describe("기기 자리의 하네스 관찰", () => {
  it("하네스 세션 안이면 로그인은 안 봄, 밖이면 본다", async () => {
    const bin = fakeClaude();
    const look = async (inSession: boolean) => {
      const env = { ...process.env, NEURON_CLAUDE_BIN: bin, ...(inSession ? { CLAUDECODE: "1" } : {}) };
      if (!inSession) delete env.CLAUDECODE;
      const place = nodeSelftestPlace({ root: emptyRoot(), version: "0.0.0", workDir: mkdtempSync(join(tmpdir(), "dna-st-")), probes: [CLAUDE_CODE_PROBE], env });
      return (await place.observe("claude-code", { launch: false, hooks: [] })).requires ?? [];
    };
    const inside = await look(true);
    expect(inside.find((r) => r.id === "login")).toMatchObject({ skip: true });
    expect(inside.find((r) => r.id === "version")).toMatchObject({ ok: true });
    const outside = await look(false);
    expect(outside.find((r) => r.id === "login")).toMatchObject({ ok: false });
    expect(outside.find((r) => r.id === "login")?.skip).toBeUndefined();
  });
  it("이름을 대고 고른 하네스가 깔리지 않았으면 그 이름을 남긴다(빨강으로 간다), 고르지 않았으면 남기지 않는다(안 봄)", async () => {
    const env = { ...process.env };
    delete env.NEURON_CLAUDE_BIN;
    const probe = { ...CLAUDE_CODE_PROBE, bin: "dna-no-such-harness" };
    const look = (asked: string[]) => nodeSelftestPlace({ root: emptyRoot(), version: "0.0.0", workDir: mkdtempSync(join(tmpdir(), "dna-st-")), probes: [probe], env, asked }).observe("claude-code", { launch: false, hooks: [] });
    expect(await look(["claude-code"])).toMatchObject({ installed: false, named: "selftest claude-code" });
    expect((await look([])).named).toBeUndefined();
  });
});
