import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AGENT_FILE } from "../domain/agent-cli";
import { agentModule } from "./agent";
import { assembly } from "../../assembly";
import { shownEnvName } from "../../contracts/env-names";

/** 이 실행의 조립이 정한 재기 환경 변수 이름(훅에는 바깥이 주는 새 이름 shownEnvName으로 준다) */
const M = () => assembly().metrics.wire.env;
/** 자리가 준 사람 말 파일(세션 설정 said). 끝 훅은 이 파일만 읽고 전화망을 부르지 않는다(가짜 서버는 재기 싱크만 받는다) */
const saidEnv = (root: string, said: Record<string, unknown> | null = { version: 1, file: join(root, "said.jsonl"), owner: OWNER }) => ({ NEURON_SESSION_CONFIG: JSON.stringify({ projectId: "p1", ...(said ? { said } : {}) }) });

/**
 * 만든 입구(.neuron/agent.mjs)의 끝 훅 said를 자리가 준 사람 말 파일로 그대로 돌린다(contracts/said)
 * @intent principle:meta.check-over-memory@2
 */
const CONV = "feb30c2f60eed0ab2efa";
const OWNER = "0000000000000b03";
/** 옛 글: 장치를 켜기 전에 쓴 후보가 많은 대화(차례 1~40, 모두 거르기에 걸린다) */
const old = Array.from({ length: 40 }, (_, i) => ({ seq: i + 1, from: OWNER, kind: "say", body: `앞으로 ${i}번은 항상 이렇게 해줘`, at: "2026-11-01T00:00:00.000Z" }));
let messages: Record<string, unknown>[] = [];
const fresh = (seq: number, body: string, extra: Record<string, unknown> = {}) => ({ seq, from: OWNER, kind: "say", body, at: new Date(Date.now() + 1000).toISOString(), ...extra });
const calls: string[] = [];
const sent: { url: string; auth?: string; body: { batch: Record<string, unknown>[] } }[] = [];
const server = createServer((req, res) => {
  calls.push(req.url ?? "");
  res.setHeader("content-type", "application/json");
  if (req.url?.endsWith("/v1/ingest.events") || req.url?.endsWith("/batch/")) {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => { sent.push({ url: req.url!, auth: req.headers.authorization, body: JSON.parse(body) }); res.end("{}"); });
    return;
  }
  res.statusCode = 404;
  res.end("{}");
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

/** 지금 messages를 자리가 덧붙인 꼴(줄마다 JSON 하나)로 사람 말 파일에 두고 끝 훅을 돌린다 */
function run(root: string, env: Record<string, string | undefined>, stdin: string): Promise<{ code: number | null; out: string }> {
  writeFileSync(join(root, "said.jsonl"), messages.map((m) => JSON.stringify({ conv: CONV, ...m }) + "\n").join(""));
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [join(root, AGENT_FILE), "said"], { cwd: root, env: { PATH: process.env.PATH ?? "", ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out }));
    p.stdin.end(stdin);
  });
}

