/**
 * neuron 걸음 7c 나란히 보기: 지금 길(session 스크립트 dream)이 고를 돌아보기 차례·물금과, neuron이 같은 행으로 낸 수명 판정(GET /v1/memory/<책>/lifecycle)을 견준다.
 * 같은 행을 먼저 들이고(PUT, 걸음 1a와 같은 길) 견준다. 차례(id와 순서)·색인 크기·물금 넘음이 같으면 통과(나가는 값 0), 다르면 다른 자리를 하나씩 낸다.
 * 기한 지난 사실(expired)은 옛 길에 없는 새 판정이라 견주지 않고 수만 싣는다.
 *
 *   node .neuron/session/session.mjs memory-rows > rows.json
 *   NEURON_SERVICE_URL=… NEURON_SERVICE_KEY_A=… npx tsx server/scripts/lifecycle-compare.ts rows.json [--key-env NEURON_SERVICE_KEY_A]
 *
 * 옛 길을 걷기 전 나란히 돌리는 동안만 쓴다(걸음 8에 옛 길과 함께 걷는다).
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import { readFileSync } from "node:fs";
import { dreamQueue, dreamSize, MEMORY_FOLD_AT, memoryIndex, type MemoryRow } from "../../src/contracts/memory";
import type { LifecycleOut } from "../src/lifecycle";

type Dump = { doc: string; intro: string; rows: MemoryRow[] };
export type LifecycleDiff = { same: boolean; queue: { old: string[]; neuron: string[] }; diffs: string[]; expired: number };

/** 옛 길(dream)이 같은 행으로 고를 것과 neuron의 판정을 견준다(순수). 다른 자리마다 한 줄 */
export function lifecycleDiff(intro: string, rows: readonly MemoryRow[], got: Pick<LifecycleOut, "size" | "over" | "queue" | "expired">): LifecycleDiff {
  const { size } = memoryIndex(intro, rows), over = size > MEMORY_FOLD_AT;
  const old = dreamQueue(rows, dreamSize(over), over).map((q) => q.row.id), neuron = got.queue.map((q) => q.id);
  const diffs: string[] = [];
  if (size !== got.size) diffs.push(`색인 크기: 옛 ${size}자, neuron ${got.size}자`);
  if (over !== got.over) diffs.push(`물금 넘음: 옛 ${over}, neuron ${got.over}`);
  for (let i = 0; i < Math.max(old.length, neuron.length); i++) if (old[i] !== neuron[i]) diffs.push(`차례 ${i + 1}: 옛 ${old[i] ?? "(없음)"}, neuron ${neuron[i] ?? "(없음)"}`);
  return { same: diffs.length === 0, queue: { old, neuron }, diffs, expired: got.expired.length };
}

async function main(args: string[]): Promise<number> {
  const file = args.find((a) => !a.startsWith("--"));
  const k = args.indexOf("--key-env"), keyEnv = k >= 0 ? args[k + 1] : "NEURON_SERVICE_KEY_A";
  if (!file) throw new Error("lifecycle-compare <rows.json> [--key-env <열쇠 env 이름>]");
  const url = process.env.NEURON_SERVICE_URL, key = keyEnv ? process.env[keyEnv] : undefined;
  if (!url) throw new Error("NEURON_SERVICE_URL이 없어요");
  if (!key) throw new Error(`${keyEnv}가 없어요`);
  const d = JSON.parse(readFileSync(file, "utf8")) as Dump;
  if (!d.doc || typeof d.intro !== "string" || !Array.isArray(d.rows)) throw new Error("memory-rows가 낸 JSON 모양이 아니에요");
  const at = `${url.replace(/\/$/, "")}/v1/memory/${d.doc}`, auth = { authorization: `Bearer ${key}` };
  const put = await fetch(at, { method: "PUT", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ intro: d.intro, rows: d.rows, why: "걸음 7c 나란히 보기" }) });
  if (!put.ok) throw new Error(`들이기 ${put.status}: ${await put.text()}`);
  const get = await fetch(`${at}/lifecycle`, { headers: auth });
  if (!get.ok) throw new Error(`수명 판정 ${get.status}: ${await get.text()}`);
  const out = lifecycleDiff(d.intro, d.rows, (await get.json()) as LifecycleOut);
  console.log(JSON.stringify(out, null, 2));
  return out.same ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e: unknown) => {
    console.error(`lifecycle-compare: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  });
}
