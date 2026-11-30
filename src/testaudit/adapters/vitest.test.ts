/**
 * vitest 어댑터: 보고서를 경계에서 한 번 확인하고, 시험 도구에 씨앗·파일을 그대로 넘긴다
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { VITEST_NOT_INSTALLED, vitestAt, vitestRunner, vitestRunOf } from "./vitest";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const home = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "dna-testaudit-"))); made.push(d); return d; };

describe("vitestRunOf", () => {
  it("파일 경로는 저장소 기준으로, 이름은 describe › 제목으로, 시험 없이 깨진 파일은 (파일) 하나로 남긴다", () => {
    const root = "/r";
    const r = vitestRunOf({ testResults: [
      { name: "/r/src/a.test.ts", status: "passed", assertionResults: [{ ancestorTitles: ["묶음"], title: "하나", status: "passed", duration: 12 }, { ancestorTitles: [], title: "둘", status: "pending" }] },
      { name: "/r/src/broken.test.ts", status: "failed", assertionResults: [] },
    ] }, root);
    expect(r.tests).toEqual([
      { file: "src/a.test.ts", name: "묶음 › 하나", ms: 12, outcome: "passed" },
      { file: "src/a.test.ts", name: "둘", ms: 0, outcome: "skipped" },
      { file: "src/broken.test.ts", name: "(파일)", ms: 0, outcome: "failed" },
    ]);
  });
  it("모양이 다르면 던진다", () => {
    expect(() => vitestRunOf({}, "/r")).toThrow("testResults");
    expect(() => vitestRunOf({ testResults: [{ name: "x" }] }, "/r")).toThrow("assertionResults");
  });
});

describe("vitestRunner", () => {
  it("저장소의 vitest에 씨앗·파일·JSON 보고서 자리를 넘기고, 깨진 시험이 있어(끝 코드 1) 보고서를 읽는다", async () => {
    const root = home();
    mkdirSync(join(root, "node_modules", ".bin"), { recursive: true });
    const bin = join(root, "node_modules", ".bin", "vitest");
    // 가짜 vitest: 받은 인자를 적고, 보고서 자리에 시험 하나를 쓴 뒤 1로 끝난다
    writeFileSync(bin, `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(join(root, "args.json"))}, JSON.stringify(args));
const out = args.find((a) => a.startsWith("--outputFile=")).slice("--outputFile=".length);
fs.writeFileSync(out, JSON.stringify({ testResults: [{ name: process.cwd() + "/src/a.test.ts", status: "failed", assertionResults: [{ ancestorTitles: [], title: "하나", status: "failed", duration: 3 }] }] }));
process.exit(1);
`);
    chmodSync(bin, 0o755);
    expect(vitestAt(root)).toEqual({ kind: "ok", bin });
    const r = await vitestRunner(root, bin).run({ seed: 7, files: ["src/a.test.ts"] });
    const args = JSON.parse(readFileSync(join(root, "args.json"), "utf8")) as string[];
    expect([r.tests, args.filter((a) => !a.startsWith("--outputFile="))]).toEqual([[{ file: "src/a.test.ts", name: "하나", ms: 3, outcome: "failed" }], ["run", "src/a.test.ts", "--reporter=json", "--sequence.shuffle", "--sequence.seed=7"]]);
  });
  it("보고서를 내지 못하면 끝 코드와 stderr 끝을 담아 던지고, vitest가 없으면 none, package.json이 쓰는데 깔리지 않았으면 설치하라고 한다", async () => {
    const root = home();
    const bin = join(root, "vitest");
    writeFileSync(bin, "#!/bin/sh\necho 설정을 못 읽었어요 >&2\nexit 2\n");
    chmodSync(bin, 0o755);
    await expect(vitestRunner(root, bin).run({})).rejects.toThrow(/끝 코드 2.*설정을 못 읽었어요/);
    expect(vitestAt(root)).toEqual({ kind: "none" });
    writeFileSync(join(root, "package.json"), JSON.stringify({ devDependencies: { vitest: "^4" } }));
    expect(vitestAt(root)).toEqual({ kind: "bad", reason: VITEST_NOT_INSTALLED });
  });
});
