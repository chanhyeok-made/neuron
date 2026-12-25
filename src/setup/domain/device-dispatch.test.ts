/**
 * 기기 디스패처: 자리 찾기는 설정이 먼저이고, 자리는 제 입구(hooks 문)로 부르며 옛 판 자리는 그 판의 길로, 스크립트 글이 바뀌면 판을 올린다
 * @guards src/setup/domain/device-dispatch.ts
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deviceHomeOf } from "./script";
import { DEVICE_DISPATCH_REV, deviceDispatcherScript, deviceRevOf, placeCall, placesOf, placeTableLine } from "./device-dispatch";
import type { HarnessScript } from "./script";

const places = new Set(["/w/a", "/w/b", "/x"]);
const isPlace = (d: string) => places.has(d);
const children = (d: string) => [...places].filter((p) => p.startsWith(`${d.replace(/\/+$/, "")}/`) && !p.slice(d.length + 1).includes("/"));

describe("기기 디스패처", () => {
  it("자리 찾기: 세션 설정의 자리 하나만, 아니면 위로 올라가며 첫 자리, 없으면 바로 아래 자리 모두", () => {
    expect(placesOf("/w", "/w/b", isPlace, children)).toEqual(["/w/b"]);
    expect(placesOf("/w", "/nope", isPlace, children)).toEqual([]);
    expect(placesOf("/w/a/src/deep", undefined, isPlace, children)).toEqual(["/w/a"]);
    expect(placesOf("/w", undefined, isPlace, children)).toEqual(["/w/a", "/w/b"]);
    expect(placesOf("/x", undefined, isPlace, children)).toEqual(["/x"]);
    expect(placesOf("", undefined, isPlace, children)).toEqual([]);
  });
  it("자리 부르기: hooks 문을 아는 입구만 그 문으로, 모르는 입구·없는 입구는 건너뛴다", () => {
    expect(placeCall("/w/a/.dna/agent.mjs", "// dna-place-hooks", "codex", "Stop", false)).toEqual(["/w/a/.dna/agent.mjs", "hooks", "codex", "Stop"]);
    expect(placeCall("/w/a/.dna/agent.mjs", "// dna-place-hooks", "claude-code", "Stop", true)).toEqual(["/w/a/.dna/agent.mjs", "hooks", "claude-code", "Stop", "async"]);
    expect(placeCall("/w/a/.dna/agent.mjs", "옛 입구", "claude-code", "Stop", true)).toBeNull();
    expect(placeCall("/w/a/.dna/agent.mjs", null, "codex", "Stop", false)).toBeNull();
  });
  it("기기 dna 자리와 판: DNA_HOME이 먼저이고, 판은 스크립트 첫머리에서 읽는다", () => {
    expect(deviceHomeOf({ DNA_HOME: "/iso/" }, "/h")).toBe("/iso");
    expect(deviceHomeOf({}, "/h/")).toBe("/h/.dna");
    expect(deviceRevOf(deviceDispatcherScript())).toBe(DEVICE_DISPATCH_REV);
    expect(deviceRevOf(null)).toBe(0);
  });
  it("스크립트 글이 바뀌면 판(DEVICE_DISPATCH_REV)을 올린다: 기기엔 낮은 판과 같은 판의 다른 글만 덮어쓰므로, 올리지 않으면 고친 글이 판이 섞인 기기에서 오락가락한다", () => {
    // 2: 세션 설정이 원천 키만 줘도 읽는다(project 없이 keys.source, 2026-11-08)
    // 3: 세션 설정에 agentId(재기 이벤트에 붙는 에이전트 id, 2026-11-09)
    // 6: 세션 설정에 tools(에이전트가 꽂은 도구 역할 목록, 2026-11-11)
    // 7: 자리들의 덧붙일 글을 문단마다 한 번만 싣는다(저장소 여럿 붙은 세션, 2026-11-13)
    // 8: 세션 설정에 when(이 세션에 맞는 적용 조건, 2026-11-14)
    // 9: 세션 설정의 하네스에 pi(옛 판은 pi 세션 설정을 틀렸다고 읽는다, 2026-11-17)
    // 10: 세션 설정에 waive(이 프로젝트에서 뺄 부분과 까닭·허락, 옛 판은 모르는 칸이라 설정을 버린다, 2026-11-17)
    // 11: 합치기의 막음 판정을 blockOf 하나로(끝 훅 재기와 같이 쓴다, 동작은 같다, 2026-11-17)
    // 12: 머리 안내 글만(install-hooks가 같은 판의 다른 글도 덮어쓴다, 동작은 같다, 2026-11-18)
    // 13: 세션 설정의 하네스는 id 모양만 본다(어느 하네스가 있는지는 깐 하네스 표가 정한다, 옛 판은 목록 밖 하네스의 설정을 버린다, 2026-11-19)
    // 14: 자리마다 새 한도(900초)를 주지 않고 이 줄의 기한 하나를 넘기고, 다 된 자리는 덧붙일 글로 알린다(훅 기한 합, 2026-11-21)
    // 15: 자리 입구를 새 자리 폴더(.neuron)에서 먼저, 없으면 옛 폴더(.dna)에서 찾는다(이름 neuron 3층 3a, 2026-11-22)
    // 16: PreToolUse의 permissionDecision deny를 합치기와 재기에 보존한다(2026-11-27)
    // 17: 판을 가진 외부 공급자 세션 입력 검증(2026-11-27)
    // 18: 공급자 판 2의 동기 after-tool 입력(2026-11-28)
    // 20: hookExecution 판 2의 명시한 자리 목록·상태 경로(2026-11-28)
    // 21: 세션 설정 읽기가 hookObservation 판 1 칸을 안다(기기 디스패처의 동작은 같다, 2026-11-29)
    // 22: hooks 문을 모르는 옛 판(0.162.0까지) 자리 입구를 부르던 갈래를 걷었다(2026-12-08)
    // 23: 사람·에이전트에게 보이는 글귀의 제품 이름을 neuron으로(이름 neuron 4층 1단계, 2026-12-22)
    // 24: 새 이름(NEURON_*) 환경 변수를 안쪽 이름으로 옮긴다(이름 neuron 4층 2단계, 2026-12-22)
    // 25: 자리 입구가 알린 훅 표에서 고를 훅이 없는 줄은 자리 입구를 띄우지 않는다(도구 호출마다 node 8개, 2026-12-23)
    // 26: 세션 설정 읽기가 confinement 판 1 칸(자리가 준 쓰기 가둠)을 안다(기기 디스패처의 동작은 같다, 2026-12-23)
    // 27: 세션 설정 읽기가 said 판 1 칸(자리가 준 사람 말 파일)을 안다(기기 디스패처의 동작은 같다, 2026-12-23)
    // 28: 자리가 하나이고 입구가 알리면(dna-place-inline) 자리 입구를 띄우지 않고 같은 프로세스에서 돌린다(디스패처 하나에 node 2개, 2026-12-25)
    // 29: 세션 설정 읽기가 keepInstructions 칸(일터의 지시 글을 그대로 둠)을 안다(기기 디스패처의 동작은 같다, 2026-12-25)
    // 30: 세션 설정 읽기가 keepPlace 칸(일터 아래에 아무것도 쓰지 않음)을 안다(기기 디스패처의 동작은 같다, 2026-12-26)
    const seen = { 1: "21485da47e5b8a15", 2: "30fb14e7320eba94", 3: "2cb391a9a852495d", 4: "e3e52cb21bb07ea9", 5: "b6fbdcae5952bc8e", 6: "bbdba5bf81a1f70d", 7: "53d042f029fa8767", 8: "5f70c481156a5569", 9: "6ff9ba94eb1ff616", 10: "cf1868760e010787", 11: "563cef982cd17e07", 12: "7017f1f02ecb12d3", 13: "60d9c3de1454b77f", 14: "3d9ab663e33ebcc6", 15: "4316e5549f8d87fe", 16: "0575d1704563084c", 17: "0705ffb8a0612baa", 18: "5b5f10ea122bac31", 19: "ff50a7cdfd1376dd", 20: "8917789d6198ac6e", 21: "9f2a51fd1153db3d", 22: "935030d8995ea526", 23: "911c2be4604dca7e", 24: "cc57ede8d6ff7a74", 25: "927475bf6c84f322", 26: "7499f63fdc412f49", 27: "aedcd41e730edec1", 28: "928c72721e1c91f1", 29: "315b987266751356", 30: "ea57c5e8c15e8678" } as Record<number, string>;
    expect(createHash("sha256").update(deviceDispatcherScript()).digest("hex").slice(0, 16), "글이 바뀌었으면 판을 올리고 여기 지문을 더해요").toBe(seen[DEVICE_DISPATCH_REV]);
  });
  it("자리를 차례로 부를 때 자리마다 새 한도를 주지 않고 이 줄의 기한 하나를 넘기며, 기한이 다 된 자리는 돌리지 않고 덧붙일 글로 알린다", () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    // 자리 입구 둘: 받은 기한을 덧붙일 글로 돌려준다
    for (const p of ["a", "b"]) {
      mkdirSync(join(w, p, ".dna"), { recursive: true });
      writeFileSync(join(w, p, ".dna/agent.mjs"), `// dna-place-hooks\nprocess.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: "${p}:" + process.env.DNA_HOOK_DEADLINE } }));\n`);
    }
    const run = (deadline: string) => {
      const r = spawnSync(process.execPath, [boot, "claude-code", "Stop"], { cwd: w, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: w, DNA_HOOK_DEADLINE: deadline }, input: "{}", encoding: "utf8" });
      return String(JSON.parse(r.stdout).hookSpecificOutput.additionalContext);
    };
    const later = String(Date.now() + 60_000);
    expect(run(later)).toBe(`a:${later}\n\nb:${later}`);
    const gone = run("1");
    expect(gone).toContain(`자리 ${join(w, "a")}`);
    expect(gone).toContain("기한이 다 돼 돌리지 않았어요");
    expect(gone).not.toContain("a:1");
    rmSync(w, { recursive: true, force: true });
  });
  it("자리 입구는 새 자리 폴더(.neuron)에서 먼저 찾고, 없으면 옛 폴더(.dna)에서 찾는다: 둘 다 있으면 새 것만 부른다", () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    const entry = (p: string, dir: string) => {
      mkdirSync(join(w, p, dir), { recursive: true });
      writeFileSync(join(w, p, dir, "agent.mjs"), `// dna-place-hooks\nprocess.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: "${p}${dir}" } }));\n`);
    };
    entry("a", ".dna");
    entry("b", ".neuron");
    entry("c", ".dna");
    entry("c", ".neuron");
    const r = spawnSync(process.execPath, [boot, "claude-code", "Stop"], { cwd: w, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: w }, input: "{}", encoding: "utf8" });
    expect(String(JSON.parse(r.stdout).hookSpecificOutput.additionalContext)).toBe("a.dna\n\nb.neuron\n\nc.neuron");
    rmSync(w, { recursive: true, force: true });
  });
  it("자리 입구가 알린 훅 표에서 이 때·이 줄에 고를 훅이 없으면 자리 입구를 띄우지 않고, 표를 못 읽거나 늘 띄우는 때면 띄운다", () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    const mark = placeTableLine([{ harness: { id: "claude-code" }, hookTable: { file: ".claude/settings.local.json", always: ["Stop"] } } as unknown as HarnessScript]);
    mkdirSync(join(w, ".neuron"), { recursive: true });
    // 띄워지면 받은 때·줄을 글로 돌려준다
    writeFileSync(join(w, ".neuron/agent.mjs"), `// dna-place-hooks\n${mark}process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: process.argv[4], additionalContext: "ran " + process.argv.slice(4).join(" ") } }));\n`);
    const table = (t: unknown) => { mkdirSync(join(w, ".claude"), { recursive: true }); writeFileSync(join(w, ".claude/settings.local.json"), typeof t === "string" ? t : JSON.stringify(t)); };
    table({ hooks: { PreToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: "x" }] }], PostToolUse: [{ matcher: ".*", hooks: [{ type: "command", command: "x" }] }, { matcher: "Bash", hooks: [{ type: "command", command: "x", async: true }] }] } });
    const run = (event: string, bg: boolean, tool: string) => {
      const r = spawnSync(process.execPath, [boot, "claude-code", event, ...(bg ? ["async"] : [])], { cwd: w, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: w }, input: JSON.stringify({ tool_name: tool }), encoding: "utf8" });
      return r.stdout.trim() ? String(JSON.parse(r.stdout).hookSpecificOutput.additionalContext) : "";
    };
    expect(run("PreToolUse", false, "Read")).toBe("");
    expect(run("PreToolUse", true, "Edit")).toBe("");
    expect(run("PreToolUse", false, "Edit")).toBe("ran PreToolUse");
    expect(run("PostToolUse", false, "Read")).toBe("ran PostToolUse");
    expect(run("PostToolUse", true, "Read")).toBe("");
    expect(run("PostToolUse", true, "Bash")).toBe("ran PostToolUse async");
    expect(run("UserPromptSubmit", false, "")).toBe("");
    expect(run("Stop", true, "")).toBe("ran Stop async");
    table("{ 못 읽는 표");
    expect(run("PreToolUse", false, "Read")).toBe("ran PreToolUse");
    rmSync(w, { recursive: true, force: true });
  });
  it("기기 dna 자리는 deviceHomeOf 한 곳에서만 셈한다: 홈/.dna를 따로 짜 맞추는 곳이 생기면 DNA_HOME 격리가 그 자리에서 샌다", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []));
    const hits = files("src").filter((f) => /homedir\(\)[^;]*"\.dna|\/\.dna"/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual(["src/setup/domain/script.ts"]);
  });
});
