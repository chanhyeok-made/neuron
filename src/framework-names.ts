/**
 * 틀의 칸 지도(src/frame-map.json)와 틀 위에 얹은 층의 표(src/<층>/frame.json) 읽기, 글에서 이름 세기.
 * 틀은 얹은 층을 모른다: 층 표는 자리(src/<층>/frame.json)로만 찾고, 그 층의 이름 목록은 그 층이 뽑는다(우리 층은 src/our/__fixtures__/names.ts).
 * 이름 세기(namesIn·mentions)는 틀 코드 검사와 바깥 글 검사가 같이 쓴다: 무엇이 이름인지는 부르는 쪽이 넘긴다.
 * 로마자 이름은 식별자 안에 붙어 있어도 센다: `_`·`-`·낱말 경계(ACME_KEY, fakeAcme, x-acme)가 이름의 경계다. 한글은 글자째 센다.
 * 이 파일은 이름을 하나도 적지 않는다: 이름이 바뀌어도 고치지 않는다.
 * @intent principle:meta.one-source@3 principle:meta.layers@4 principle:code.decisive-checks@1 principle:meta.check-over-memory@2
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DoorDecl } from "./contracts/door";
import { globMatches } from "./contracts/glob";

/** 남긴 이름의 갈래: own 틀 자신을 가리키는 이름(한 파일에만) · field 읽는 쪽이 있는 칸 이름 · dated 날짜 단 옛 길(지나면 막음) · planned 걷을 걸음(step)과 그 기한(until, 지나면 막음)이 정해진 것 */
export type LeftKind = "own" | "field" | "dated" | "planned";
export type LeftReason = { kind: LeftKind; why: string; remove: string; step?: number; until?: string };
/** 남긴 줄 하나: 이 파일에 이 이름이 든 줄 수와 그 까닭 id. 같은 파일·이름이 까닭 여럿에 걸치면 줄을 나눠 적고 검사는 합을 본다 */
export type LeftEntry = { file: string; name: string; lines: number; why: string };
export type SlotUser = { does: string; why: string };
/** 구현 예·얹은 층 파일이 틀의 문(src/frame.ts) 밖으로 닿는 틀 파일(to), 하는 일(does), 까닭 id(why) */
export type Reach = { to: string[]; does: string; why: string };
/** 검사 밖에 둔 것: 무엇을·왜 세지 않나, 칸마다 지금 수(검사가 맞춘다), 걷는 조건 */
export type Unchecked = { what: string; why: string; files: Record<string, number>; remove: string };
/** 칸 하나: 글롭과 칸 이름(틀의 칸 지도는 "구현 예", 얹은 층의 표는 제 층 이름)과 까닭 */
export type FramePart = { glob: string; part: string; why: string };
/** 틀의 칸 지도(src/frame-map.json) */
export type FrameMap = {
  parts: FramePart[];
  /** 구현 예·얹은 층을 가져오는 틀 파일: 하는 일(does)과 까닭 id(why, reasons의 하나. 걷는 조건·기한은 거기 한 곳). 시험 글과 시험 받침 __fixtures__는 빼고 센다 */
  slotUsers: Record<string, SlotUser>;
  /** 구현 예·얹은 층(시험 글·시험 받침 빼고)이 틀에 문(src/frame.ts) 밖으로 닿는 길. 나머지는 문으로만 닿는다(검사 framework-code.test.ts) */
  reach: Record<string, Reach>;
  /** 검사 밖에 둔 것(시험 글): 칸마다 지금 수. 얹은 층의 수는 그 층 표에 */
  unchecked: Record<string, Unchecked>;
  reasons: Record<string, LeftReason>;
  /**
   * 하네스 하나가 정한 낱말(그 하네스가 두는 환경 변수 등): 깐 하네스 id(조립에서 뽑는다)처럼 뽑을 곳이 없어 까닭과 함께 적는다.
   * 틀 코드(시험 글·시험 받침 빼고, 주석만인 줄 빼고)의 하네스 이름은 남긴 표(harnessLeft)와 줄 수까지 맞춘다(검사 framework-code.test.ts)
   */
  harnessWords: Record<string, string>;
  harnessLeft: LeftEntry[];
};
/** 틀 위에 얹은 층의 표(src/<층>/frame.json): 틀이 읽는 것은 제 칸(parts)과 제 시험의 수(unchecked)와 문(door: 명령·선언의 입구가 고른다, contracts/door.ts)뿐이다. 나머지 칸은 그 층이 읽는다 */
export type LayerTable = { parts: FramePart[]; unchecked?: Record<string, Unchecked>; door?: DoorDecl };

