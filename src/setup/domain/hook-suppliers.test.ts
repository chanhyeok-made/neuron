/** @intent principle:code.checked-at-boundary@1 principle:code.same-check@1 principle:code.api-compat@3 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { hookSuppliersProblem, type HookSuppliers } from "../../contracts/hook-suppliers";
import { sessionConfigOf } from "../../contracts/session-config";
import { supplierRunner } from "./hook-suppliers";
import { checkSupplierFiles } from "../adapters/hook-suppliers";

const hash = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
const declared = (executable: string, script: string): HookSuppliers => ({ version: 1, suppliers: [{ id: "one", executable, args: [script], files: [executable, script].map((path) => ({ path, sha256: hash(path) })), hooks: [{ event: "before-tool", tools: ".*", timeoutSec: 5 }, { event: "session-start", sources: ["compact"], timeoutSec: 5 }] }] });

describe("승인한 훅 공급자", () => {
  it("세션 입력에서 판/중복/누락을 거절하며 예전 입력도 읽는다", () => {
    const spec: HookSuppliers = { version: 1, suppliers: [{ id: "one", executable: "/bin/tool", args: [], files: [{ path: "/bin/tool", sha256: "a".repeat(64) }], hooks: [{ event: "before-tool", tools: ".*", timeoutSec: 5 }] }] };
    expect(sessionConfigOf(JSON.stringify({ project: "p", harness: "codex", hookSuppliers: spec }))).toMatchObject({ kind: "ok", config: { hookSuppliers: spec } });
    expect(sessionConfigOf(JSON.stringify({ project: "p", hookSuppliers: spec })).kind).toBe("bad");
    const after = { ...spec, version: 2, suppliers: [{ ...spec.suppliers[0], hooks: [{ event: "after-tool", tools: "mcp__.*", timeoutSec: 5 }] }] };
    expect(sessionConfigOf(JSON.stringify({ project: "p", harness: "codex", hookSuppliers: after }))).toMatchObject({ kind: "ok", config: { hookSuppliers: after } });
    for (const bad of [{ ...after, version: 1 }, { ...after, suppliers: [{ ...after.suppliers[0], hooks: [{ event: "after-tool", timeoutSec: 5 }] }] }]) expect(hookSuppliersProblem(bad)).not.toBeNull();
    expect(sessionConfigOf('{"project":"p"}')).toMatchObject({ kind: "ok" });
    for (const bad of [{ ...spec, version: 3 }, { ...spec, extra: true }, { ...spec, suppliers: [...spec.suppliers, ...spec.suppliers] }, { ...spec, suppliers: [{ ...spec.suppliers[0], files: [] }] }, { ...spec, suppliers: [{ ...spec.suppliers[0], hooks: [{ event: "before-tool", tools: "[", timeoutSec: 5 }] }] }]) {
      expect(hookSuppliersProblem(bad)).not.toBeNull();
      expect(sessionConfigOf(JSON.stringify({ project: "p", harness: "codex", hookSuppliers: bad })).kind).toBe("bad");
    }
  });

  it("실제 실행 파일을 검증하고 compact만 글을 내며, 해시 변조/프로세스 실패는 차단한다", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "hook-supplier-")));
    try {
      const script = join(dir, "policy.mjs"), runner = join(dir, "runner.mjs");
      writeFileSync(script, `import {readFileSync} from 'node:fs'; const i=JSON.parse(readFileSync(0,'utf8')); if(i.crash)process.exit(1); console.log(JSON.stringify(i.hook_event_name==='SessionStart'?{hookSpecificOutput:{hookEventName:'SessionStart',additionalContext:'CARRY'}}:{hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:'NO'}}));`);
      const spec = declared(realpathSync(process.execPath), script);
      expect(checkSupplierFiles(spec)).toBeNull();
      writeFileSync(runner, supplierRunner(spec));
      const run = (j: number, input: object) => spawnSync(process.execPath, [runner, "0", String(j)], { input: JSON.stringify(input), encoding: "utf8" });
      expect(run(1, { hook_event_name: "SessionStart", source: "startup" }).stdout).toBe("");
      expect(JSON.parse(run(1, { hook_event_name: "SessionStart", source: "compact" }).stdout)).toEqual({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "CARRY" } });
      expect(JSON.parse(run(0, { hook_event_name: "PreToolUse" }).stdout).hookSpecificOutput.permissionDecision).toBe("deny");
      expect(run(0, { hook_event_name: "PreToolUse", crash: true }).status).toBe(2);
      writeFileSync(script, "process.exit(0)");
      expect(checkSupplierFiles(spec)).toContain("검증하지 못했어요");
      expect(run(0, { hook_event_name: "PreToolUse" }).status).toBe(2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("판 2 after-tool은 원본 결과와 호출 id를 동기로 공급자에 전달하고 실패를 코드 2로 알린다", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "hook-supplier-result-")));
    try {
      const script = join(dir, "record.mjs"), runner = join(dir, "runner.mjs"), record = join(dir, "record.json");
      writeFileSync(script, `import {readFileSync,writeFileSync} from 'node:fs'; const raw=readFileSync(0,'utf8'); if(JSON.parse(raw).crash)process.exit(1); await new Promise(r=>setTimeout(r,30)); writeFileSync(${JSON.stringify(record)},raw);`);
      const spec: HookSuppliers = { ...declared(realpathSync(process.execPath), script), version: 2 };
      spec.suppliers[0]!.hooks = [{ event: "after-tool", tools: "mcp__.*", timeoutSec: 5 }];
      writeFileSync(runner, supplierRunner(spec));
      const input = { hook_event_name: "PostToolUse", session_id: "s1", tool_use_id: "c1", tool_name: "mcp__test__create", tool_input: { title: "task" }, tool_response: { content: [], structuredContent: { id: "new1" }, isError: false } };
      const run = (i: object) => spawnSync(process.execPath, [runner, "0", "0"], { input: JSON.stringify(i), encoding: "utf8" });
      expect(run(input).status).toBe(0);
      expect(JSON.parse(readFileSync(record, "utf8"))).toEqual(input);
      expect(run({ ...input, crash: true }).status).toBe(2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

});
