/**
 * go test 어댑터: -json 줄을 잎 시험으로 읽고, 씨앗·꾸러미를 go test에 그대로 넘긴다(가짜 go로)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { goModAt, goTestRunner, goTestRunOf } from "./go";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const home = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "dna-testaudit-"))); made.push(d); return d; };
const line = (o: Record<string, unknown>) => JSON.stringify(o);

// go 1.26이 낸 줄 그대로(2026-11-16): 빌드 실패 꾸러미, 하위 시험, 건너뜀
const SAMPLE = [
  line({ ImportPath: "ex/bad.test", Action: "build-fail" }),
  line({ Action: "fail", Package: "ex/bad", Elapsed: 0, FailedBuild: "ex/bad.test" }),
  line({ Action: "pass", Package: "ex/p", Test: "TestA", Elapsed: 1.25 }),
  line({ Action: "output", Package: "ex/p", Test: "TestA", Output: "글\n" }),
  line({ Action: "pass", Package: "ex/p", Test: "TestB/sub_one", Elapsed: 0 }),
  line({ Action: "fail", Package: "ex/p", Test: "TestB/sub2", Elapsed: 0 }),
  line({ Action: "fail", Package: "ex/p", Test: "TestB", Elapsed: 0 }),
  line({ Action: "skip", Package: "ex/p", Test: "TestS", Elapsed: 0 }),
  line({ Action: "fail", Package: "ex/p", Elapsed: 0.5 }),
  "go: 덧붙인 글",
].join("\n");

describe("goTestRunOf", () => {
  it("잎만 꾸러미·이름으로 세고(시간은 ms), 시험 없이 깨진 꾸러미는 (꾸러미) 하나로", () => {
    expect(goTestRunOf(SAMPLE).tests).toEqual([
      { file: "ex/p", name: "TestA", ms: 1250, outcome: "passed" },
      { file: "ex/p", name: "TestB/sub_one", ms: 0, outcome: "passed" },
      { file: "ex/p", name: "TestB/sub2", ms: 0, outcome: "failed" },
      { file: "ex/p", name: "TestS", ms: 0, outcome: "skipped" },
      { file: "ex/bad", name: "(꾸러미)", ms: 0, outcome: "failed" },
    ]);
  });
});

describe("goTestRunner", () => {
  it("-json -count=1에 씨앗(-shuffle)과 꾸러미를 넘기고, 시험 없이 깨지면 까닭을 담아 던진다", async () => {
    const root = home(), bin = home();
    writeFileSync(join(root, "go.mod"), "module ex\n");
    writeFileSync(join(bin, "go"), `#!/bin/sh\necho "$@" > ${JSON.stringify(join(root, "args"))}\nif [ "$4" = "-shuffle=9" ]; then echo 빌드를 못 했어요 >&2; exit 2; fi\necho '${line({ Action: "pass", Package: "ex/p", Test: "TestA", Elapsed: 0.01 })}'\n`);
    chmodSync(join(bin, "go"), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      const r = await goTestRunner(root).run({ seed: 3, files: ["ex/p"] });
      expect([goModAt(root), r.tests, readFileSync(join(root, "args"), "utf8").trim()]).toEqual([true, [{ file: "ex/p", name: "TestA", ms: 10, outcome: "passed" }], "test -json -count=1 -shuffle=3 ex/p"]);
      await goTestRunner(root).run({ files: ["ex/p"], serial: true });
      expect(readFileSync(join(root, "args"), "utf8").trim()).toBe("test -json -count=1 -p 1 -parallel 1 ex/p");
      await expect(goTestRunner(root).run({ seed: 9 })).rejects.toThrow(/끝 코드 2.*빌드를 못 했어요/);
    } finally {
      process.env.PATH = path;
    }
  });
});
