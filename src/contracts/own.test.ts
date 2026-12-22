/**
 * 선언 표를 바깥 열쇠로 묻는 곳(review F8~F14): 물려받은 이름(constructor·toString·__proto__)을 아는 열쇠로 받지 않는다.
 * 곳마다 옛 코드(`in`·`표[열쇠]`)에서는 받거나 터졌다. 같은 꼴이 다시 들어오지 않게 src의 `in 대문자표` 꼴도 센다
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planChange } from "../intent/changes";
import { parseIntents } from "../intent/format";
import { isLayer } from "../intent/layers";
import { checkEvent, SHAPE } from "../metrics/domain/event";
import { packHooks } from "../setup/modules/worklog";
import type { WorklogTool } from "../setup/domain/worklog-tool";
import { isPlatform } from "../tools/asc/domain/model";
import { reportProblems } from "./feedback";
import { hasOwnKey, ownOf } from "./own";
import { readPermissions } from "./permissions";
import { productFieldNamed } from "../directory";

const INHERITED = ["constructor", "toString", "__proto__", "hasOwnProperty"];

describe("제 열쇠만 묻기", () => {
  it("ownOf·hasOwnKey: 제 열쇠만, 글이 아니면 없음", () => {
    const t = { a: 1 } as const;
    expect(ownOf(t, "a")).toBe(1);
    for (const k of INHERITED) { expect(ownOf(t, k)).toBeUndefined(); expect(hasOwnKey(t, k)).toBe(false); }
    expect(hasOwnKey(t, undefined)).toBe(false);
    expect(hasOwnKey(t, 1)).toBe(false);
  });
  it("F8 의도 더하기: constructor:x는 모르는 종류", () => {
    const r = planChange({ op: "add", id: "constructor:x", doc: "rules", topic: "dna", title: "t" }, [], [], { why: "w" }, () => false);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain("종류");
  });
  it("F9 재기 계약: 종류 constructor는 터지지 않고 모르는 종류", () => {
    for (const k of INHERITED) expect(checkEvent({ kind: k, source: "cli" }, SHAPE)).toEqual([`모르는 종류 ${k}`]);
  });
  it("F10 제보: 종류 toString은 고르라고 한다", () => {
    for (const k of INHERITED) expect(reportProblems({ title: "t", kind: k as never, from: "x" })).toContain(reportProblems({ title: "t", from: "x" }).find((p) => p.startsWith("종류"))!);
  });
  it("F11 허락: 종류 칸 constructor는 틀린 행", () => {
    for (const k of INHERITED) {
      const r = readPermissions([{ title: "까닭", values: { 규칙: "Bash(ls)", 종류: k } }]);
      expect(r.problems).toHaveLength(1);
      expect([...r.allow, ...r.deny, ...r.ask]).toEqual([]);
    }
  });
  it("F12 제품 칸 이름: constructor는 모르는 칸", () => {
    for (const k of INHERITED) expect(productFieldNamed(k)).toBeUndefined();
  });
  it("F13 작업 기록 훅 묶음: 때 constructor는 모르는 때", () => {
    const tool = { packHome: /^\.claude\/pack\//, packDir: ".dna/pack", signalRun: /\sdocs$/, say: { pack: "훅 묶음" } } as unknown as WorklogTool;
    const r = packHooks(tool, JSON.stringify({ constructor: [{ hooks: [{ type: "command", command: ".claude/pack/x.sh" }] }], toString: [] }));
    expect(r.hooks).toEqual([]);
    expect(r.problems.filter((p) => p.includes("neuron이 몰라요"))).toHaveLength(2);
  });
  it("F14 ASC 플랫폼: constructor는 플랫폼이 아니다", () => {
    for (const k of INHERITED) expect(isPlatform(k)).toBe(false);
  });
  it("같은 꼴: 의도 층·형식도 물려받은 이름을 받지 않는다", () => {
    for (const k of INHERITED) expect(isLayer(k)).toBe(false);
    const { intents, problems } = parseIntents("## 규칙\n\n### 제목\n`rule:a.b` · 판 1\n\n- toString: x\n");
    expect(problems).toEqual([]);
    expect(intents[0]!.text).toBe("- toString: x");
  });
  it("src 코드(시험 빼고)에 `in 대문자표`로 선언 표를 묻는 곳이 없다(hasOwnKey·Object.hasOwn을 쓴다)", () => {
    const root = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
    const hits = walk(root).flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, i) => (/^\s*(\/\/|\*)/.test(l) || !/[\w\])"'] in [A-Z][A-Z0-9_]{2,}\b/.test(l) ? [] : [`${f.slice(root.length + 1)}:${i + 1}`])));
    expect(hits).toEqual([]);
  });
});
