/**
 * 명령의 문 고르기(순수, 한 곳): 꾸러미 안의 층 표(src/<층>/frame.json)가 둔 문(door 칸) 하나를 고른다. 명령 입구(bin → src/door-cli.ts)와 선언의 입구(꾸러미 ".", src/index.ts)가 같은 고르기를 쓴다.
 * 층 표가 하나도 없을 때만(틀만 받은 트리) 보기 문(src/example)으로 간다. 층 표가 있는데 못 읽거나, door 칸이 깨졌거나, 문을 둔 표가 없거나 둘 넘으면 보기 문으로 떨어지지 않고 멈춘다:
 * 조용히 보기 문으로 돌면 그 층의 조직 값·싱크 없이 돌아 고른 것이 소리 없이 버려진다(조정 대화 9bfa0aa64abdf131cf86 차례 7).
 * 문의 길은 그 층 폴더 안의 .ts 파일이다: entry는 기본 내보내기로 입구(CliEntry)를, config는 선언 파일의 문(defineConfig)을 낸다
 * @intent principle:data.fail-loudly@1 principle:meta.layers@4 rule:neuron.abstract-first@1 principle:meta.one-source@3
 */
import { NEURON_PACKAGE } from "./neuron-package";
import { PRODUCT } from "./neuron-package";

/** 층 표의 door 칸: 명령의 입구 모듈(기본 내보내기 CliEntry)과 선언 파일의 문 모듈(defineConfig) */
export type DoorDecl = { readonly entry: string; readonly config: string };
/** 층 표 하나를 읽은 것: 글, 또는 못 읽은 까닭 */
export type TableRead = { readonly path: string; readonly text: string } | { readonly path: string; readonly error: string };
/** 고른 문: 어느 층 표가 둔 문인가(null이면 층 표가 하나도 없어 보기 문), 또는 멈출 글 */
export type DoorPick = { readonly ok: true; readonly from: string | null; readonly door: DoorDecl } | { readonly ok: false; readonly message: string };

/** 보기 문: 틀만 받은 트리(층 표 없음)가 도는 문. 조직 값을 주지 않은 상태(입구 기본값 null)로 열고, 싱크·원천은 준 것에만 닿는다 */
export const EXAMPLE_DOOR: DoorDecl = { entry: "src/example/entry.ts", config: "src/example/index.ts" };
/** 문이 고른 것을 사람이 읽는 한 줄로 명령(cli)에 넘기는 자리(전역 하나): 점검(selftest)이 맨 앞에 보인다 */
export const DOOR_PICKED_SLOT = `${NEURON_PACKAGE}.door-picked`;

const layerDir = (path: string) => path.replace(/\/frame\.json$/, "/");
const doorPathOk = (dir: string, p: unknown): p is string =>
  typeof p === "string" && p.startsWith(dir) && p.endsWith(".ts") && !p.split("/").some((s) => s === ".." || s === ".");

/** 층 표들에서 문 하나를 고른다(차례는 따지지 않는다: 문을 둔 표가 둘이면 멈춘다) */
export function pickDoor(reads: readonly TableRead[]): DoorPick {
  if (!reads.length) return { ok: true, from: null, door: EXAMPLE_DOOR };
  const problems: string[] = [];
  const doors: { from: string; door: DoorDecl }[] = [];
  for (const r of reads) {
    if ("error" in r) { problems.push(`${r.path}: 읽지 못했어요(${r.error})`); continue; }
    let t: unknown;
    try { t = JSON.parse(r.text); } catch (e) { problems.push(`${r.path}: JSON으로 읽지 못했어요(${(e as Error).message})`); continue; }
    if (!t || typeof t !== "object" || Array.isArray(t)) { problems.push(`${r.path}: 표(객체)가 아니에요`); continue; }
    if (!("door" in t)) continue;
    const d = (t as { door: unknown }).door as Record<string, unknown> | null;
    const dir = layerDir(r.path);
    if (!d || typeof d !== "object" || !doorPathOk(dir, d.entry) || !doorPathOk(dir, d.config)) {
      problems.push(`${r.path}: door 칸이 깨졌어요(entry·config는 ${dir} 안의 .ts 파일 길이어야 해요: ${JSON.stringify(d)})`);
      continue;
    }
    doors.push({ from: r.path, door: { entry: d.entry, config: d.config } });
  }
  const stop = (why: string): DoorPick => ({ ok: false, message: `${PRODUCT} 문을 고르지 못했어요: ${why}\n층 표(src/<층>/frame.json)가 있으면 보기 문으로 돌지 않아요. 그 층 표의 door 칸을 고치거나, 층을 빼려면 그 표를 지워요.` });
  if (problems.length) return stop(problems.join("; "));
  if (!doors.length) return stop(`층 표(${reads.map((r) => r.path).join(", ")})가 있는데 문(door 칸)을 둔 표가 없어요`);
  if (doors.length > 1) return stop(`문(door 칸)을 둔 층 표가 둘 넘게 있어요(${doors.map((d) => d.from).join(", ")})`);
  return { ok: true, ...doors[0]! };
}

/** 어느 문으로 도는지 한 줄 */
export const doorLine = (p: Extract<DoorPick, { ok: true }>): string =>
  p.from ? `${PRODUCT} 문: ${p.from}가 둔 문(${p.door.entry})` : `${PRODUCT} 문: 보기 문(${p.door.entry}, 층 표가 하나도 없어요)`;
