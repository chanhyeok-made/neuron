import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { gzipParts } from "./gzip-parts";

it("조각 gzip은 이은 글 그대로 풀리고, 바뀐 조각만 다시 압축한다", async () => {
  const g = gzipParts();
  const parts = [{ key: "a@1", text: '{"id":"a"}' }, { key: "x", text: "" }, { key: "b@1", text: '{"id":"b","t":"가나다"}' }];
  expect(gunzipSync(await g.gzip("[", parts, "]")).toString()).toBe('[{"id":"a"},{"id":"b","t":"가나다"}]');
  expect(gunzipSync(await g.gzip("[", [], "]")).toString()).toBe("[]");

  const texts: string[] = [];
  const counted = gzipParts(async (text, finish) => { texts.push(text); return (await import("node:zlib")).deflateRawSync(text, { finishFlush: finish ? 4 : 2 }); });
  await counted.gzip("[", parts, "]");
  texts.length = 0;
  const changed = [parts[0]!, { key: "b@2", text: '{"id":"b2"}' }];
  expect(gunzipSync(await counted.gzip("[", changed, "]")).toString()).toBe('[{"id":"a"},{"id":"b2"}]');
  expect(texts).toEqual([',{"id":"b2"}']);
});
