/**
 * 파일 원천(한 기기의 폴더, 키 없이)으로 init이 세우다 멈춘 뒤 다시 돌려도 공간·홈·목록 행·부분이 하나씩인가(조정 대화 76bf7680a066959c2b71 차례 13).
 * 메모리 어댑터 시험(init-source.test.ts)과 같은 꼴: 원천 포트를 부르는 자리마다 한 번씩 멈추고, 같은 기기 자취로 다시 돌려 폴더에 남은 문서를 센다.
 * 파일 원천은 "이 키가 만든 공간"을 알려 주지 않아(키가 없다), 공간도 자취로 이어 받아야 하나다
 * @intent rule:neuron.one-click@1 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FILE_SOURCE } from "../adapters/builtin-sources";
import type { SourceAdmin, SourceStore } from "../domain/source-schema";
import { ORG } from "../../contracts/org";
import { neuronPlacesOf, NEURON_SPACE } from "../modules/intent";
import type { InitTrail, InitTrails } from "../ports";
import { initOnSource } from "./init-source";

// neuron 몫의 자리는 꾸러미의 조직 값이 정한다(init이 그 제안함·공간에 낼 수 있나를 본다): 같은 id로 폴더에 둔다
const PLACES = neuronPlacesOf(ORG.home.source?.kind as string | undefined);

/** neuron 집이 있는 폴더(제안함·목록·제보함, `dna home new`가 세운 것처럼)와 이 기기의 자취 */
function world() {
  const dir = mkdtempSync(join(tmpdir(), "dna-init-file-"));
  mkdirSync(join(dir, "docs"));
  let n = 0;
  const seed = (id: string, title: string) => writeFileSync(join(dir, "docs", `${id}.json`), JSON.stringify({ id, parent: null, title, body: "", revision: 1, created: new Date().toISOString(), order: `0-seed-${n++}`, fields: [], values: {} }));
  seed(NEURON_SPACE, "DNA");
  seed(PLACES.proposals, "dna 제안");
  seed(PLACES.projects, "프로젝트 목록");
  seed(PLACES.inbox, "dna 제보");
  const trails = new Map<string, InitTrail>();
  const trailsPort: InitTrails = {
    read: (k) => (trails.has(k) ? structuredClone(trails.get(k)!) : null),
    write: (k, t) => void trails.set(k, structuredClone(t)),
    clear: (k) => void trails.delete(k),
    where: (k) => `memory:${k}`,
  };
  return { dir, trails, trailsPort };
}
type World = ReturnType<typeof world>;

class Stop extends Error {}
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

async function run(w: World, fuse: { n: number; at: number }) {
  const at = { origin: w.dir, key: "" };
  const admin = fused<SourceAdmin>(FILE_SOURCE.admin(at), fuse);
  const read = FILE_SOURCE.adapter({} as never, at);
  return initOnSource({
    name: "fresh",
    label: "파일",
    trails: w.trailsPort,
    // 키 없이 도는 원천: 설정 키가 없다
    setup: null,
    sink: null,
    keyFile: { write: () => { throw new Error("키 없는 원천은 키 파일을 쓰지 않아요"); }, read: () => null },
    useKey: () => { throw new Error("키 없는 원천은 키를 바꾸지 않아요"); },
    admin: () => admin,
    sourceAt: (home) => fused<SourceStore>(FILE_SOURCE.store(at, home, read), fuse),
    addProject: fused({ add: async (p: { name: string; home: string }) => read.add(PLACES.projects, { title: p.name, body: p.home }) }, fuse).add,
    out() {},
    err() {},
    made() {},
  });
}

/** 폴더에 남은 문서: (부모 제목, 제목)마다 수. 공간·맨 위 문서·.dna·부분·목록 행이 모두 여기 든다 */
function tree(w: World): Record<string, number> {
  const docs = readdirSync(join(w.dir, "docs")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(w.dir, "docs", f), "utf8")) as { id: string; parent: string | null; title: string });
  const title = new Map(docs.map((d) => [d.id, d.title]));
  const out: Record<string, number> = {};
  for (const d of docs) { const k = `${d.parent ? title.get(d.parent) : "-"} / ${d.title}`; out[k] = (out[k] ?? 0) + 1; }
  return out;
}

describe("파일 원천: init이 세우다 멈춘 뒤 다시 돌리기", () => {
  it("멈추지 않으면 공간 하나, 그 맨 위에 문서와 .dna, 그 아래 부분, 목록 행 하나다", async () => {
    const w = world();
    const fuse = { n: 0, at: 0 };
    const r = await run(w, fuse);
    expect(r.ok && r.row).toBeTruthy();
    const t = tree(w);
    expect(t["- / fresh"]).toBe(1);
    expect(t["fresh / fresh"]).toBe(1);
    expect(t["프로젝트 목록 / fresh"]).toBe(1);
    expect(Object.values(t).every((c) => c === 1)).toBe(true);
    expect(fuse.n).toBeGreaterThan(5);
  });

  it("어느 부름에서 멈춰도 같은 기기에서 다시 돌리면 멈추지 않은 것과 같은 문서가 하나씩 있다", async () => {
    const clean = world();
    const f = { n: 0, at: 0 };
    await run(clean, f);
    const want = tree(clean);
    for (let at = 1; at <= f.n; at++) {
      const w = world();
      await expect(run(w, { n: 0, at }), `멈춤 ${at}`).rejects.toBeInstanceOf(Stop);
      const again = await run(w, { n: 0, at: 0 });
      expect(again.ok, `멈춤 ${at}: ${!again.ok && again.error}`).toBe(true);
      expect(tree(w), `멈춤 ${at}`).toEqual(want);
    }
  });

  it("두 번 멈춰도, 다 세운 뒤 자취가 남아 다시 돌려도 하나씩이다", async () => {
    const clean = world();
    await run(clean, { n: 0, at: 0 });
    const w = world();
    await expect(run(w, { n: 0, at: 2 })).rejects.toBeInstanceOf(Stop);
    await expect(run(w, { n: 0, at: 5 })).rejects.toBeInstanceOf(Stop);
    expect((await run(w, { n: 0, at: 0 })).ok).toBe(true);
    expect((await run(w, { n: 0, at: 0 })).ok).toBe(true);
    expect(tree(w)).toEqual(tree(clean));
  });
});
