/** 걸음 7c 나란히 보기: 같은 행이면 옛 dream 차례와 neuron 판정이 같고, 다르면 다른 자리를 낸다 @intent principle:code.side-by-side@1 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "../src/door";
import { migrate } from "../src/migrate";
import { lifecycleDiff } from "./lifecycle-compare";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-c");
  close = p.close;
});
afterAll(async () => { await close(); });

const rows = [
  { id: "a", title: "확인한 사실", values: { 날짜: "2026-01-02", 확인: "확인함", 확인한날: "2026-12-01" } },
  { id: "b", title: "짐작한 사실", values: { 날짜: "2026-03-04" } },
  { id: "c", title: "끝난 사실", values: { 날짜: "2026-03-05", 상태: "대체됨" } },
];

it("같은 행을 들인 neuron의 판정은 옛 dream 차례와 같고, 차례가 어긋나면 그 자리를 낸다", async () => {
  await d.importMemory({ org: "org-c" }, "book-c", "소개", rows);
  const got = await d.memoryLifecycle({ org: "org-c" }, "book-c");
  if (!got.ok) throw new Error("판정이 막혔어요");
  expect(lifecycleDiff("소개", rows, got)).toMatchObject({ same: true, diffs: [] });
  expect(lifecycleDiff("소개", rows, { ...got, queue: [...got.queue].reverse() }).diffs).toEqual([`차례 1: 옛 ${got.queue[0]!.id}, neuron ${got.queue.at(-1)!.id}`, `차례 2: 옛 ${got.queue[1]!.id}, neuron ${got.queue[0]!.id}`]);
});
