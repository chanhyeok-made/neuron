/**
 * init이 원천에 세우다 멈춘 뒤 다시 돌려도 키·공간·홈·목록 행·부분이 하나씩인가(조정 대화 fe13082b699a76347238 차례 17).
 * 원천 포트를 부르는 자리마다(읽기도) 한 번씩 멈춰 보고, 같은 기기 자취로 다시 돌려 원천에 남은 것을 센다. 원천은 메모리 안 어댑터
 * @intent rule:neuron.one-click@1 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { ORG } from "../../contracts/org";
import { memoryAdmin, memorySource } from "../adapters/memory-source";
import type { SourceAdmin, SourceStore } from "../domain/source-schema";
import { neuronPlacesOf, NEURON_SPACE } from "../modules/intent";
import type { InitTrail, InitTrails, KeySink } from "../ports";
import { REQUIRED_PARTS } from "./init";
import { initOnSource } from "./init-source";

const dna = neuronPlacesOf(ORG.home.source?.kind as string | undefined);

/** 원천 하나(세우는 키와 프로젝트 키가 같은 집들을 본다)와 이 기기(자취·키 파일), 목록 행. 기기·원천은 다시 돌려도 그대로다 */
function world() {
  const admin = memoryAdmin({
    adds: [dna.proposals, NEURON_SPACE],
    issuer: { grants: [{ ref: "*", can: ["read", "add", "write"] }, { ref: dna.proposals, can: ["read", "add"] }, { ref: dna.inbox, can: ["read", "add", "write"], doc: true }, { ref: dna.projects, can: ["read", "add", "write"], doc: true }, ...(dna.globals ?? []).map((ref) => ({ ref, can: ["read"] as const, doc: true as const }))] },
  });
  const sources = new Map<string, ReturnType<typeof memorySource>>();
  const sourceAt = (home: string) => sources.get(home) ?? sources.set(home, memorySource()).get(home)!;
  const trails = new Map<string, InitTrail>();
  const files = new Map<string, string>();
  const rows: string[] = [];
  const keys: string[] = [];
  const trailsPort: InitTrails = {
    read: (n) => (trails.has(n) ? structuredClone(trails.get(n)!) : null),
    write: (n, t) => void trails.set(n, structuredClone(t)),
    clear: (n) => void trails.delete(n),
    where: (n) => `memory:${n}`,
  };
  return { admin, sources, sourceAt, trails, trailsPort, files, rows, keys };
}
type World = ReturnType<typeof world>;

class Stop extends Error {}
/** 포트의 메서드마다 부를 때 한 번씩 센다: 셈이 at에 닿으면 그 부름 앞에서 멈춘다(그 일은 원천에 닿지 않는다) */
function fused<T extends object>(port: T, fuse: { n: number; at: number }): T {
  return new Proxy(port, {
    get(target, k, r) {
      const v = Reflect.get(target, k, r);
      if (typeof v !== "function") return v;
      return (...a: unknown[]) => {
        if (++fuse.n === fuse.at) throw new Stop(`멈춤 ${fuse.at}`);
        return v.apply(target, a);
      };
    },
  });
}

async function run(w: World, fuse: { n: number; at: number }, sink: KeySink | null = null) {
  const admin = fused<SourceAdmin>(w.admin, fuse);
  return initOnSource({
    name: "fresh",
    label: "메모리",
    trails: w.trailsPort,
    setup: admin,
    sink,
    keyFile: {
      write(secret) { const f = `/keys/fresh-${w.files.size + 1}`; w.files.set(f, secret); return f; },
      read: (f) => w.files.get(f) ?? null,
    },
    useKey: (s) => void w.keys.push(s),
    admin: () => admin,
    sourceAt: (home) => fused<SourceStore>(w.sourceAt(home), fuse),
    addProject: fused({ add: async (p: { name: string; home: string }) => { w.rows.push(p.name); return { ok: true as const, id: `row-${w.rows.length}` }; } }, fuse).add,
    out() {},
    err() {},
    made() {},
  });
}

