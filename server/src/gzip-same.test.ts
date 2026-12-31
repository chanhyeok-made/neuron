import { gunzipSync, gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { gzipSame } from "./gzip-same";

it("같은 큰 글은 동시에 와도 잇달아 와도 한 번만 압축하고, 글이 다르거나 밀려났거나 실패했으면 다시 압축한다", async () => {
  let runs = 0, broken = false;
  const zip = gzipSame(async (t) => { runs++; if (broken) throw new Error("고장"); return gzipSync(t); }, 250_000);
  const a = "가".repeat(100_000), b = `${a.slice(1)}나`, c = `${a.slice(1)}다`;
  // 글자는 같고 객체는 다른 글(부름마다 새로 직렬화한 답)
  const again = () => Buffer.from(a).toString();
  const got = await Promise.all([zip(a), zip(again()), zip(again())]);
  await zip(again());
  expect(runs).toBe(1);
  expect(got.map((z) => gunzipSync(z).toString() === a)).toEqual([true, true, true]);
  // 길이가 같고 끝 글자만 다른 글
  expect(gunzipSync(await zip(b)).toString() === b).toBe(true);
  expect(runs).toBe(2);
  // 둘까지만 담긴다: 셋째가 가장 오래된 a를 민다
  await zip(c);
  await zip(a);
  expect(runs).toBe(4);
  broken = true;
  const d = "라".repeat(100_000);
  await expect(zip(d)).rejects.toThrow("고장");
  broken = false;
  expect(gunzipSync(await zip(d)).toString() === d).toBe(true);
});