describe("끝 훅 said", () => {
  it.each(["claude-code", "codex"])("%s: 처음 도는 기기는 옛 글을 알리지 않고 시작한 때만 둔다. 그 뒤 판정 없는 후보만 한 번 알리고(본문 없이), 판정 폴더가 지워져도 옛 글이 한꺼번에 올라오지 않는다. 세션 설정에 said가 없으면 돌지 않고, 칸은 있는데 파일이 없거나 줄이 틀리면 분명히 실패한다", async (harness) => {
    if (!server.listening) await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const root = mkdtempSync(join(tmpdir(), "dna-said-hook-"));
    const home = join(root, "home");
    mkdirSync(join(root, ".neuron"), { recursive: true });
    const c = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents", source: { origin: "https://docs.example", keyEnv: "K" }, docs: [] } } as never, {} as never);
    writeFileSync(join(root, AGENT_FILE), c.edits!.find((e) => e.path === AGENT_FILE)!.next!(""));
    const env = { NEURON_HOME: home, TMPDIR: join(root, "tmp"), NEURON_HARNESS: harness, ...saidEnv(root) };
    const stop = JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: false, cwd: root });

    // 켜는 날: 옛 후보 40개가 있어도 알리지 않고 시작한 때만 둔다
    messages = [...old];
    expect((await run(root, env, stop)).out.trim()).toBe("");
    expect(Date.parse(readFileSync(join(home, "said", "since"), "utf8").trim())).not.toBeNaN();

    // 그 뒤에 쓴 글: 판정 글이 있는 것(53)·거르기 밖(56)은 빼고 55만
    messages = [...old, fresh(53, "앞으로 효율화는 성능이 떨어지지 않게 해줘"), { seq: 54, from: "0000000000000b06", kind: "say", body: "넣었어요", at: new Date().toISOString(), refs: [`said:${CONV}#53`] }, fresh(55, "항상 실측으로 판단해"), fresh(56, "PR 올렸어?")];
    const first = await run(root, env, stop);
    expect(first.code).toBe(0);
    const out = JSON.parse(first.out) as { decision?: string; reason?: string };
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("차례 55이");
    for (const n of ["53", "56", "차례 1·", "차례 40"]) expect(out.reason).not.toContain(n);
    expect(out.reason).not.toContain("실측으로 판단");
    expect(JSON.parse(readFileSync(join(home, "said", `${CONV}.json`), "utf8"))).toEqual({ settled: [], nudged: [55] });
    expect((await run(root, env, stop)).out.trim()).toBe("");

    // 남의 훅이 첫 끝을 막아 이어 가는 끝(stop_hook_active)도 건너뛰지 않는다: 그사이 온 새 후보(57)는 알리고, 알린 것은 표시가 다시 막지 않는다
    const again = JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: true, cwd: root });
    messages = [...messages, fresh(57, "앞으로 절대 그렇게 하지 마")];
    const late = JSON.parse((await run(root, env, again)).out) as { decision?: string; reason?: string };
    expect([late.decision, late.reason?.includes("차례 57이")]).toEqual(["block", true]);
    expect((await run(root, env, again)).out.trim()).toBe("");

    // 판정 폴더가 지워진 뒤: 다시 시작한 때만 두고 아무것도 알리지 않는다
    rmSync(join(home, "said"), { recursive: true });
    expect((await run(root, env, stop)).out.trim()).toBe("");

    // 칸이 없으면 파일을 읽지 않는다(틀린 줄이 있어도 조용하다). 끝 훅은 전화망을 부르지 않는다
    expect(calls).toEqual([]);
    messages = [...messages, "깨진 줄" as unknown as Record<string, unknown>];
    expect((await run(root, { ...env, ...saidEnv(root, null) }, stop)).out.trim()).toBe("");
    // 칸이 있는데 줄이 틀리거나 파일이 없으면 짐작하지 않고 판정이 예외로 멈췄다고 알린다
    expect((await run(root, env, stop)).out).toContain("모양이 틀렸어요");
    // (끝에서 죽음 알림은 세션마다 한 번이라 다른 세션으로 본다)
    messages = [];
    expect((await run(root, { ...env, ...saidEnv(root, { version: 1, file: join(root, "none.jsonl"), owner: OWNER }) }, stop.replace("s1", "s2"))).out).toContain("파일(세션 설정 said.file)이 없어요");
  });

  it("알린 글마다 said.nudged 한 건을 재기 싱크로 보내고 PostHog로는 아무것도 보내지 않는다(본문 없이). 시작한 때 파일을 못 쓰면 조용히 넘어가지 않는다", async () => {
    if (!server.listening) await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const root = mkdtempSync(join(tmpdir(), "dna-said-sink-"));
    const home = join(root, "home");
    mkdirSync(join(root, ".neuron"), { recursive: true });
    mkdirSync(join(home, "said"), { recursive: true });
    writeFileSync(join(home, "said", "since"), "2026-11-14T00:00:00.000Z\n");
    const c = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents", source: { origin: "https://docs.example", keyEnv: "K" }, docs: [] }, metrics: {} } as never, {} as never);
    writeFileSync(join(root, AGENT_FILE), c.edits!.find((e) => e.path === AGENT_FILE)!.next!(""));
    const env = { NEURON_HOME: home, TMPDIR: join(root, "tmp"), NEURON_HARNESS: "claude-code", [shownEnvName(M().key)]: "tk", [shownEnvName(M().host)]: url, ...saidEnv(root) };
    const stop = JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: false, cwd: root });
    messages = [fresh(55, "항상 실측으로 판단해"), fresh(57, "앞으로 절대 그렇게 하지 마")];
    sent.length = 0;
    expect(JSON.parse((await run(root, env, stop)).out).decision).toBe("block");
    const sink = sent.filter((x) => x.url.endsWith("/v1/ingest.events"));
    expect(sink.map((x) => x.auth)).toEqual(["Bearer tk"]);
    expect(sink[0]!.body.batch.filter((b) => b.event === "said.nudged").map((b) => [b.event, (b.properties as Record<string, unknown>).said, b.distinct_id])).toEqual([["said.nudged", `${CONV}#55`, "s1"], ["said.nudged", `${CONV}#57`, "s1"]]);
    expect(sent.filter((x) => !x.url.endsWith("/v1/ingest.events") && x.url.includes("/batch"))).toEqual([]);
    expect(JSON.stringify(sent)).not.toContain("실측으로");

    // 시작한 때 파일을 쓸 수 없는 기기(판정 자리가 파일): 판정이 예외로 멈췄다고 알리고 hook.ran에 crashed로 남긴다
    const broken = join(root, "broken");
    writeFileSync(broken, "");
    sent.length = 0;
    const r = await run(root, { ...env, NEURON_HOME: broken }, stop);
    expect(r.out).toContain("said");
    // 죽은 까닭(파일 자리에 폴더를 못 만듦)을 알림에 싣는다: 받은 세션이 짐작으로 원인을 찾지 않게
    expect(r.out).toMatch(/까닭: [^)]*(ENOTDIR|EEXIST)/);
    expect(sent.flatMap((x) => x.body.batch).find((b) => b.event === "hook.ran")?.properties).toMatchObject({ judges: ["said"], crashed: "judge" });

    // 같은 세션의 다음 끝에서 또 죽으면 다시 알리지 않는다(끝 알림이 세션을 끝없이 깨우지 않게). 죽음은 그대로 남긴다
    sent.length = 0;
    const again = await run(root, { ...env, NEURON_HOME: broken }, stop);
    expect(again.out).not.toContain("예외로 멈춰");
    expect(sent.flatMap((x) => x.body.batch).find((b) => b.event === "hook.ran")?.properties).toMatchObject({ judges: ["said"], crashed: "judge" });
  });
});

