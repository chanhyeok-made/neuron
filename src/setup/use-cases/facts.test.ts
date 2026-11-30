/** 바깥 사실 모으기: 원천 일(키 남은 날·문서·writable)과 바깥 글을 같이 보내고, 결과는 선언의 차례대로 담는다 */
import { describe, expect, it } from "vitest";
import type { DnaConfig } from "../domain/config";
import type { DnaModule } from "../domain/module";
import type { Ports } from "../ports";
import { gatherFacts, warmFacts } from "./facts";

const source = { origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("gatherFacts", () => {
  it("키 남은 날·문서·writable·바깥 글을 차례로 기다리지 않고 같이 보낸다", async () => {
    const STEP = 60;
    const mod = { id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["a", "b"], owns: ["a"], placed: ["b"] }], remote: ["https://r/1"] }), contribute: () => ({}) } as unknown as DnaModule;
    const ports = {
      files: { read: () => null, list: () => [] },
      docs: () => ({
        daysLeft: async () => { await wait(STEP); return 30; },
        read: async (id: string) => { await wait(STEP); return { ok: true as const, body: id, revision: 1 }; },
        writable: async () => { await wait(STEP); return true; },
        space: async () => { await wait(STEP); return "prod"; },
        whoami: async () => { await wait(STEP); return { ok: true, key: { home: { id: "prod", name: "p" }, grants: [{ ref: "prod", name: "p", can: ["write"] }] } }; },
      }),
      remote: { get: async () => { await wait(STEP); return "글"; } },
      secrets: () => false,
    } as unknown as Ports;
    const t0 = performance.now();
    const f = await gatherFacts({} as DnaConfig, ports, [mod], []);
    // 차례로면 4 × STEP(240ms)를 넘는다. 같이 보내면 한 겹(STEP)에 가깝다
    expect(performance.now() - t0).toBeLessThan(STEP * 2.5);
    expect(Object.keys(f.docs)).toEqual(["a", "b"]);
    expect(f.keys).toEqual({ K: 30 });
    expect(f.writable).toEqual({ a: true });
    expect(f.spaces).toEqual({ a: "prod" });
    // 놓인 공간만 읽는 문서(.dna)는 주인인 원천의 공간과 따로 담는다
    expect(f.placed).toEqual({ b: "prod" });
    expect(f.keySpaces).toEqual({ K: "prod" });
    expect(f.remote).toEqual({ "https://r/1": "글" });
  });

  it("세션을 세울 때(session)는 검사에만 쓰는 문서(checkOnly)를 읽지 않고, 검사(기본)는 읽는다", async () => {
    // 2026-11-15 prepare와 시작 글이 메모리를 시작마다 두 번 받았다(전화 대화 c6dcf89b4f9210df1c0c 차례 10)
    const mod = { id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["a", "m"], checkOnly: ["m"] }, { source, ids: ["only"], checkOnly: ["only"] }] }), contribute: () => ({}) } as unknown as DnaModule;
    const read: string[] = [];
    const ports = {
      files: { read: () => null, list: () => [] },
      docs: () => ({ read: async (id: string) => { read.push(id); return { ok: true as const, body: id, revision: 1 }; } }),
      remote: { get: async () => null },
      secrets: () => false,
    } as unknown as Ports;
    const session = await gatherFacts({} as DnaConfig, ports, [mod], [], "session");
    expect(read.sort()).toEqual(["a"]);
    expect(Object.keys(session.docs)).toEqual(["a"]);
    read.length = 0;
    const check = await gatherFacts({} as DnaConfig, ports, [mod], []);
    expect(read.sort()).toEqual(["a", "m", "only"]);
    expect(Object.keys(check.docs).sort()).toEqual(["a", "m", "only"]);
  });

  it("키 자신을 읽지 못한 답(모르는 권한 값)은 키 모습으로 두지 않고 그 까닭을 keyErrors에 남긴다(짐작하지 않는다)", async () => {
    const mod = { id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["a"] }] }), contribute: () => ({}) } as unknown as DnaModule;
    const ports = {
      files: { read: () => null, list: () => [] },
      docs: () => ({ read: async (id: string) => ({ ok: true as const, body: id, revision: 1 }), whoami: async () => ({ ok: false, error: "모르는 권한 값" }) }),
      remote: { get: async () => null },
      secrets: () => false,
    } as unknown as Ports;
    const f = await gatherFacts({} as DnaConfig, ports, [mod], []);
    expect(f.keyErrors).toEqual({ K: "모르는 권한 값" });
    expect(f.keyViews).toBeUndefined();
    expect(f.keySpaces).toBeUndefined();
  });

  it("저장소 비밀은 넘겨받았다고 밝힌 CI 일에서만 판단하고(밖에서는 있다로), 이 환경에 바라는 비밀은 그대로 본다", async () => {
    const mod = { id: "x", enabled: () => true, wants: () => ({ secrets: ["K"] }), contribute: () => ({}) } as unknown as DnaModule;
    const base = { files: { read: () => null, list: () => [] }, docs: () => null, remote: { get: async () => null }, secrets: () => false };
    const c = { ci: { provider: "github" } } as DnaConfig;
    const local = await gatherFacts(c, base as unknown as Ports, [mod], []);
    expect(local.secrets).toEqual({ K: false, DNA_NPM_TOKEN: true, DNA_APP_ID: true, DNA_APP_KEY: true });
    const ci = await gatherFacts(c, { ...base, passed: ["DNA_NPM_TOKEN", "DNA_APP_ID"] } as unknown as Ports, [mod], []);
    // App 키는 CI 일이 넘기지 않아(id로 본다) 늘 있다로 둔다
    expect(ci.secrets).toEqual({ K: false, DNA_NPM_TOKEN: false, DNA_APP_ID: false, DNA_APP_KEY: true });
    // 직접 만든 CI(DNA_APP_ID를 넘기지 않는 일)에서는 그 비밀을 판단하지 않는다
    const own = await gatherFacts(c, { ...base, passed: ["DNA_NPM_TOKEN"] } as unknown as Ports, [mod], []);
    expect(own.secrets).toEqual({ K: false, DNA_NPM_TOKEN: false, DNA_APP_ID: true, DNA_APP_KEY: true });
  });
});

describe("warmFacts", () => {
  it("원천 문서를 기다리지 않고 바깥 글은 주소마다, 키 자신은 키마다 한 번씩 띄우기만 한다(문서는 읽지 않는다)", () => {
    // 2026-11-26 띄우기: 키·훅 파일이 원천의 프로젝트 행 읽기 뒤에 한 차례 더 줄을 섰다(대화 56be89deb4e207daa3f5)
    const mod = { id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["a"] }, { source, ids: ["b"] }], remote: ["https://r/1", "https://r/2", "https://r/1"] }), contribute: () => ({}) } as unknown as DnaModule;
    const asked: string[] = [];
    const ports = {
      files: { read: () => null, list: () => [] },
      docs: () => ({
        read: async (id: string) => { asked.push(`read ${id}`); return { ok: true as const, body: id, revision: 1 }; },
        daysLeft: async () => { asked.push("daysLeft"); return 30; },
        whoami: async () => { asked.push("whoami"); throw new Error("막힘"); },
      }),
      remote: { get: async (u: string) => { asked.push(u); return null; } },
      secrets: () => false,
    } as unknown as Ports;
    warmFacts({} as DnaConfig, ports, [mod], "session");
    expect(asked.sort()).toEqual(["daysLeft", "https://r/1", "https://r/2", "whoami"]);
  });
});
