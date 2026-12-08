/**
 * neuron 걸음 1a 나란히 보기: 지금 길(session 스크립트 memory-rows)이 낸 원천 메모리를 neuron에 id 그대로 들이고,
 * neuron이 그린 절을 지금 시작 훅이 그리는 절과 견준다. 들인 수 = 원천 행 수, 절 다름 0이면 통과(나가는 값 0).
 *
 *   node .neuron/session/session.mjs memory-rows > rows.json
 *   NEURON_SERVICE_URL=… NEURON_SERVICE_KEY_A=… npx tsx server/scripts/memory-compare.ts rows.json [--key-env NEURON_SERVICE_KEY_A]
 *
 * 옛 길을 걷기 전 나란히 돌리는 동안만 쓴다(걸음 8에 옛 길과 함께 걷는다).
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import { readFileSync } from "node:fs";
import { type MemoryRow, memoryIndex } from "../../src/contracts/memory";

type Dump = { doc: string; intro: string; rows: MemoryRow[]; dropped?: number; now: string };

/** 두 글의 첫 다른 줄(없으면 null) */
export function firstDiff(a: string, b: string): { line: number; want: string; got: string } | null {
  const x = a.split("\n"), y = b.split("\n");
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return { line: i + 1, want: x[i] ?? "(없음)", got: y[i] ?? "(없음)" };
  return null;
}

async function main(args: string[]): Promise<number> {
  const file = args.find((a) => !a.startsWith("--"));
  const k = args.indexOf("--key-env"), keyEnv = k >= 0 ? args[k + 1] : "NEURON_SERVICE_KEY_A";
  if (!file) throw new Error("memory-compare <rows.json> [--key-env <열쇠 env 이름>]");
  const url = process.env.NEURON_SERVICE_URL, key = keyEnv ? process.env[keyEnv] : undefined;
  if (!url) throw new Error("NEURON_SERVICE_URL이 없어요");
  if (!key) throw new Error(`${keyEnv}가 없어요`);
  const d = JSON.parse(readFileSync(file, "utf8")) as Dump;
  if (!d.doc || typeof d.intro !== "string" || !Array.isArray(d.rows) || typeof d.now !== "string") throw new Error("memory-rows가 낸 JSON 모양이 아니에요");
  const at = `${url.replace(/\/$/, "")}/v1/memory/${d.doc}`, auth = { authorization: `Bearer ${key}` };
  const put = await fetch(at, { method: "PUT", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ intro: d.intro, rows: d.rows, why: "걸음 1a 나란히 보기" }) });
  if (!put.ok) throw new Error(`들이기 ${put.status}: ${await put.text()}`);
  const imported = (await put.json()) as { added: number; changed: number; same: number; missing: number; count: number };
  const get = await fetch(at, { headers: auth });
  if (!get.ok) throw new Error(`그리기 ${get.status}: ${await get.text()}`);
  const section = (await get.json()) as { count: number; text: string; size: number };
  const vsNow = firstDiff(d.now, section.text), vsSame = firstDiff(memoryIndex(d.intro, d.rows).text, section.text);
  const out = {
    source: d.rows.length, dropped: d.dropped ?? 0, imported, drawnCount: section.count, size: section.size,
    countMatch: section.count === d.rows.length && imported.count === d.rows.length && imported.missing === 0,
    sameAsNow: vsNow === null, ...(vsNow ? { diffVsNow: vsNow } : {}),
    sameAsFunction: vsSame === null, ...(vsSame ? { diffVsFunction: vsSame } : {}),
  };
  console.log(JSON.stringify(out, null, 2));
  return out.countMatch && out.sameAsNow ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e: unknown) => {
    console.error(`memory-compare: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  });
}
