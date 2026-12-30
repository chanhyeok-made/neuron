/**
 * 틀만으로 선다: 우리 것이 아닌 조립(시험용 가짜, src/__fixtures__/fake-assembly.ts)을 틀의 문(src/frame.ts)에 주면 이 저장소의 코드를 고치지 않고 틀이 선다.
 * - 선언 파일의 문(defineConfigWith)은 그 조립의 원천 종류 표로 선언을 푼다: 가짜 종류는 받고 그 조립이 모르는 종류는 막는다
 * - 명령의 입구(runCli)는 그 조립의 이름(전화기 환경 변수)과 그 입구가 준 조직 값으로 돈다. 준 조직 값(NEURON_ORG)이 있으면 그것이 이긴다(0.382.0~0.389.0에는 소리 없이 버려졌다)
 * - 틀 밖의 저장 종류(src/__fixtures__/fake-store-kind.ts)는 문만 가져와 원천 칸 한 줄을 짓고, 틀의 원천 계약 시험을 그대로 통과하며 입구 스크립트에 옮겨 실려 돈다
 * 조정 전화 대화 db1ba94f22412fb1663d 차례 28의 끝난 기준, 대화 76bf7680a066959c2b71 차례 37의 끝난 기준 3
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:meta.layers@4 principle:data.fail-loudly@1
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAKE_ASSEMBLY, FAKE_ORG } from "./__fixtures__/fake-assembly";
import { FAKE_STORE_SOURCE, fakeMemoryStore } from "./__fixtures__/fake-store-kind";
import { storeAnswer } from "./source/adapters/store-wire";
import { defineConfigWith } from "./frame";
import { PLAIN_PARTS } from "./setup/adapters/part-store";
import { sourceStoreContract } from "./setup/adapters/__fixtures__/store-contract";
import { embedFunctions, wireFunctions, wireRuntime } from "./setup/domain/script";
import { sourceContract } from "./source/adapters/__fixtures__/source-contract";

const ENTRY = fileURLToPath(new URL("./__fixtures__/fake-entry.ts", import.meta.url));
// 시험 폴더(tmp)에서는 tsx가 풀리지 않아 이 저장소의 로더를 주소로 준다
const TSX = import.meta.resolve("tsx");
const repo = () => {
  const cwd = mkdtempSync(join(tmpdir(), "dna-frame-"));
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(cwd, "neuron.config.ts"), `export default { project: { name: "demo" } };\n`);
  return cwd;
};
const run = (args: string[], env: Record<string, string> = {}) => {
  const cwd = repo();
  return spawnSync(process.execPath, ["--import", TSX, ENTRY, ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, ...env } });
};

describe("틀만으로 선다(가짜 조립)", () => {
  it("선언 파일의 문은 그 조립의 원천 종류로 푼다", () => {
    const defineConfig = defineConfigWith(FAKE_ASSEMBLY);
    expect(defineConfig({ project: { name: "demo" }, intent: { source: { origin: "/x" } } } as never).intent?.source).toMatchObject({ kind: "plain", origin: "/x" });
    expect(() => defineConfig({ project: { name: "demo" }, intent: { source: { kind: "other" } } } as never)).toThrow("원천 종류 other를 읽는 어댑터가 이 판에 없어요(있는 것: plain)");
  });

  it("명령은 그 조립의 전화기 이름으로 말한다", () => {
    const r = run(["said", "0123456789abcdef0123#1", "--not-rule", "--why", "시험"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("사람 글을 확인할 전화기가 없어요(없는 환경 변수 FAKE_URL·FAKE_NUMBER·FAKE_KEY·FAKE_PHONE·FAKE_CONV)");
  }, 60_000);

  it("조직 값은 그 입구가 준 기본값으로 돈다", () => {
    // 표에 없는 제품을 물으면 그 조직의 조정을 댄다(제품 표는 이 시험이 주지 않는다)
    const r = run(["owner", "zzz"]);
    expect(r.stdout + r.stderr).toContain(`조정(${FAKE_ORG.people.coordinator})`);
  }, 60_000);

  it("준 조직 값(NEURON_ORG)이 있으면 그것으로 돈다", () => {
    const given = { ...FAKE_ORG, name: "beta", people: { ...FAKE_ORG.people, coordinator: "beta-coord" } };
    const r = run(["owner", "zzz"], { NEURON_ORG: JSON.stringify(given) });
    expect(r.stdout + r.stderr).toContain("조정(beta-coord)");
    expect(r.stdout + r.stderr).not.toContain(FAKE_ORG.people.coordinator);
  }, 60_000);
});

describe("조직 값을 아직 안 줌(입구의 기본값 null)", () => {
  const UNSET = fileURLToPath(new URL("./__fixtures__/unset-entry.ts", import.meta.url));
  const runUnset = (args: string[], env: Record<string, string> = {}) => {
    const cwd = repo();
    return { cwd, r: spawnSync(process.execPath, ["--import", TSX, UNSET, ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, ...env } }) };
  };

  it("다른 명령은 짐작한 조직으로 돌지 않고 조직 값을 달라고 멈춘다", () => {
    for (const args of [["init"], ["owner", "zzz"]]) {
      const { r } = runUnset(args);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("neuron 조직 값을 아직 주지 않았어요: 조직 값 파일을 NEURON_ORG로 줘요");
      expect(r.stderr).toContain("home new <이름> --source");
    }
  }, 60_000);

  it("declared --json은 선언 파일이 없는 자리면 조직 값 없이도 null로 답한다(세션 생성기 약속)", () => {
    const declaredHere = runUnset(["declared", "--json"]).r;
    expect(declaredHere.status).toBe(1); // 선언이 있으면 조직 값 없이 풀지 않는다
    const r = runUnset(["declared", "--json", "--root", mkdtempSync(join(tmpdir(), "dna-unset-bare-"))]).r;
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("null");
  }, 60_000);

  it("home new는 원천 선언(--source)을 받아 조직 값 없이 집을 세운다. 원천을 주지 않으면 그것을 달라고 멈춘다", () => {
    const { r } = runUnset(["home", "new", "acme", "--source", JSON.stringify({ kind: "file", origin: mkdtempSync(join(tmpdir(), "dna-unset-home-")) }), "--json"]);
    expect(r.stderr).toBe("");
    const out = JSON.parse(r.stdout) as { ok: boolean; home: { principles: { topic: string }[]; source: { kind: string } } };
    expect(out.ok).toBe(true);
    expect(out.home.principles.map((p) => p.topic)).toEqual(["principles"]);
    expect(out.home.source.kind).toBe("file");
    const bare = runUnset(["home", "new", "acme"]).r;
    expect(bare.status).toBe(1);
    expect(bare.stderr).toContain("조직 값을 아직 주지 않았으면 --source로 세울 원천을 줘요");
  }, 60_000);

  it("조직 값을 주면(NEURON_ORG) 그것으로 돈다", () => {
    const given = { ...FAKE_ORG, home: { ...FAKE_ORG.home, source: { kind: "file", origin: mkdtempSync(join(tmpdir(), "dna-unset-given-")) } } };
    const r = runUnset(["owner", "zzz"], { NEURON_ORG: JSON.stringify(given) }).r;
    expect(r.stdout + r.stderr).toContain(`조정(${FAKE_ORG.people.coordinator})`);
  }, 60_000);
});

describe("초안 조직 값(home 없이 neuron 조직만, 대화 8fef9ce81b4713b6cd5b 차례 1)", () => {
  const DRAFT = fileURLToPath(new URL("./__fixtures__/draft-entry.ts", import.meta.url));
  // 가짜 neuron: 확인표(POST /assert)와 원천 길(POST /v1/store)을 메모리 저장 하나로 답하고, 부름마다 neuron-org 머리를 적는다
  const orgs: (string | undefined)[] = [];
  const neuron = createServer(async (req, res) => {
    let raw = "";
    for await (const ch of req) raw += ch;
    const json = (x: unknown) => res.end(JSON.stringify(x));
    if (req.url === "/assert") return json({ token: "t", exp: new Date(Date.now() + 600_000).toISOString() });
    orgs.push(req.headers["neuron-org"] as string | undefined);
    const a = await storeAnswer(fakeMemoryStore({ where: "mem:draft", conf: {} }, 0), (JSON.parse(raw) as { call: never }).call);
    return json(a.error !== undefined ? { error: a.error } : { json: a.json });
  });
  const draftOf = (at: string, org: string | undefined = "o-test") => JSON.stringify({ name: "KOS", people: FAKE_ORG.people, neuron: { url: at, aud: "neuron", ...(org ? { org } : {}) } });
  /** 조직 값을 주지 않는 입구로 돌린다(조직 값 계약을 가져오면 그 입구에서 멈춘다: 초안 길이 조직 값을 읽지 않는다는 증거) */
  const runDraft = (args: string[], at: string, org?: string) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const cwd = repo();
    const p = spawn(process.execPath, ["--import", TSX, DRAFT, ...args], { cwd, env: { PATH: process.env.PATH ?? "", HOME: cwd, NEURON_ORG: draftOf(at, org), FAKE_ASSERTION_URL: `${at}/assert`, FAKE_ASSERTION_KEY: "seat" } });
    let stdout = "", stderr = "";
    p.stdout.on("data", (d) => { stdout += d; });
    p.stderr.on("data", (d) => { stderr += d; });
    p.on("close", (status) => done({ status, stdout, stderr }));
  });
  let at = "";
  beforeAll(async () => { await new Promise<void>((r) => neuron.listen(0, "127.0.0.1", r)); at = `http://127.0.0.1:${(neuron.address() as AddressInfo).port}`; });
  afterAll(() => { neuron.close(); });

  it("home new는 초안의 neuron 조직에 집을 세우고, 답의 home에 source를 싣지 않는다", async () => {
    const r = await runDraft(["home", "new", "KOS", "--json"], at);
    expect(r.stderr).toBe("");
    const out = JSON.parse(r.stdout) as { ok: boolean; home: Record<string, unknown> & { principles: { topic: string }[] } };
    expect(out.ok).toBe(true);
    expect(out.home.principles.map((p) => p.topic)).toEqual(["principles"]);
    expect(out.home.source).toBeUndefined();
    expect(orgs.length).toBeGreaterThan(0);
    expect(new Set(orgs)).toEqual(new Set(["o-test"]));
  }, 60_000);

  it("다른 명령·--source는 초안으로 돌지 않고, neuron.org가 없는 초안은 틀렸다고 멈춘다", async () => {
    const other = await runDraft(["owner", "zzz"], at);
    expect(other.status).toBe(1);
    expect(other.stderr).toContain("집(home)이 없는 초안이라 home new만 돌아요");
    const src = await runDraft(["home", "new", "KOS", "--source", "{}"], at);
    expect(src.status).toBe(1);
    expect(src.stderr).toContain("--source를 빼요");
    const noOrg = await runDraft(["home", "new", "KOS"], at, "");
    expect(noOrg.status).toBe(1);
    expect(noOrg.stderr).toContain("neuron.org가 없어요");
  }, 60_000);
});

