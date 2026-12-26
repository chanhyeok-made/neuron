import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchesIn, writeWatch } from "./watch";

const W = { org: "org-a", doc: "table-1", url: "https://x.test/go", body: { ref: "main" } };
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("지켜보는 문서의 잇단 쓰기는 한 번만 부르고, 다른 조직·다른 문서의 쓰기는 부르지 않는다", async () => {
  const sent: string[] = [];
  const w = writeWatch([W], async (url, body) => { sent.push(`${url} ${body}`); return 204; }, () => {}, 100, []);
  w.wrote({ org: "org-b", docs: ["table-1"] });
  w.wrote({ org: "org-a", docs: ["table-2"] });
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual([]);
  w.wrote({ org: "org-a", docs: ["row-1", "table-1"] });
  await vi.advanceTimersByTimeAsync(50);
  w.wrote({ org: "org-a", docs: ["row-2", "table-1"] });
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual(['https://x.test/go {"ref":"main"}']);
});

it("실패하면 정한 만큼만 다시 보내고 줄마다 로그를 남긴다", async () => {
  const log: string[] = [];
  let n = 0;
  const w = writeWatch([W], async () => { n++; if (n === 1) throw new Error("끊김"); return 500; }, (l) => log.push(l), 10, [10, 10]);
  w.wrote({ org: "org-a", docs: ["table-1"] });
  await vi.advanceTimersByTimeAsync(1000);
  expect(n).toBe(3);
  expect(log.map((l) => JSON.parse(l) as object)).toMatchObject([{ ok: false, status: 0, tried: 1, error: "끊김" }, { ok: false, status: 500, tried: 2 }, { ok: false, tried: 3 }]);
});

it("닫을 때 모으던 깨움을 바로 보낸다", async () => {
  let n = 0;
  const w = writeWatch([W], async () => { n++; return 204; }, () => {}, 60_000, []);
  w.wrote({ org: "org-a", docs: ["table-1"] });
  await w.flush();
  expect(n).toBe(1);
});

it("배포 값의 모양이 틀리거나 열쇠가 없으면 멈춘다", () => {
  expect(watchesIn(undefined, undefined)).toEqual([]);
  expect(watchesIn(JSON.stringify([W]), "t")).toEqual([W]);
  expect(() => watchesIn("{", "t")).toThrow("JSON");
  expect(() => watchesIn('[{"org":"org-a","doc":"table-1","url":"http://x.test"}]', "t")).toThrow("1번째");
  expect(() => watchesIn(JSON.stringify([W]), undefined)).toThrow("NEURON_WATCH_TOKEN");
});
