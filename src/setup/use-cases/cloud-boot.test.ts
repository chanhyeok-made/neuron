/**
 * neuron boot: 자리를 찾아 prepare → install-hooks, 저장소 없는 자리는 이 neuron으로 prepare, 세우지 못하면 세션 시작에만 알린다
 * @guards src/setup/use-cases/cloud-boot.ts
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEVICE_DISPATCH_FILE, DEVICE_DISPATCH_REV } from "../domain/device-dispatch";
import { BOOT_FAILED_FILE } from "../domain/cloud-boot";
import type { BootIo } from "../ports";
import { cloudBoot } from "./cloud-boot";

/** 빈 기기: 홈과 세션 폴더. hoist는 진짜 디스패처(판 표시)를 두고, prepare는 실행기를 둔다(prepareFails면 실패) */
function machine(o: { env?: Record<string, string>; prepareFails?: boolean; failIn?: string } = {}) {
  const w = mkdtempSync(join(tmpdir(), "dna-boot-")), home = join(w, "home"), dir = join(w, "user");
  mkdirSync(dir, { recursive: true });
  const calls: string[] = [];
  let out = "";
  const hoist = () => { mkdirSync(home, { recursive: true }); writeFileSync(join(home, DEVICE_DISPATCH_FILE), `// dna-device-dispatch rev ${DEVICE_DISPATCH_REV}\n`); };
  const io = (input = JSON.stringify({ cwd: dir })): BootIo => ({
    env: o.env ?? {}, home, input, cwd: dir,
    exists: (p) => existsSync(p),
    read: (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } },
    write: (p, t) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); },
    children: (d) => { try { return readdirSync(d).sort().map((n) => join(d, n)); } catch { return []; } },
    lock: (p) => { try { mkdirSync(dirname(p), { recursive: true }); mkdirSync(p); return true; } catch { return false; } },
    unlock: (p) => { try { rmdirSync(p); } catch {} },
    node: (args, cwd) => { calls.push(`${cwd.slice(w.length)} ${args.join(" ")}`); if (args[1] === "install-hooks") hoist(); return { status: (o.prepareFails || (o.failIn && cwd.endsWith("/" + o.failIn))) && args[1] === "prepare" ? 3 : 0 }; },
    prepareBare: (cwd) => { calls.push(`${cwd.slice(w.length)} bare prepare`); if (o.prepareFails) return { status: 3 }; mkdirSync(join(cwd, ".neuron"), { recursive: true }); writeFileSync(join(cwd, ".neuron/neuron.mjs"), ""); return { status: 0 }; },
    handOff: (_d, args) => ({ status: 0, stdout: `real ${args.join(" ")}`, stderr: "" }),
    out: (s) => { out += s; }, err: () => {}, sleep: () => {},
  });
  const repo = (name: string) => { mkdirSync(join(dir, name, ".neuron"), { recursive: true }); writeFileSync(join(dir, name, ".neuron/neuron.mjs"), ""); };
  return { w, home, dir, calls, io, repo, out: () => { const s = out; out = ""; return s; }, done: () => rmSync(w, { recursive: true, force: true }) };
}

describe("dna boot", () => {
  it("세션 폴더 아래 자리마다 prepare → install-hooks를 한 번, 훅은 진짜 디스패처가 받는다", () => {
    const m = machine();
    m.repo("a");
    m.repo("b");
    expect(cloudBoot(["claude-code", "SessionStart"], m.io())).toBe(0);
    expect(m.out()).toBe("real claude-code SessionStart");
    expect(m.calls).toEqual(["/user/a .neuron/neuron.mjs prepare", "/user/a .neuron/agent.mjs install-hooks", "/user/b .neuron/neuron.mjs prepare", "/user/b .neuron/agent.mjs install-hooks"]);
    cloudBoot(["claude-code", "Stop", "async"], m.io());
    expect(m.out()).toBe("real claude-code Stop async");
    expect(m.calls).toHaveLength(4);
    m.done();
  });
  it("저장소 없는 자리: 실행기가 없고 세션 설정에 projectId가 있으면 이 dna로 세션 폴더를 prepare하고(한 번) hoist한다", () => {
    const m = machine({ env: { NEURON_SESSION_CONFIG: JSON.stringify({ projectId: "p1" }) } });
    expect(cloudBoot(["claude-code", "SessionStart"], m.io())).toBe(0);
    expect(m.calls).toEqual(["/user bare prepare", "/user .neuron/agent.mjs install-hooks"]);
    expect(m.out()).toBe("real claude-code SessionStart");
    m.done();
  });
  it("저장소도 projectId도 없으면 세우지 않고 둘 다 없다고 알린다", () => {
    const m = machine();
    cloudBoot(["claude-code", "SessionStart"], m.io());
    expect(m.out()).toContain("projectId도 없어요");
    m.done();
  });
  it("세우지 못하면 세션 시작에 한 번 까닭을 알리고, 다른 훅은 조용하며 다시 세우지 않는다(세션 시작만 다시 해 본다)", () => {
    const m = machine({ prepareFails: true });
    m.repo("a");
    cloudBoot(["claude-code", "SessionStart"], m.io());
    expect(m.out()).toContain("node .neuron/neuron.mjs prepare 실패");
    expect(existsSync(join(m.home, BOOT_FAILED_FILE))).toBe(true);
    cloudBoot(["claude-code", "Stop"], m.io());
    expect(m.out()).toBe("");
    expect(m.calls).toHaveLength(1);
    cloudBoot(["claude-code", "SessionStart"], m.io());
    expect(m.calls).toHaveLength(2);
    m.done();
  });
  it("한 자리만 못 세워도 묻지 않고 세션 시작 글에 진짜 디스패처의 글과 함께 싣는다(review F4)", () => {
    const m = machine({ failIn: "a" });
    m.repo("a");
    m.repo("b");
    expect(cloudBoot(["claude-code", "SessionStart"], m.io())).toBe(0);
    const out = JSON.parse(m.out()) as { hookSpecificOutput: { additionalContext: string } };
    expect(out.hookSpecificOutput.additionalContext).toContain("real claude-code SessionStart");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/일부 자리에 세우지 못했어요.*\/a: node \.neuron\/neuron\.mjs prepare 실패/);
    // 따로 도는 세션 시작·다른 훅은 진짜 디스패처의 글만
    cloudBoot(["claude-code", "Stop"], m.io());
    expect(m.out()).toBe("real claude-code Stop");
    m.done();
  });
});