describe("틀 밖의 저장 종류(가짜 메모리 저장)", () => {
  const FAKE = FAKE_STORE_SOURCE;
  let n = 0;
  /** 새 자리 하나에 집을 세운 것: 세우기도 원천 칸 한 줄이 준 것으로 */
  const fresh = async () => {
    const at = { origin: `mem:${process.pid}-${++n}`, key: "" };
    const home = await FAKE.admin(at).makeHome!(".dna");
    if (!home.ok) throw new Error(home.error);
    return { at, home: home.id, source: FAKE.adapter({} as never, at) };
  };

  it("문만 가져온다", () => {
    const text = readFileSync(fileURLToPath(new URL("./__fixtures__/fake-store-kind.ts", import.meta.url)), "utf8");
    expect([...text.matchAll(/^import[^;]*?from "([^"]+)";/gms)].map((m) => m[1])).toEqual(["../frame"]);
  });

  sourceContract("틀 밖의 저장 종류", async () => { const f = await fresh(); return { source: f.source, home: f.home }; }, true);
  sourceStoreContract([["틀 밖의 저장 종류", async () => { const f = await fresh(); return FAKE.store(f.at, f.home, f.source); }, PLAIN_PARTS]]);

  it("원천 길이 입구 스크립트에 옮겨 실려 그 종류의 짓기로 돈다", () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-fake-store-"));
    const script = join(dir, "probe.mjs");
    writeFileSync(script, [
      embedFunctions([...wireFunctions(FAKE.wire)]),
      wireRuntime(FAKE.wire),
      `const at = { where: "mem:script", conf: {} };`,
      `const top = await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0);`,
      `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top.json.id, title: "메모리", body: "" }, 0)).json);`,
      `await wire.send(at, wire.addFieldsCall(db, [{ name: "상태", type: "select", options: ["씀"] }]), 0);`,
      `await wire.send(at, wire.addCall(db, { title: "한 줄", values: { 상태: "씀" } }), 0);`,
      `const found = wire.rowsOf((await wire.send(at, wire.rowsCall(db, { 상태: "씀" }), 0)).json);`,
      `const away = await wire.send({ where: "/elsewhere", conf: {} }, wire.docCall(db), 0);`,
      `console.log(JSON.stringify({ keyNeeded: wire.keyNeeded(), found: found.map((r) => r.title), away }));`,
    ].join("\n"));
    const r = spawnSync(process.execPath, [script], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(JSON.parse(r.stdout)).toEqual({ keyNeeded: false, found: ["한 줄"], away: { error: "가짜 저장은 mem: 자리만 받아요: /elsewhere", unreached: true } });
  });
});
