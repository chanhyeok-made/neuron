/**
 * 틀 코드(src·bin에서 칸 지도가 구현 예나 얹은 층으로 적지 않은 모든 파일)의 경계를 틀의 칸 지도(src/frame-map.json) 한 곳대로 지킨다.
 * 구현 예·얹은 층(칸 지도와 층 표 src/<층>/frame.json의 parts)을 가져오는 틀 파일은 표(slotUsers)에 적은 것뿐이고 저마다 걷는 조건이 있는 까닭을 단다.
 * 거꾸로 구현 예·얹은 층은 틀에 문(src/frame.ts)으로만 닿고, 문 밖으로 닿는 길은 표(reach)에 적은 것뿐이다. 검사 밖에 둔 시험 글의 수는 표(unchecked)와 칸마다 맞춘다.
 * 틀 코드(시험 글 빼고)의 하네스 이름은 남긴 표(harnessLeft)와 줄 수까지 같다. 얹은 층의 이름(우리 층은 src/our/code-names.test.ts)은 그 층이 센다: 틀은 그 층을 모른다.
 * 남긴 것은 까닭·걷는 조건과 표 한 곳에, 걷는 조건이 "없음"인 줄은 0. 이 파일은 이름을 하나도 적지 않는다.
 * @guards src bin
 * @intent principle:meta.layers@4 principle:meta.check-over-memory@2 principle:code.decisive-checks@1 principle:meta.one-source@3
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it } from "vitest";
import { globMatches } from "./contracts/glob";
import { harnessIds } from "./assembly";
import { FRAME_MAP, frameMap, layerTables, type LeftEntry, type LeftKind, namesIn } from "./framework-names";

const ROOT = join(import.meta.dirname, "..");
const table = frameMap(ROOT);
/** 얹은 층의 표(없으면 틀과 구현 예만인 트리) */
const layers = layerTables(ROOT);
const parts = [...table.parts, ...layers.flatMap((l) => l.table.parts)];
/** 검사 밖에 둔 수: 칸마다 그 칸을 적은 표(틀의 칸 지도나 그 층 표)에서 */
const declared = (key: string): Record<string, number> => Object.assign({}, table.unchecked[key]?.files, ...layers.map((l) => l.table.unchecked?.[key]?.files));
const partNames = [...new Set(parts.map((p) => p.part))];

