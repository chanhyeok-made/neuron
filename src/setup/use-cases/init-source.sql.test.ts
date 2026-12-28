/**
 * SQL 원천(Hrana 위의 SQLite, 사람이 준 DB 토큰 하나)으로 init이 세우다 멈춘 뒤 다시 돌려도 공간·홈·목록 행·부분이 하나씩인가(파일 원천 시험 init-source.file.test.ts와 같은 꼴).
 * SQL 원천은 neuron이 키를 만들지 않고(설정 키 없음) "이 키가 만든 공간"을 알려 주지 않아, 공간도 자취로 이어 받아야 하나다. 창구는 시험용 Hrana(__fixtures__/hrana)
 * @intent rule:neuron.one-click@1 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { hranaGate, type HranaGate } from "../../source/adapters/__fixtures__/hrana";
import { SQL_SOURCE } from "../adapters/builtin-sources";
import type { SourceAdmin, SourceStore } from "../domain/source-schema";
import { ORG } from "../../contracts/org";
import { neuronPlacesOf, NEURON_SPACE } from "../modules/intent";
import type { InitTrail, InitTrails } from "../ports";
import { initOnSource } from "./init-source";

const PLACES = neuronPlacesOf(ORG.home.source?.kind as string | undefined);
const KEY = "tok";
const gates: HranaGate[] = [];
afterEach(async () => { for (const g of gates.splice(0)) await g.close(); });

/** neuron 집이 있는 SQL 원천(제안함·목록·제보함, `dna home new`가 세운 것처럼: 같은 id로 표에 둔다)과 이 기기의 자취 */
async function world() {
  const file = join(mkdtempSync(join(tmpdir(), "dna-init-sql-")), "dna.db");
  const g = await hranaGate(file, KEY);
  gates.push(g);
  // 표가 있어야 고정 id로 씨를 둘 수 있다: 빈 문서 하나를 세워 표를 만들게 하고 지운다
  const made = await SQL_SOURCE.admin({ origin: g.origin, key: KEY }).makeHome!("씨");
  if (!made.ok) throw new Error(made.error);
  const db = new DatabaseSync(file);
  db.prepare("DELETE FROM dna_docs").run();
  let n = 0;
  const seed = (id: string, title: string) => db.prepare("INSERT INTO dna_docs (id, parent, ord, doc) VALUES (?, NULL, ?, ?)").run(id, `0-seed-${n}`, JSON.stringify({ id, parent: null, title, body: "", revision: 1, created: new Date().toISOString(), order: `0-seed-${n++}`, fields: [], values: {} }));
  seed(NEURON_SPACE, "DNA");
  seed(PLACES.proposals, "dna 제안");
  seed(PLACES.projects, "프로젝트 목록");
  seed(PLACES.inbox, "dna 제보");
  db.close();
  const trails = new Map<string, InitTrail>();
  const trailsPort: InitTrails = {
    read: (k) => (trails.has(k) ? structuredClone(trails.get(k)!) : null),
    write: (k, t) => void trails.set(k, structuredClone(t)),
    clear: (k) => void trails.delete(k),
    where: (k) => `memory:${k}`,
  };
  return { origin: g.origin, file, trailsPort };
}
type World = Awaited<ReturnType<typeof world>>;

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
  const at = { origin: w.origin, key: KEY };
  const admin = fused<SourceAdmin>(SQL_SOURCE.admin(at), fuse);
  const read = SQL_SOURCE.adapter({} as never, at);
  return initOnSource({
    name: "fresh",
    label: "SQL",
    trails: w.trailsPort,
    // neuron이 키를 만들지 않는 원천: 설정 키가 없고, 사람이 준 키를 그대로 쓴다
    setup: null,
    sink: null,
    keyFile: { write: () => { throw new Error("dna가 키를 만들지 않는 원천은 키 파일을 쓰지 않아요"); }, read: () => null },
    useKey: () => { throw new Error("dna가 키를 만들지 않는 원천은 키를 바꾸지 않아요"); },
    admin: () => admin,
    sourceAt: (home) => fused<SourceStore>(SQL_SOURCE.store(at, home, read), fuse),
    addProject: fused({ add: async (p: { name: string; home: string }) => read.add(PLACES.projects, { title: p.name, body: p.home }) }, fuse).add,
    out() {},
    err() {},
    made() {},
  });
}

/** 표에 남은 문서: (부모 제목, 제목)마다 수 */
function tree(w: World): Record<string, number> {
  const db = new DatabaseSync(w.file);
  const docs = (db.prepare("SELECT doc FROM dna_docs").all() as { doc: string }[]).map((r) => JSON.parse(r.doc) as { id: string; parent: string | null; title: string });
  db.close();
  const title = new Map(docs.map((d) => [d.id, d.title]));
  const out: Record<string, number> = {};
  for (const d of docs) { const k = `${d.parent ? title.get(d.parent) : "-"} / ${d.title}`; out[k] = (out[k] ?? 0) + 1; }
  return out;
}

describe("SQL 원천: init이 세우다 멈춘 뒤 다시 돌리기", () => {
  it("멈추지 않으면 공간 하나, 그 맨 위에 문서와 .dna, 그 아래 부분, 목록 행 하나다", async () => {
    const w = await world();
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
    const clean = await world();
    const f = { n: 0, at: 0 };
    await run(clean, f);
    const want = tree(clean);
    for (let at = 1; at <= f.n; at++) {
      const w = await world();
      await expect(run(w, { n: 0, at }), `멈춤 ${at}`).rejects.toBeInstanceOf(Stop);
      const again = await run(w, { n: 0, at: 0 });
      expect(again.ok, `멈춤 ${at}: ${!again.ok && again.error}`).toBe(true);
      expect(tree(w), `멈춤 ${at}`).toEqual(want);
    }
  }, 60_000);
});