export const FRAME_MAP = "src/frame-map.json";

export function frameMap(root: string): FrameMap {
  return JSON.parse(readFileSync(join(root, FRAME_MAP), "utf8")) as FrameMap;
}

/** 틀 위에 얹은 층의 표가 있는 곳: src 바로 아래 폴더마다 frame.json이 있으면 그 층이다(없으면 얹은 층이 없는 트리). 명령의 문 고르기(src/door.ts)도 이 목록을 쓴다 */
export function layerTablePaths(root: string): string[] {
  return readdirSync(join(root, "src"), { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(root, "src", e.name, "frame.json")))
    .map((e) => `src/${e.name}/frame.json`);
}

/** 틀 위에 얹은 층의 표 */
export function layerTables(root: string): { path: string; table: LayerTable }[] {
  return layerTablePaths(root).map((path) => ({ path, table: JSON.parse(readFileSync(join(root, path), "utf8")) as LayerTable }));
}

/** 얹은 층의 칸(층 표 parts)에 드는 파일인가: 저장소 뿌리에서의 길(예: src/our/assembly.ts)을 받는다. 꾸러미 짓기와 틀 검사가 같은 판정을 쓴다 */
export function layerFileOf(root: string): (file: string) => boolean {
  const ms = layerTables(root).flatMap((l) => l.table.parts.map((p) => globMatches(p.glob)));
  return (file) => ms.some((m) => m(file));
}

const word = (c: string | undefined) => c !== undefined && /[A-Za-z0-9]/.test(c);
const small = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);
const big = (c: string | undefined) => c !== undefined && /[A-Z]/.test(c);

/**
 * 한 줄에서 이름이 든 자리[처음, 끝]. 로마자는 대소문자 가리지 않고, 앞뒤가 영문자·숫자가 아니거나(`_`·`-`·띄어쓰기 등) 낱말 경계(fakeAcme의 A)일 때만.
 * 이름 자체가 `_`·`-`로 끝나는 앞머리(ACME_)면 그 뒤는 무엇이든 센다(ACME_URL)
 * 한글은 글자째
 */
function spans(line: string, name: string): [number, number][] {
  const out: [number, number][] = [];
  if (!/^[A-Za-z]/.test(name)) {
    for (let i = line.indexOf(name); i >= 0; i = line.indexOf(name, i + name.length)) out.push([i, i + name.length]);
    return out;
  }
  const hay = line.toLowerCase(), needle = name.toLowerCase();
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const e = i + needle.length;
    // 이름이 `_`·`-`로 끝나면(앞머리 이름 ACME_ 같은 것) 그 글자가 경계다
    const startOk = !word(name[0]) || !word(line[i - 1]) || (small(line[i - 1]) && big(line[i]));
    const endOk = !word(name.at(-1)) || !word(line[e]) || (small(line[e - 1]) && big(line[e]));
    if (startOk && endOk) out.push([i, e]);
  }
  return out;
}

/**
 * 한 줄에 든 이름들. 긴 이름부터 찾고 찾은 자리는 지워, 긴 이름 안의 짧은 이름(예: "a-b" 안의 "a")을 따로 세지 않는다
 */
export function namesIn(line: string, names: readonly string[]): string[] {
  let rest = line;
  const out: string[] = [];
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    const found = spans(rest, n);
    if (!found.length) continue;
    out.push(n);
    const chars = rest.split("");
    for (const [s, e] of found) for (let k = s; k < e; k++) chars[k] = " ";
    rest = chars.join("");
  }
  return out;
}

/** 글에서 그 이름이 나오는 줄 */
export function mentions(text: string, name: string, names: readonly string[] = [name]): string[] {
  return text.split("\n").filter((l) => namesIn(l, names).includes(name));
}