const TEXT = /\.(ts|mts|mjs|cjs|js|json|md|sh|ya?ml)$/;
const walk = (d: string, out: string[] = []): string[] => {
  for (const e of readdirSync(join(ROOT, d))) {
    const p = `${d}/${e}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (TEXT.test(e)) out.push(p);
  }
  return out;
};
const files = [...walk("src"), ...walk("bin")];
const partOf = (f: string) => parts.find((p) => globMatches(p.glob)(f))?.part ?? "틀";
/** 틀 파일(칸 지도 자신은 구현 예·하네스의 이름을 적는 표라 빼고 센다) */
const frame = files.filter((f) => partOf(f) === "틀" && f !== FRAME_MAP);

const TESTS = /\.test\.ts$|\/__fixtures__\//;

/** 틀 코드의 하네스 이름: 깐 하네스 id(조립에서 뽑는다)를 따옴표로 적은 글자와, 표의 하네스 낱말(harnessWords). 이름으로 가르는 코드를 센다 */
const harnessIdsNow = harnessIds();
const harnessWords = Object.keys(table.harnessWords);
const QUOTED = (id: string) => new RegExp(`["'\`]${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`);
const COMMENT_ONLY = /^\s*(?:\*|\/\/|\/\*)/;
/** 줄 하나에 든 하네스 이름(주석만인 줄은 없음: 예로 든 말은 리뷰로 본다) */
const harnessNamesIn = (l: string): string[] => (COMMENT_ONLY.test(l) ? [] : [...harnessIdsNow.filter((id) => QUOTED(id).test(l)), ...namesIn(l, harnessWords)]);
/** 틀 코드(시험 글·시험 받침 빼고)의 파일마다 하네스 이름이 든 줄 수: "파일\0이름" → 줄 수 */
function harnessFound(): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of frame.filter((f) => !TESTS.test(f))) for (const l of readFileSync(join(ROOT, f), "utf8").split("\n")) for (const n of harnessNamesIn(l)) out.set(`${f}\u0000${n}`, (out.get(`${f}\u0000${n}`) ?? 0) + 1);
  return out;
}
/** 표와 센 것이 다른 곳 */
function leftDiff(rows: readonly LeftEntry[], got: Map<string, number>): string[] {
  const want = new Map<string, number>();
  for (const e of rows) want.set(`${e.file}\u0000${e.name}`, (want.get(`${e.file}\u0000${e.name}`) ?? 0) + e.lines);
  return [...new Set([...want.keys(), ...got.keys()])]
    .filter((k) => (want.get(k) ?? 0) !== (got.get(k) ?? 0))
    .map((k) => { const [file, name] = k.split("\u0000"); return `${file} ${name}: 표 ${want.get(k) ?? 0}줄, 지금 ${got.get(k) ?? 0}줄`; });
}
/** 가져온 경로를 파일로(확장자 없이·.js로 적은 것·index) */
const resolve = (p: string) => [p, `${p}.ts`, `${p}/index.ts`, p.replace(/\.m?js$/, ".ts"), `${p}.mjs`].find((c) => existsSync(join(ROOT, c)) && statSync(join(ROOT, c)).isFile()) ?? p;
/** 이 파일이 가져오는 이 저장소의 파일 */
const imports = (f: string) => [...readFileSync(join(ROOT, f), "utf8").matchAll(/(?:from |import\(|export \* from )["'](\.[^"']+)["']/g)].map((m) => resolve(normalize(join(dirname(f), m[1]!))));
/** 이 틀 파일이 가져오는 구현 예·우리 층 파일 */
const reached = (f: string) => imports(f).filter((d) => partOf(d) !== "틀");
/** 틀의 문: 구현 예·우리 층이 틀에 닿는 길(cli 꾸러미 몫과, 그 꾸러미를 가져올 수 없는 tools·core 꾸러미 몫. 앞의 것이 뒤의 것을 그대로 다시 낸다) */
const DOORS = ["src/frame.ts", "src/source/frame.ts", "src/contracts/frame.ts"];
/** 이 구현 예·우리 층 파일이 문 밖으로 닿는 틀 파일 */
const pastDoor = (f: string) => [...new Set(imports(f).filter((d) => partOf(d) === "틀" && !DOORS.includes(d)))].sort();
const slots = files.filter((f) => partOf(f) !== "틀" && /\.(ts|mts)$/.test(f));

const KINDS: readonly LeftKind[] = ["own", "field", "dated", "planned"];
const today = new Date().toISOString().slice(0, 10);

describe("틀 코드의 칸", () => {
  it("틀 파일을 뽑는다(빈 목록이면 시험이 아무것도 안 본다)", () => {
    expect(frame.length).toBeGreaterThan(100);
  });

  it("칸 지도와 층 표의 경로는 모두 있는 파일을 가리킨다", () => {
    expect(parts.filter((p) => !files.some(globMatches(p.glob))).map((p) => p.glob)).toEqual([]);
  });

  it("이름은 식별자 안에 붙어 있어도 센다(`_`·`-`·낱말 경계), 다른 낱말 속은 세지 않는다", () => {
    const n = ["acme", "가람"];
    expect(["ACME_KEY", "fakeAcme", "x-acme-y", "acmeAdmin", "@acme/dna", "가람이"].map((l) => namesIn(l, n))).toEqual([["acme"], ["acme"], ["acme"], ["acme"], ["acme"], ["가람"]]);
    expect(["acmes", "macme", "ACMEX", "acme2"].map((l) => namesIn(l, n))).toEqual([[], [], [], []]);
    // 앞머리 이름(끝이 _)은 뒤에 무엇이 붙어도 센다
    expect(["env.ACME_URL", "$ACME_KEY_SINK", "XACME_URL", "1ACME"].map((l) => namesIn(l, ["ACME_"]))).toEqual([["ACME_"], ["ACME_"], [], []]);
  });

  it(`틀 코드(시험 글 빼고)의 하네스 이름(깐 하네스 id를 따옴표로 적은 것, 표의 하네스 낱말)은 ${FRAME_MAP}의 harnessLeft와 줄 수까지 같다: 하네스 이름으로 가르는 코드가 새로 들면 실패한다`, () => {
    expect(harnessIdsNow.length).toBeGreaterThan(0);
    expect(Object.entries(table.harnessWords).filter(([, why]) => !why).map(([w]) => w)).toEqual([]);
    expect(leftDiff(table.harnessLeft, harnessFound())).toEqual([]);
    expect(harnessNamesIn('  // "codex"만 적은 주석')).toEqual([]);
  });

  it("남긴 줄마다 까닭이 있고, 까닭마다 걷는 조건이 있으며, 쓰지 않는 까닭은 없다", () => {
    expect(table.harnessLeft.filter((e) => !table.reasons[e.why] || !(e.lines > 0)).map((e) => `${e.file} ${e.name} ${e.why}`)).toEqual([]);
    const used = new Set([...table.harnessLeft.map((e) => e.why), ...Object.values(table.slotUsers).map((u) => u.why), ...Object.values(table.reach).map((u) => u.why)]);
    expect(Object.keys(table.reasons).filter((r) => !used.has(r))).toEqual([]);
    const bad = Object.entries(table.reasons).filter(([, r]) =>
      !KINDS.includes(r.kind) || !r.why || !r.remove ||
      (r.kind === "planned" && !(typeof r.step === "number")) ||
      ((r.kind === "dated" || r.kind === "planned") && !(typeof r.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.until))));
    expect(bad.map(([id]) => id)).toEqual([]);
  });

  it("날짜 단 옛 길(dated)과 걷을 걸음이 정해진 것(planned)은 그날이 지나면 막는다(걸음이 오지 않아도 영영 남지 않는다)", () => {
    expect(Object.entries(table.reasons).filter(([, r]) => (r.kind === "dated" || r.kind === "planned") && r.until! < today).map(([id, r]) => `${id}: ${r.until} 지남(${r.remove})`)).toEqual([]);
  });

  it("구현 예·얹은 층(칸 지도·층 표의 parts)을 가져오는 틀 파일은 표(slotUsers)에 적은 것과 같고, 저마다 걷는 조건이 있는 까닭을 단다(시험 글·시험 받침 __fixtures__ 빼고)", () => {
    const users = frame.filter((f) => !TESTS.test(f) && reached(f).length).sort();
    expect(users).toEqual(Object.keys(table.slotUsers).sort());
    expect(Object.entries(table.slotUsers).filter(([, u]) => !u.does || !table.reasons[u.why] || table.reasons[u.why]!.kind === "own").map(([f]) => f)).toEqual([]);
  });

  it("구현 예·얹은 층은 틀에 문(src/frame.ts와 tools·core 꾸러미 몫)으로만 닿는다: 문 밖으로 닿는 길은 표(reach)에 적은 것과 같고, 저마다 걷는 조건이 있는 까닭을 단다(시험 글·시험 받침 __fixtures__ 빼고)", () => {
    const got = Object.fromEntries(slots.filter((f) => !TESTS.test(f) && pastDoor(f).length).map((f) => [f, pastDoor(f)]));
    const want = Object.fromEntries(Object.entries(table.reach).map(([f, r]) => [f, [...r.to].sort()]));
    expect(got).toEqual(want);
    expect(Object.entries(table.reach).filter(([, r]) => !r.does || !table.reasons[r.why] || table.reasons[r.why]!.kind === "own").map(([f]) => f)).toEqual([]);
  });

  it("문 밖으로 닿는 구현 예·얹은 층의 시험 글 수는 칸마다 표(unchecked.implTests)의 수와 같다(나눌 때 옮기거나 고칠 시험의 수)", () => {
    const tests = slots.filter((f) => TESTS.test(f) && pastDoor(f).length);
    expect(table.unchecked.implTests?.what && table.unchecked.implTests.why && table.unchecked.implTests.remove).toBeTruthy();
    const got = Object.fromEntries(partNames.map((p) => [p, tests.filter((f) => partOf(f) === p).length]).filter(([, n]) => n));
    expect(got).toEqual(Object.fromEntries(Object.entries(declared("implTests")).filter(([, n]) => n)));
  });

  it("검사 밖에 둔 시험 글이 구현 예·얹은 층을 가져오는 수는 칸마다 표(unchecked.tests)의 수와 같다(갈아 끼울 때 고칠 틀 시험의 수)", () => {
    const tests = frame.filter((f) => TESTS.test(f));
    expect(table.unchecked.tests?.what && table.unchecked.tests.why && table.unchecked.tests.remove).toBeTruthy();
    const got = Object.fromEntries(partNames.map((p) => [p, tests.filter((f) => reached(f).some((d) => partOf(d) === p)).length]).filter(([, n]) => n));
    expect(got).toEqual(Object.fromEntries(Object.entries(declared("tests")).filter(([, n]) => n)));
  });

  it("남긴 표의 파일은 틀 파일이다(구현 예·얹은 층의 이름은 표에 적지 않는다)", () => {
    const set = new Set(frame);
    expect(table.harnessLeft.filter((e) => !set.has(e.file)).map((e) => e.file)).toEqual([]);
  });
});