/** 원천에 남은 것: 키를 만든 수(집이 키와 함께 생긴다), 집마다 맨 위 문서, 목록 행, 부분마다 수 */
async function counted(w: World) {
  const homes = [...w.admin.homes.values()];
  const parts: Record<string, number> = {};
  for (const s of w.sources.values()) {
    const r = await s.parts();
    if (!r.ok) throw new Error(r.error);
    for (const p of r.parts) parts[p.part] = (parts[p.part] ?? 0) + 1;
  }
  return { homes: homes.length, tops: homes.map((h) => h.top.length), rows: w.rows.length, parts, sources: w.sources.size };
}
const ONE = { homes: 1, tops: [2], rows: 1, parts: Object.fromEntries(REQUIRED_PARTS.map((p) => [p, 1])), sources: 1 };

describe("init이 원천에 세우다 멈춘 뒤 다시 돌리기", () => {
  it("멈추지 않으면 키·공간·홈·목록 행·부분이 하나씩이다(다시 볼 부름의 수를 잰다)", async () => {
    const w = world();
    const fuse = { n: 0, at: 0 };
    const r = await run(w, fuse);
    expect(r.ok).toBe(true);
    expect(await counted(w)).toEqual(ONE);
    expect(fuse.n).toBeGreaterThan(5);
  });

  it("어느 부름에서 멈춰도 같은 기기에서 다시 돌리면 하나씩이고, 키는 처음 만든 것을 그대로 쓴다", async () => {
    const { n: calls } = await (async () => { const f = { n: 0, at: 0 }; await run(world(), f); return f; })();
    for (let at = 1; at <= calls; at++) {
      const w = world();
      await expect(run(w, { n: 0, at }), `멈춤 ${at}`).rejects.toBeInstanceOf(Stop);
      const again = await run(w, { n: 0, at: 0 });
      expect(again.ok, `멈춤 ${at}: ${!again.ok && again.error}`).toBe(true);
      expect(await counted(w), `멈춤 ${at}`).toEqual(ONE);
      expect(w.files.size, `멈춤 ${at}`).toBeLessThanOrEqual(1);
      // 다시 돈 실행이 쓴 키는 원천에 하나 있는 그 키다
      expect(new Set(w.keys).size, `멈춤 ${at}`).toBe(1);
    }
  });

  it("두 번 멈춰도(다른 자리에서) 하나씩이다", async () => {
    const w = world();
    await expect(run(w, { n: 0, at: 3 })).rejects.toBeInstanceOf(Stop);
    await expect(run(w, { n: 0, at: 6 })).rejects.toBeInstanceOf(Stop);
    expect((await run(w, { n: 0, at: 0 })).ok).toBe(true);
    expect(await counted(w)).toEqual(ONE);
  });

  it("다 세운 뒤 자취가 남아 있어도(지우기 전에 멈춤) 다시 돌리면 새로 만들지 않는다", async () => {
    const w = world();
    expect((await run(w, { n: 0, at: 0 })).ok).toBe(true);
    expect((await run(w, { n: 0, at: 0 })).ok).toBe(true);
    expect(await counted(w)).toEqual(ONE);
  });

  it("키를 받는 곳에 넘긴 뒤 멈추면 다시 돌 때 새 키를 만들지 않고 분명히 실패한다(값을 받을 길이 없다)", async () => {
    const w = world();
    const sink: KeySink = { put: () => ({ ok: true, keyRef: "ref-1" }) };
    // 키를 만들고 넘긴 뒤, 맨 위 문서를 두기 전에 멈춘다
    const { n: mintAt } = await (async () => { const f = { n: 0, at: 0 }; const x = world(); await run(x, f, sink); return f; })();
    expect(mintAt).toBeGreaterThan(3);
    await expect(run(w, { n: 0, at: 3 }, sink)).rejects.toBeInstanceOf(Stop);
    expect(w.trails.get("fresh")?.key).toEqual({ keyRef: "ref-1" });
    const again = await run(w, { n: 0, at: 0 }, sink);
    expect(again).toMatchObject({ ok: false, stage: "key", error: expect.stringContaining("ref-1") });
    expect(w.admin.homes.size).toBe(1);
  });

  it("자취의 키 파일이 사라졌으면 새 키를 만들지 않고 분명히 실패한다", async () => {
    const w = world();
    await expect(run(w, { n: 0, at: 3 })).rejects.toBeInstanceOf(Stop);
    w.files.clear();
    expect(await run(w, { n: 0, at: 0 })).toMatchObject({ ok: false, stage: "key" });
    expect(w.admin.homes.size).toBe(1);
  });
});
