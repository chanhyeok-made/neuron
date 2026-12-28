/**
 * 틀은 원천의 이름을 모른다(7b-2, 설계 9611e4f1 7차례): 어댑터(…/adapters/) 밖의 코드 줄에 원천 이름(우리 층이 고른 기본 원천 종류, EXAMPLE_SOURCES.default)이 0번이다.
 * 원천 이름·값·길은 원천 종류의 선언 쪽(source/adapters/<종류>-kind)과 어댑터에만 있고, 틀은 종류 표(SourceKinds)로만 받는다.
 * 세는 것은 코드 줄이다(주석 줄의 근거 글·설계 id는 세지 않는다). 허용 목록은 까닭과 함께 두고, 허용한 파일에 이름이 없어지면 그 줄도 걷게 막는다.
 * 추상이 잘됐는지는 재지 않는다(rule:neuron.abstract-first): 이 시험은 이름이 몇 번 나오나라는 딱 갈리는 사실만 본다. 조정이 7b에 둔 끝난 기준이다(대화 76bf7680a066959c2b71 차례 1·7).
 * 대조(허용 목록 밖에서 원천 이름을 부르는 코드 줄): 7b-2 앞(0.357.0) 42줄 → 뒤 0줄. 허용 목록: 0.385.0에 작업 기록 셋(worklog·verify·worklog-tasks)을 작업 기록 자리(WorklogTool)와 구현(setup/adapters/<종류>-worklog)으로 쪼개 걷어 조립 지점 하나만 남는다
 * @guards src
 * @intent principle:code.ports-adapters@1 principle:code.decisive-checks@1
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { EXAMPLE_SOURCES } from "./__fixtures__/example-assembly";
import { layerFileOf } from "./framework-names";

const SRC = join(import.meta.dirname);
const files = (d: string): string[] =>
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? (n === "__fixtures__" ? [] : files(join(d, n))) : n.endsWith(".ts") && !n.endsWith(".test.ts") ? [join(d, n)] : []));
const NAME = new RegExp(EXAMPLE_SOURCES.default!, "i");
const isComment = (line: string) => /^\s*(\*|\/\/|\/\*)/.test(line);

/** 틀 위에 얹은 층(층 표 src/<층>/frame.json의 칸): 조립 지점처럼 깔 원천 종류를 골라 이름으로 부르는 곳이라 틀이 아니다 */
const isLayered = layerFileOf(join(SRC, ".."));
/** 원천 이름을 불러도 되는 틀 파일과 까닭(지금 없음: 0.382.0에 조립 지점을 우리 층으로 옮긴 뒤로 틀은 이름을 부르지 않는다) */
const ALLOWED: Readonly<Record<string, string>> = {};

const hits = files(SRC).flatMap((f) => {
  const rel = relative(SRC, f);
  if (rel.split("/").includes("adapters") || isLayered(`src/${rel}`)) return [];
  return readFileSync(f, "utf8").split("\n").flatMap((line, i) => (NAME.test(line) && !isComment(line) ? [{ rel, at: `${rel}:${i + 1}`, line: line.trim().slice(0, 120) }] : []));
});

describe("틀은 원천 이름을 모른다", () => {
  it("어댑터 밖의 코드 줄에 원천 이름이 없다(허용 목록 밖)", () => {
    expect(hits.filter((h) => !(h.rel in ALLOWED)).map((h) => `${h.at} ${h.line}`)).toEqual([]);
  });
  it("허용 목록은 실제로 이름을 부르는 파일만 든다(걷힌 파일은 목록에서도 걷는다)", () => {
    const used = new Set(hits.map((h) => h.rel));
    expect(Object.keys(ALLOWED).filter((f) => !used.has(f))).toEqual([]);
  });
});
