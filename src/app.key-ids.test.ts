/**
 * 원천 사본 자리와 키 이름(contracts/key-ids): 띄운 쪽이 시도마다 창구 주소와 표를 새로 줘도, 같은 진짜 키라고 이름을 주면 지난 사본에 기댄다.
 * 2026-11-13 이식 저장소 기록: 시작 훅 증거가 빠진 시도 하나는 prepare --hook이 프로젝트 목록을 읽다 429 세 번으로 멈춘 것(사본 자리가 시도마다 새로 생겨 비었다)
 * @intent principle:data.fail-loudly@1
 */
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assembly } from "./assembly";
import { neuronSeatDocsFor, sourceDocsFor, useSourceSnapshots } from "./app";
import { KEY_IDS_ENV } from "./contracts/key-ids";
import { snapshotPolicyOf, type StaleUse } from "./setup/domain/source-snapshot";

const S = { origin: "https://docs.test", originEnv: "DOCS_ORIGIN", docPath: "/docs/{id}", header: "x-docs-key", keyEnv: "DOCS_KEY" };
/** 시도 하나의 세션 env: 창구 주소(포트)와 표가 시도마다 새로, 이름은 띄운 쪽이 준 것 */
const attempt = (port: number, ticket: string, id?: string) => ({
  DOCS_ORIGIN: `http://127.0.0.1:${port}/o/docs-origin`,
  DOCS_KEY: ticket,
  ...(id ? { [KEY_IDS_ENV]: JSON.stringify({ [ticket]: id }) } : {}),
});

let dir = "";
let stale: StaleUse[] = [];
/** 새 시도(새 실행): 한 실행 안의 읽기 답은 실행마다 새로다 */
const run = () => useSourceSnapshots({ dir, policy: snapshotPolicyOf("prepare", new Set(), true), onStale: (s) => stale.push(s) });
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dna-key-ids-"));
  stale = [];
  run();
});
afterEach(() => {
  useSourceSnapshots(null);
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const answers = (status: number) => vi.stubGlobal("fetch", async () => (status === 200 ? new Response(JSON.stringify({ body: "목록", revision: 3 })) : new Response("Too Many Requests", { status })));

describe("원천 사본 자리: 띄운 쪽이 준 키 이름", () => {
  it("창구 주소와 표가 바뀌어도 같은 이름이면 앞 시도의 사본으로 429를 넘긴다", async () => {
    answers(200);
    expect((await sourceDocsFor(S, attempt(51001, "mbd_a_DOCS_KEY", "dna/docs-key-dna"))!.read("list")).ok).toBe(true);
    answers(429);
    run();
    const r = await sourceDocsFor(S, attempt(51002, "mbd_b_DOCS_KEY", "dna/docs-key-dna"))!.read("list");
    expect(r.ok && r.body).toBe("목록");
    expect(stale.map((s) => s.id)).toEqual(["list"]);
  });

  it("이름이 다르면(다른 진짜 키) 사본을 나눠 받지 않고 분명히 실패한다", async () => {
    answers(200);
    await sourceDocsFor(S, attempt(51001, "mbd_a_DOCS_KEY", "dna/docs-key-dna"))!.read("list");
    answers(429);
    run();
    const r = await sourceDocsFor(S, attempt(51002, "mbd_b_DOCS_KEY", "meadow/docs-key-meadow"))!.read("list");
    expect(r.ok).toBe(false);
    expect(stale).toEqual([]);
  });

  it("이름이 없으면 지금처럼 주소와 키로 가른다: 시도마다 바뀌면 기댈 사본이 없다", async () => {
    answers(200);
    await sourceDocsFor(S, attempt(51001, "mbd_a_DOCS_KEY"))!.read("list");
    answers(429);
    run();
    expect((await sourceDocsFor(S, attempt(51002, "mbd_b_DOCS_KEY"))!.read("list")).ok).toBe(false);
    // 주소와 키가 같으면(손으로 연 세션) 이름 없이도 지난 사본에 기댄다
    run();
    expect((await sourceDocsFor(S, attempt(51001, "mbd_a_DOCS_KEY"))!.read("list")).ok).toBe(true);
  }, 15_000);
});

describe("neuron 사본 자리: 번호와 확인표 창구 열쇠", () => {
  it("번호가 있으면 창구 열쇠가 바뀌어도 한 자리이고, 번호가 없으면 이번 띄우기에만 쓰는 자리(once-)로 드러난다", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed"); });
    const names = assembly().phone.env;
    const read = async (seat: string, number?: string) => {
      run();
      const d = neuronSeatDocsFor({ [names.assertionUrl]: "http://127.0.0.1:9/assert", [names.assertionKey]: seat, ...(number ? { [names.number]: number } : {}) });
      if ("error" in d) throw new Error(d.error);
      await d.read("list").catch(() => null);
    };
    await read("seat-1", "00000000000000a1");
    await read("seat-2", "00000000000000a1");
    expect(readdirSync(dir)).toEqual([expect.stringMatching(/^[0-9a-f]{16}$/)]);
    await read("seat-3");
    expect(readdirSync(dir).filter((n) => n.startsWith("once-"))).toEqual([expect.stringMatching(/^once-[0-9a-f]{16}$/)]);
    expect(readdirSync(dir)).toHaveLength(2);
  }, 60_000);
});