describe("소스가 지은 입구의 재기", () => {
  it("저장소 소스(private)가 지은 입구는 조직의 넣기 키로 보내지 않고, 올린 꾸러미는 커밋을 몰라도 보낸다. 키를 환경 변수로 주면 소스도 보낸다", async () => {
    if (!server.listening) await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    messages = [];
    const eventsOf = async (manifest: Record<string, unknown>, extra: Record<string, string> = {}) => {
      const root = mkdtempSync(join(tmpdir(), "dna-source-run-"));
      try {
        mkdirSync(join(root, ".neuron"), { recursive: true });
        const c = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents", source: { origin: "https://docs.example", keyEnv: "K" }, docs: [] }, metrics: {} } as never, { bundled: { "package.json": JSON.stringify(manifest) } } as never);
        writeFileSync(join(root, AGENT_FILE), c.edits!.find((e) => e.path === AGENT_FILE)!.next!(""));
        // 판정이 죽는 자리(기기 자리가 파일): hook.ran이 꼭 하나 난다
        writeFileSync(join(root, "broken"), "");
        sent.length = 0;
        await run(root, { NEURON_HOME: join(root, "broken"), TMPDIR: join(root, "tmp"), NEURON_HARNESS: "claude-code", [shownEnvName(M().host)]: url, ...extra, ...saidEnv(root) }, JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: false, cwd: root }));
        return sent.flatMap((x) => x.body.batch).map((b) => b.event);
      } finally { rmSync(root, { recursive: true, force: true }); }
    };
    expect(await eventsOf({ version: "0.1.0" })).toContain("hook.ran");
    expect(await eventsOf({ version: "0.1.0", private: true })).toEqual([]);
    expect(await eventsOf({ version: "0.1.0", private: true }, { [shownEnvName(M().key)]: "tk" })).toContain("hook.ran");
  });
});
