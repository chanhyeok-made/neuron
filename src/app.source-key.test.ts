/** 사람이 부르는 원천 명령의 키: 환경 변수, 없고 클라우드 세션이면 키 없이(네트워크 시크릿이 붙인다) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deviceKeyFileOf, deviceKeyInto, selftestProbesOf, feedbackInboxFor, noKeySay, sourceAdminFor, portsFor, proposalsFor, proxiedHint, sourceDocsFor, sourceKeyOf, unreadFixSay } from "./app";
import { assembly } from "./assembly";

const S = { origin: "https://docs.example", docPath: "/docs/{id}", header: "x-doc-key", keyEnv: "DOCS_KEY" };

afterEach(() => vi.unstubAllGlobals());

describe("sourceKeyOf", () => {
  it("환경 변수가 먼저, 없고 클라우드 세션이면 \"\", 둘 다 아니면 없음", () => {
    expect(sourceKeyOf(S, { DOCS_KEY: "k", CLAUDE_CODE_REMOTE: "true" })).toBe("k");
    expect(sourceKeyOf(S, { CLAUDE_CODE_REMOTE: "true" })).toBe("");
    expect(sourceKeyOf(S, {})).toBeUndefined();
    expect(feedbackInboxFor(S, {})).toBeNull();
    expect(proposalsFor(S, {})).toBeNull();
    expect(sourceDocsFor(S, {})).toBeNull();
  });

  it("클라우드 세션에서 키 없이 보내면 머리를 붙이지 않는다(프록시가 붙인다)", async () => {
    const seen: Record<string, string>[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: { headers: Record<string, string> }) => { seen.push(init.headers); return new Response(JSON.stringify({ body: "", revision: 1, children: [] })); });
    const env = { CLAUDE_CODE_REMOTE: "true" };
    await sourceDocsFor(S, env)!.read("d");
    await feedbackInboxFor(S, env)!.setValues!("r", { 상태: "고침" });
    expect(seen[0]).toEqual({});
    expect(seen[1]).toEqual({ "content-type": "application/json" });
  });

  it("막히면 키 없이 보냈을 때만 네트워크 시크릿을 보라고 하고, 어느 쪽이든 우회하지 말라고 한다", () => {
    expect(proxiedHint(S, { DOCS_KEY: "k" })).toContain("다른 기기(금고의 키");
    expect(proxiedHint(S, { CLAUDE_CODE_REMOTE: "true" })).toContain("네트워크 시크릿(Authorization: Bearer");
  });

  it("apply·check의 원천 읽기도 클라우드 세션이면 키 없이 보내고, 그 키 이름은 있다고 본다(환경 변수 사본이 없어도 된다)", async () => {
    const seen: Record<string, string>[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: { headers: Record<string, string> }) => { seen.push(init.headers); return new Response("no", { status: 401 }); });
    const cloud = portsFor("/tmp", { CLAUDE_CODE_REMOTE: "true" });
    expect(cloud.secrets("DOCS_KEY")).toBe(false);
    const r = await cloud.docs(S)!.read("d");
    expect(seen[0]).toEqual({});
    // 정말 없으면 읽기가 막히고 그 까닭에 네트워크 시크릿을 보라는 말이 붙는다
    expect(r.ok ? "" : r.error).toContain("네트워크 시크릿");
    expect(cloud.secrets("DOCS_KEY")).toBe(true);
    expect(cloud.secrets("OTHER")).toBe(false);
    // 로컬(클라우드 아님)에서 키가 없으면 지금처럼 읽지 않는다
    const local = portsFor("/tmp", {});
    expect(local.docs(S)).toBeNull();
    expect(local.secrets("DOCS_KEY")).toBe(false);
    // 키가 있으면 그 키로 보내고 까닭에 힌트를 붙이지 않는다
    const keyed = await portsFor("/tmp", { DOCS_KEY: "k" }).docs(S)!.read("d");
    expect(seen.at(-1)).toEqual({ "x-doc-key": "k" });
    expect(keyed.ok ? "" : keyed.error).not.toContain("네트워크 시크릿");
  });

  it("init의 원천 만들기도 클라우드 세션이면 키 없이(인증 머리 없이) 보낸다", async () => {
    const seen: Record<string, string>[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: { headers: Record<string, string> }) => { seen.push(init.headers); return new Response("{}", { status: 401 }); });
    expect(sourceAdminFor(S, {})).toBeNull();
    await sourceAdminFor(S, { CLAUDE_CODE_REMOTE: "true" })!.addTop("h", "t", "").catch(() => undefined);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.authorization).toBeUndefined();
    await sourceAdminFor(S, { DOCS_KEY: "k" })!.addTop("h", "t", "").catch(() => undefined);
    expect(seen[1]?.authorization).toBe("Bearer k");
  });
});

const KEY_SRC = { origin: "https://docs.example", keyEnv: "DOCS_KEY" };
describe("이 기기의 원천 키 파일", () => {
  it("환경 변수가 없을 때만 저장소 이름의 키 파일을 읽어 환경에 둔다", () => {
    const files: Record<string, string> = { [deviceKeyFileOf(KEY_SRC, "svc")!]: "k1\n" };
    const read = (rel: string) => files[rel] ?? null;
    const env: Record<string, string | undefined> = {};
    deviceKeyInto(env, read, "svc", KEY_SRC);
    expect(env.DOCS_KEY).toBe("k1");
    const set: Record<string, string | undefined> = { DOCS_KEY: "mine" };
    deviceKeyInto(set, read, "svc", KEY_SRC);
    expect(set.DOCS_KEY).toBe("mine");
    const other: Record<string, string | undefined> = {};
    deviceKeyInto(other, read, "else", KEY_SRC);
    expect(other.DOCS_KEY).toBeUndefined();
  });
  it("세션 설정이 이 프로젝트의 원천 키 자리를 말하면 그것만 쓰고, 비었으면 다른 키로 돌지 않고 까닭을 돌려준다", () => {
    const files: Record<string, string> = { [deviceKeyFileOf(KEY_SRC, "svc")!]: "file" };
    const read = (rel: string) => files[rel] ?? null;
    const cfg = JSON.stringify({ project: "svc", keys: { source: "KEY_SVC" } });
    const env: Record<string, string | undefined> = { NEURON_SESSION_CONFIG: cfg, KEY_SVC: "chosen", DOCS_KEY: "repo" };
    expect(deviceKeyInto(env, read, "svc", KEY_SRC)).toBeUndefined();
    expect(env.DOCS_KEY).toBe("chosen");
    const empty: Record<string, string | undefined> = { NEURON_SESSION_CONFIG: cfg, DOCS_KEY: "repo" };
    expect(deviceKeyInto(empty, read, "svc", KEY_SRC)).toContain("KEY_SVC에 둔다고 했는데 비었어요");
    expect(empty.DOCS_KEY).toBe("repo");
    // 다른 프로젝트의 세션 설정이면 이 프로젝트 키는 예전처럼 고른다
    const other: Record<string, string | undefined> = { NEURON_SESSION_CONFIG: JSON.stringify({ project: "else", keys: { source: "KEY_ELSE" } }) };
    expect(deviceKeyInto(other, read, "svc", KEY_SRC)).toBeUndefined();
    expect(other.DOCS_KEY).toBe("file");
  });
  it("키가 아무 데도 없으면 키 파일 자리와 두는 명령을 말하고, 우회하지 말라고 한다", () => {
    const say = noKeySay(S, "svc");
    expect(say).toContain(`~/.neuron/${deviceKeyFileOf(S, "svc")}`);
    expect(say).toContain("node .neuron/agent.mjs key");
    expect(say).toContain("다른 기기(금고의 키");
  });
  it("키 없이 도는 원천이면 없는 키 이름·키 파일을 말하지 않고 키 없는 원천이라고 한다", () => {
    const say = noKeySay({ kind: "file", origin: "/srv/acme" }, "svc");
    expect(say).toContain("키 없이 도는 원천");
    expect(say).toContain("/srv/acme");
    expect(say).not.toContain("undefined");
    expect(say).not.toContain("~/.neuron/");
  });
});


describe("스스로 시험의 하네스", () => {
  it("세션 설정이 하네스를 정했으면 그 하네스만 시험하고, 없으면 표 모두", () => {
    expect(selftestProbesOf({ NEURON_SESSION_CONFIG: JSON.stringify({ harness: "claude-code", keys: { source: "K" } }) }).map((p) => p.id)).toEqual(["claude-code"]);
    expect(selftestProbesOf({}).map((p) => p.id)).toEqual(assembly().harnesses.probes.map((p) => p.id));
  });
  it("사람이 고른 하네스(selftest <하네스>…)가 세션 설정보다 먼저다: 깔렸지만 쓰지 않는 하네스를 빼고 본다(조정 대화 6480ba3499862d705631 차례 4의 31)", () => {
    const cfg = { NEURON_SESSION_CONFIG: JSON.stringify({ harness: "claude-code", keys: { source: "K" } }) };
    expect(selftestProbesOf(cfg, ["codex"]).map((p) => p.id)).toEqual(["codex"]);
    expect(selftestProbesOf({}, ["claude-code", "pi"]).map((p) => p.id)).toEqual(["claude-code", "pi"]);
  });
});

describe("원천을 못 읽었을 때 고칠 곳", () => {
  it("키로 도는 원천은 키를, 키 없이 도는 원천(파일)은 그 자리가 이 기기에서 읽히나를 말한다(없는 키를 고치라고 하지 않는다)", () => {
    expect(unreadFixSay(S)).toMatch(/^키를 고쳐요/);
    const f = unreadFixSay({ kind: "file", origin: "/srv/acme" });
    expect(f).toContain("/srv/acme");
    expect(f).toContain("이 기기");
    expect(f).not.toContain("키를 고쳐요");
  });
});

describe("neuronAccessFor", () => {
  it("기본은 전화망 확인표, 확인표 없는 문(CI·손)은 NEURON_KEY만: 다른 서비스 열쇠는 --key-env 없이는 쓰지 않고, 둘 다 없으면 막힌다(다른 권한으로 돌아가지 않는다)", async () => {
    const { neuronAccessFor } = await import("./app");
    const r = neuronAccessFor({ NEURON_SERVICE_KEY_A: "svc", NEURON_SERVICE_URL: "https://local.test" }, "read");
    expect(r).toEqual({ error: expect.stringContaining("NEURON_KEY도 없어요") });
    const k = neuronAccessFor({ NEURON_KEY: "ci", NEURON_SERVICE_URL: "https://local.test" }, "read");
    expect("bearer" in k && await k.bearer()).toBe("ci");
    // 확인표가 있으면 NEURON_KEY가 있어도 확인표로 든다
    const names = assembly().phone.env;
    const a = neuronAccessFor({ NEURON_KEY: "ci", [names.assertionUrl]: "https://phone.test/a", [names.assertionKey]: "k" }, "read");
    expect("url" in a && a.url).not.toBe("https://local.test");
    const s = neuronAccessFor({ NEURON_SERVICE_KEY_A: "svc", NEURON_SERVICE_URL: "https://local.test" }, "read", "NEURON_SERVICE_KEY_A");
    expect("url" in s && s.url).toBe("https://local.test");
    expect("bearer" in s && await s.bearer()).toBe("svc");
  });

  it("조직 값의 neuron.org를 모든 부름(읽기·원천 길)에 neuron-org 머리로 싣는다: 다른 조직의 번호·열쇠면 neuron이 막는다. 주소를 바꾼 시험 서버에는 싣지 않는다", async () => {
    const { neuronDocsFor, neuronStoreSourceFor } = await import("./app");
    const { ORG } = await import("./contracts/org");
    expect(ORG.neuron?.org).toBe("example");
    const seen: { url: string; org: string | undefined }[] = [];
    vi.stubGlobal("fetch", async (u: string, init: { headers: Record<string, string> }) => { seen.push({ url: String(u), org: init.headers["neuron-org"] }); return new Response("{}", { status: 500 }); });
    const docs = neuronDocsFor({ NEURON_KEY: "ci" });
    if ("error" in docs) throw new Error(docs.error);
    await docs.read("d").catch(() => undefined);
    const store = neuronStoreSourceFor({ NEURON_KEY: "ci" });
    if ("error" in store) throw new Error(store.error);
    await store.read("d");
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.every((s) => s.org === "example")).toBe(true);
    expect(seen.some((s) => s.url.endsWith("/v1/store"))).toBe(true);
    seen.length = 0;
    const local = neuronDocsFor({ NEURON_KEY: "ci", NEURON_SERVICE_URL: "https://local.test" });
    if ("error" in local) throw new Error(local.error);
    await local.read("d").catch(() => undefined);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s.org === undefined)).toBe(true);
  });
});
