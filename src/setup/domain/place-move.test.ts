/**
 * 자리 폴더 옮기기: 새 폴더에 쓰는 고치기마다 옛 쌍둥이를 지우거나(커밋 파일) 넘기기로 두고(실행기·입구), 넘기기는 같은 프로세스에서 새 길을 돈다.
 * 손으로 쓴 옛 자리 길을 세는 인자와 본문 줄
 * @intent principle:code.api-compat@3
 * @guards src/setup/domain/place-move.ts
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FileEdit } from "./edit";
import { forwarderText, oldPlaceArgs, oldPlaceLine, placeMoves } from "./place-move";

const edit = (path: string, o: Partial<FileEdit> = {}): FileEdit => ({ path, by: "m", what: "w", next: () => "x", ...o }) as FileEdit;
const brief = (es: FileEdit[]) => es.map((e) => `${e.remove ? "-" : e.onlyIfExists ? ">" : "+"} ${e.path}${e.at ? ` @${e.at}` : ""}`);

describe("placeMoves", () => {
  it("커밋 파일의 옛 쌍둥이는 지우고, 실행기·입구는 옛 길에 있을 때만 넘기기로 둔다(입구는 세션 파일 그대로), 다른 세션 파일과 자리 폴더 밖은 그대로", () => {
    const out = placeMoves([
      edit(".neuron/neuron.mjs"),
      edit(".neuron/contracts.json"),
      edit(".neuron/agent.mjs", { at: "session", serves: "guard" }),
      edit(".neuron/hook.mjs", { at: "session" }),
      edit(".gitignore"),
    ]);
    expect(brief(out)).toEqual(["> .dna/dna.mjs", "- .dna/contracts.json", "> .dna/agent.mjs @session"]);
    expect(out[0]!.executable).toBe(true);
    expect(out[2]!.serves).toBe("guard");
    expect(out[0]!.next(null)).toContain('import "../.neuron/neuron.mjs";');
  });
  it("커밋하는 실행 파일(러너 스크립트)은 지우지 않고 옛 길에 있을 때만 셸 넘기기로 둔다: 저장소 워크플로가 옛 길로 부른다", () => {
    const out = placeMoves([edit(".neuron/runner/slot.sh", { executable: true }), edit(".neuron/runner/cache.sh", { executable: true }), edit(".neuron/session/session.mjs", { executable: true, at: "session", serves: "guard" })]);
    expect(brief(out)).toEqual(["> .dna/runner/slot.sh", "> .dna/runner/cache.sh"]);
    expect(out[0]!.executable).toBe(true);
    expect(out[0]!.next(null)).toContain('exec "$(dirname "$0")/../../.neuron/runner/slot.sh" "$@"');
  });
  it("같은 옛 길을 다른 고치기가 쓰거나 지우는 고치기면 아무것도 내지 않는다", () => {
    expect(placeMoves([edit(".neuron/made.json"), edit(".dna/made.json")])).toEqual([]);
    expect(placeMoves([edit(".neuron/made.json", { remove: true })])).toEqual([]);
  });
});

describe("넘기기", () => {
  it("옛 길로 부르면 새 길이 같은 프로세스에서 돌아 인자·출력·끝 코드가 그대로이고, 새 길은 제 자리에서 뿌리를 찾는다", () => {
    const root = mkdtempSync(join(tmpdir(), "dna-forward-"));
    const put = (p: string, t: string) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), t); };
    put(".neuron/neuron.mjs", `import { fileURLToPath } from "node:url";\nimport { dirname } from "node:path";\nconsole.log(process.pid, process.argv.slice(2).join(" "), dirname(dirname(fileURLToPath(import.meta.url))));\nprocess.exit(3);\n`);
    put(".dna/dna.mjs", forwarderText(".dna/dna.mjs", ".neuron/neuron.mjs"));
    const r = spawnSync("node", [".dna/dna.mjs", "check", "--ci"], { cwd: root, encoding: "utf8" });
    expect(r.status).toBe(3);
    const [pid, ...rest] = r.stdout.trim().split(" ");
    expect(Number(pid)).toBe(r.pid);
    expect(rest).toEqual(["check", "--ci", realpathSync(root)]);
    rmSync(root, { recursive: true, force: true });
  });
  it("셸 넘기기: 옛 길로 부르면 새 길이 같은 인자·작업 폴더로 돌고 끝 코드가 그대로다", () => {
    const root = mkdtempSync(join(tmpdir(), "dna-forward-sh-"));
    const put = (p: string, t: string) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), t, { mode: 0o755 }); };
    put(".neuron/runner/slot.sh", `#!/bin/sh\necho "$@" "$(pwd)"\nexit 4\n`);
    put(".dna/runner/slot.sh", forwarderText(".dna/runner/slot.sh", ".neuron/runner/slot.sh"));
    mkdirSync(join(root, "sub"));
    const r = spawnSync("../.dna/runner/slot.sh", ["one", "--", "make", "a b"], { cwd: join(root, "sub"), encoding: "utf8" });
    expect(r.status).toBe(4);
    expect(r.stdout.trim()).toBe(`one -- make a b ${realpathSync(join(root, "sub"))}`);
    rmSync(root, { recursive: true, force: true });
  });
});

describe("옛 자리 길 세기", () => {
  it("만든 파일 목록의 옛 폴더 길과 실행기·입구를 찾고, 자리 폴더·꾸러미 파일·선언·만든 파일은 빼고 센다", () => {
    const args = oldPlaceArgs([".neuron/made.json", ".dna/contracts.json", ".github/workflows/dna.yml"])!;
    expect(args.slice(0, 5)).toEqual(["grep", "-n", "-I", "-E", "-e"]);
    expect(args[5]).toBe("(^|[^[:alnum:]_.-])(\\.dna/agent\\.mjs|\\.dna/contracts\\.json|\\.dna/dna\\.mjs)");
    expect(args).toEqual(expect.arrayContaining([":(exclude).neuron", ":(exclude).dna", ":(exclude)package.json", ":(exclude).github/workflows/dna.yml"]));
  });
  it("줄: 센 수와 파일, 0곳, 세지 못한 까닭", () => {
    expect(oldPlaceLine({ total: 3, files: [{ path: "Makefile", lines: 1 }, { path: "scripts/ci.sh", lines: 2 }] })).toBe("옛 자리 길 3곳(Makefile 1, scripts/ci.sh 2): 2026-12-31까지 지금 길(.neuron/ 아래 같은 길, 실행기는 .neuron/neuron.mjs)로 고쳐요. 그날 옛 길 넘기기를 걷어요");
    expect(oldPlaceLine({ total: 0, files: [] })).toBe("옛 자리 길 0곳");
    expect(oldPlaceLine(null, "git 없음")).toBe("옛 자리 길을 세지 못했어요: git 없음");
  });
});
