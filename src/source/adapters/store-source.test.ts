/** 원천 포트를 neuron 길로 돌리기(sourceOver): 읽기·쓰기는 길로, 키 정보는 감싼 원천에서 @intent rule:org.source-in-neuron@1 */
import { expect, it } from "vitest";
import type { Source } from "../../contracts/source";
import { sourceOver } from "./store-source";

const port = (name: string, log: string[]): Source => ({
  async read(ref) { log.push(`${name} read ${ref}`); return { ok: true, revision: 1, body: name }; },
  async rows(ref) { log.push(`${name} rows ${ref}`); return { ok: true, rows: [] }; },
  async add(ref) { log.push(`${name} add ${ref}`); return { ok: true, id: `${name}-id` }; },
  async set(row) { log.push(`${name} set ${row}`); return { ok: true }; },
  async setText(row) { log.push(`${name} setText ${row}`); return { ok: true }; },
  async append(row) { log.push(`${name} append ${row}`); return { ok: true }; },
  async addFields(ref) { log.push(`${name} addFields ${ref}`); return { ok: true }; },
  async addDoc(parent) { log.push(`${name} addDoc ${parent}`); return { ok: true, id: `${name}-doc` }; },
});

it("읽기·쓰기는 모두 neuron 길로 가고 지금 원천에는 아무것도 가지 않으며, 키 정보는 지금 원천에서 오고 바뀌었나 묻기는 걷힌다", async () => {
  const log: string[] = [];
  const now = Object.assign(port("now", log), { keyName: async () => "key-dna", stamps: async () => new Map() });
  const s = sourceOver(now, port("neuron", log));
  expect(await s.read("d1")).toMatchObject({ ok: true, body: "neuron" });
  expect(await s.add("db", { title: "t" })).toEqual({ ok: true, id: "neuron-id" });
  await s.rows("db"); await s.set("r", {}); await s.setText("r", { revision: 1 }); await s.append("r", "x"); await s.addFields("db", []); await s.addDoc("p", "t", "b");
  expect(log).toEqual(["neuron read d1", "neuron add db", "neuron rows db", "neuron set r", "neuron setText r", "neuron append r", "neuron addFields db", "neuron addDoc p"]);
  expect(await s.keyName()).toBe("key-dna");
  expect(s.stamps).toBeUndefined();
});
