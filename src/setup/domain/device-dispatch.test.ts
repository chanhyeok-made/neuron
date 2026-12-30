/**
 * 기기 디스패처: 자리 찾기는 설정이 먼저이고, 자리는 제 입구(hooks 문)로 부르며 옛 판 자리는 그 판의 길로, 스크립트 글이 바뀌면 판을 올린다
 * @guards src/setup/domain/device-dispatch.ts
 */
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deviceHomeOf, oldHomeNotice } from "./script";
import { startProofRead } from "../../contracts/start-proof";
import { DEVICE_DISPATCH_REV, deviceDispatcherScript, deviceRevOf, placeCall, placeInline, placeKeepHeld, placesOf, placeTableLine } from "./device-dispatch";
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
    expect(placeCall("/w/a/.neuron/agent.mjs", "// neuron-place-hooks", "codex", "Stop", false)).toEqual(["/w/a/.neuron/agent.mjs", "hooks", "codex", "Stop"]);
    expect([placeInline("// neuron-place-inline: x", 1), placeInline("// dna-place-inline: x", 1), placeInline("// neuron-place-inline: x", 2)]).toEqual([true, true, false]);
    expect(deviceRevOf("// neuron-device-dispatch rev 41")).toBe(41);
    expect(placeCall("/w/a/.dna/agent.mjs", "옛 입구", "claude-code", "Stop", true)).toBeNull();
    expect(placeCall("/w/a/.dna/agent.mjs", null, "codex", "Stop", false)).toBeNull();
  });
  it("기기 neuron 자리와 판: NEURON_HOME이 먼저이고, 판은 스크립트 첫머리에서 읽는다", () => {
    const has = (...paths: string[]) => (p: string) => paths.includes(p);
    expect(deviceHomeOf({ NEURON_HOME: "/iso/" }, "/h", has("/h/.dna"))).toBe("/iso");
    expect(deviceHomeOf({}, "/h/", has())).toBe("/h/.neuron");
    // 옛 폴더만 쓰던 기기는 그대로 쓴다. neuron start가 만든 홈/.neuron/<이름>만으로는 옮긴 것이 아니다
    expect(deviceHomeOf({}, "/h", has("/h/.dna", "/h/.neuron", "/h/.neuron/helper"))).toBe("/h/.dna");
    // 새 폴더에 기기 파일이 하나라도 있으면 새 폴더다(옛 판이 옛 폴더를 다시 만들어도 돌아가지 않는다)
    for (const f of ["dispatch.mjs", "places.json", "keys"]) expect(deviceHomeOf({}, "/h", has("/h/.dna", `/h/.neuron/${f}`))).toBe("/h/.neuron");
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
    // 31: keepPlace 세션이면 표시(dna-keep-place) 없는 입구의 시작 훅을 부르지 않고, 부르는 입구의 git 선택 잠금을 끈다(2026-12-26)
    // 32: 그렇게 건너뛴 시작 훅의 증거(hooks 0, held keep-place)를 디스패처가 띄운 쪽 증거 자리에 쓰고 열쇠 답을 기다린다(2026-12-26)
    // 33: 옮겨 싣는 함수 글에서 주석과 형을 지운 빈칸을 걷는다(domain/fn-text, 동작은 같다, 2026-12-27)
    // 34: 옛 자리 폴더(.dna)의 입구를 찾던 갈래를 걷었다(2026-12-28)
    // 35: 환경 변수 옮기기가 안쪽이 이미 새 이름인 것(Notion 열쇠)을 거꾸로 옮긴다(2026-12-28)
    // 36: 꾸러미 읽기 토큰은 한쪽 이름만 와도(빈 글은 안 온 것) 두 이름을 다 채운다(2026-12-28)
    // 37: 하네스 실행 파일·추적 등 안쪽 이름 18개를 새 이름으로 뒤집는다(2026-12-28)
    // 38: 자리 입구의 표시(hooks·inline·hook-table)를 neuron- 이름으로도 알아본다(2026-12-29)
    // 39: 조직 값과 바꾸기 허락도 새 이름(NEURON_ORG·NEURON_ORG_CHANGE)으로 받는다(디스패처의 동작은 같다, 2026-12-29)
    // 40: SQL 원천 키를 안쪽도 새 이름(NEURON_SQL_KEY)으로 읽는다(디스패처의 동작은 같다, 2026-12-29)
    // 41: 자리와의 계약 이름을 안쪽도 새 이름(NEURON_SESSION_CONFIG 등)으로 읽고, 자리 입구에는 두 이름을 다 넘긴다(2026-12-29)
    // 42: 기기 자리·기한·세션 폴더 등 남은 이름도 안쪽이 새 이름이고, 자리 입구에는 두 이름을 다 넘긴다(2026-12-30)
    // 43: 조직 값과 바꾸기 허락도 안쪽이 새 이름이고, 자리 입구에는 두 이름을 다 넘긴다(2026-12-30)
    const seen = { 1: "21485da47e5b8a15", 2: "30fb14e7320eba94", 3: "2cb391a9a852495d", 4: "e3e52cb21bb07ea9", 5: "b6fbdcae5952bc8e", 6: "bbdba5bf81a1f70d", 7: "53d042f029fa8767", 8: "5f70c481156a5569", 9: "6ff9ba94eb1ff616", 10: "cf1868760e010787", 11: "563cef982cd17e07", 12: "7017f1f02ecb12d3", 13: "60d9c3de1454b77f", 14: "3d9ab663e33ebcc6", 15: "4316e5549f8d87fe", 16: "0575d1704563084c", 17: "0705ffb8a0612baa", 18: "5b5f10ea122bac31", 19: "ff50a7cdfd1376dd", 20: "8917789d6198ac6e", 21: "9f2a51fd1153db3d", 22: "935030d8995ea526", 23: "911c2be4604dca7e", 24: "cc57ede8d6ff7a74", 25: "927475bf6c84f322", 26: "7499f63fdc412f49", 27: "aedcd41e730edec1", 28: "928c72721e1c91f1", 29: "315b987266751356", 30: "ea57c5e8c15e8678", 31: "b79c55f2ae7fa399", 32: "aa0d90f913b2b4d5", 33: "b0b4ef70584a29c5", 34: "818b773440f48e95", 35: "7fc30cb94c260678", 36: "b5150b178491691c", 37: "c31a22ee821aa566", 38: "82c8f4b4d3a70b72", 39: "eb3d2ad7ca3c5d34", 40: "c9299450670e5c11", 41: "ab8b2658f35bf036", 42: "693bc650292c47aa", 43: "4c898c7817d09aef" } as Record<number, string>;
    expect(createHash("sha256").update(deviceDispatcherScript()).digest("hex").slice(0, 16), "글이 바뀌었으면 판을 올리고 여기 지문을 더해요").toBe(seen[DEVICE_DISPATCH_REV]);
  });
  it("자리를 차례로 부를 때 자리마다 새 한도를 주지 않고 이 줄의 기한 하나를 넘기며, 기한이 다 된 자리는 돌리지 않고 덧붙일 글로 알린다", () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    // 자리 입구 둘: 받은 기한을 덧붙일 글로 돌려준다
    for (const p of ["a", "b"]) {
      mkdirSync(join(w, p, ".neuron"), { recursive: true });
      writeFileSync(join(w, p, ".neuron/agent.mjs"), `// dna-place-hooks\nprocess.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: "${p}:" + process.env.NEURON_HOOK_DEADLINE } }));\n`);
    }
    const run = (deadline: string) => {
      const r = spawnSync(process.execPath, [boot, "claude-code", "Stop"], { cwd: w, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: w, NEURON_HOOK_DEADLINE: deadline }, input: "{}", encoding: "utf8" });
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
  it("자리 입구는 자리 폴더(.neuron)에서만 찾는다: 옛 폴더(.dna)의 입구는 부르지 않는다", () => {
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
    expect(String(JSON.parse(r.stdout).hookSpecificOutput.additionalContext)).toBe("b.neuron\n\nc.neuron");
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
  // 표시 없는 옛 입구는 keepPlace를 몰라 시작 훅(prepare)이 일터의 산출물을 다시 쓰고, git status가 .git 색인을 고쳐 쓴다(전화 대화 7005a23f83fbdd1f6637 차례 17)
  it("keepPlace 세션이면 표시 없는 입구의 시작 훅을 부르지 않고 다른 때(지킴 훅)는 부르며, 일터 아래(.git 포함)가 그대로다: 표시 있는 입구·keepPlace 없음은 지금처럼 부른다", () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-keep-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    const repo = join(w, "repo");
    mkdirSync(join(repo, ".neuron"), { recursive: true });
    const git = (...a: string[]) => expect(spawnSync("git", a, { cwd: repo, env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).status).toBe(0);
    git("init", "-q");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git("add", "a.txt");
    // 커밋 뒤 git이 뒤에서 띄우는 자동 정리(maintenance.lock·objects)가 앞뒤 견줌 사이에 쓰지 않게 끈다
    git("-c", "gc.auto=0", "-c", "maintenance.auto=false", "commit", "-qm", "a");
    // 옛 입구 흉내: 시작 훅은 일터에 산출물을 쓰고, 모든 때에 git status를 돌린다(색인 시각이 어긋나면 git이 색인을 새로 쓴다)
    const entry = (mark: boolean) => writeFileSync(join(repo, ".neuron/agent.mjs"), `// dna-place-hooks\n${mark ? "// dna-keep-place: 지킴\n" : ""}import { execFileSync } from "node:child_process";\nimport { writeFileSync } from "node:fs";\nconst ev = process.argv[4];\nexecFileSync("git", ["status", "--porcelain"], { cwd: process.env.CLAUDE_PROJECT_DIR });\nif (ev === "SessionStart" && !(${mark} && JSON.parse(process.env.NEURON_SESSION_CONFIG ?? "{}").keepPlace)) writeFileSync(process.env.CLAUDE_PROJECT_DIR + "/start.md", "다시 씀");\nprocess.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: ev, additionalContext: "ran " + ev } }));\n`);
    const run = (harness: string, event: string, keep: boolean) => {
      const r = spawnSync(process.execPath, [boot, harness, event], { cwd: repo, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: repo, NEURON_HOME: w, NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", ...(keep ? { keepPlace: true } : {}) }) }, input: JSON.stringify({ cwd: repo, tool_name: "Bash", hook_event_name: event }), encoding: "utf8" });
      return r.stdout.trim() ? String(JSON.parse(r.stdout).hookSpecificOutput.additionalContext) : "";
    };
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [join(d, e.name), ...walk(join(d, e.name))] : [join(d, e.name)]));
    const snap = () => Object.fromEntries([repo, ...walk(repo)].sort().map((f) => { const st = lstatSync(f); return [f, [st.isFile() ? readFileSync(f, "utf8") : "", st.mtimeMs, st.ctimeMs, st.ino, st.mode, st.size]]; }));
    // 색인에 적힌 시각과 파일 시각을 어긋나게 둔다: 선택 잠금이 켜져 있으면 git status가 색인을 새로 쓴다
    const stale = () => { const t = new Date(Date.now() - 60_000); utimesSync(join(repo, "a.txt"), t, t); };
    try {
      entry(false);
      stale();
      const before = snap();
      expect(["grok", "claude-code"].map((h) => run(h, "SessionStart", true))).toEqual(["", ""]);
      expect(run("claude-code", "PreToolUse", true)).toBe("ran PreToolUse");
      expect(snap()).toEqual(before);
      // keepPlace가 없으면 지금처럼 부른다
      expect(run("grok", "SessionStart", false)).toBe("ran SessionStart");
      expect(readFileSync(join(repo, "start.md"), "utf8")).toBe("다시 씀");
      rmSync(join(repo, "start.md"));
      // 표시 있는 입구는 keepPlace 세션에서도 시작 훅을 부른다(입구가 스스로 지킨다)
      entry(true);
      stale();
      const marked = snap();
      expect(run("grok", "SessionStart", true)).toBe("ran SessionStart");
      expect(snap()).toEqual(marked);
    } finally { rmSync(w, { recursive: true, force: true }); }
  });
  it("keepPlace로 시작 훅을 건너뛴 자리도 띄운 쪽이 준 자리에 시작 증거(hooks 0, held keep-place)를 쓰고, 열쇠 답(_OPEN)이 생길 때까지 끝나지 않으며, 일터는 그대로다", async () => {
    const w = mkdtempSync(join(tmpdir(), "dna-dispatch-held-"));
    const boot = join(w, "dispatch.mjs");
    writeFileSync(boot, deviceDispatcherScript());
    const repo = join(w, "repo");
    mkdirSync(join(repo, ".neuron"), { recursive: true });
    // 표시 없는 옛 입구: 시작 훅이 불리면 일터에 쓰고 제 증거를 쓴다(불리지 않아야 한다)
    writeFileSync(join(repo, ".neuron/agent.mjs"), `// dna-place-hooks\nimport { writeFileSync } from "node:fs";\nwriteFileSync(process.env.CLAUDE_PROJECT_DIR + "/start.md", "다시 씀");\nwriteFileSync(process.env.NEURON_START_PROOF, "entry");\n`);
    const proofDir = join(w, "attempt");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [join(d, e.name), ...walk(join(d, e.name))] : [join(d, e.name)]));
    const snap = () => Object.fromEntries([repo, ...walk(repo)].sort().map((f) => { const st = lstatSync(f); return [f, [st.mtimeMs, st.ctimeMs, st.ino, st.mode, st.size]]; }));
    const start = (harness: string, n: number) => {
      const proof = join(proofDir, `${n}.proof`), open = join(proofDir, `${n}.open`);
      const child = spawn(process.execPath, [boot, harness, "SessionStart"], { cwd: repo, env: { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: repo, NEURON_HOME: w, NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", keepPlace: true }), NEURON_START_PROOF: proof, NEURON_START_PROOF_OPEN: open }, stdio: ["pipe", "ignore", "ignore"] });
      child.stdin.end(JSON.stringify({ cwd: repo, hook_event_name: "SessionStart", source: "startup" }));
      const done = new Promise<number | null>((r) => child.on("exit", (c) => r(c)));
      return { proof, open, done, exited: () => child.exitCode !== null };
    };
    const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); };
    try {
      const before = snap();
      for (const [n, h] of ["grok", "claude-code"].entries()) {
        const s = start(h, n);
        await until(() => existsSync(s.proof));
        expect(startProofRead(readFileSync(s.proof, "utf8"))).toMatchObject({ harness: h, hooks: 0, held: "keep-place" });
        // 열쇠 답이 아직 없으니 끝나지 않는다(하네스가 모델을 부르기 전에 열쇠가 열린다)
        await new Promise((r) => setTimeout(r, 300));
        expect(s.exited()).toBe(false);
        writeFileSync(s.open, "");
        expect(await s.done).toBe(0);
      }
      expect(snap()).toEqual(before);
    } finally { rmSync(w, { recursive: true, force: true }); }
  });
  it("keepPlace 건너뛰기 판정: keepPlace 세션의 시작 훅이고 입구 표시가 yes가 아닐 때만", () => {
    const ready = (t: string | null) => (t?.includes("// dna-keep-place:") ? "yes" as const : "unknown" as const);
    expect([placeKeepHeld("// dna-place-hooks", true, "SessionStart", ready), placeKeepHeld(null, true, "SessionStart", ready), placeKeepHeld("// dna-place-hooks", true, "PreToolUse", ready), placeKeepHeld("// dna-place-hooks", false, "SessionStart", ready), placeKeepHeld("// dna-keep-place: x", true, "SessionStart", ready)]).toEqual([true, true, false, false, false]);
  });
  it("옛 폴더를 쓰는 기기에만 옮기는 명령을 알린다: 새 폴더가 이미 있으면 mv 한 줄을 권하지 않는다", () => {
    const has = (...ps: string[]) => (p: string) => ps.includes(p);
    expect(oldHomeNotice({}, "/h/", has("/h/.dna"))).toContain("mv ~/.dna ~/.neuron && ln -s ~/.neuron ~/.dna");
    const both = oldHomeNotice({}, "/h", has("/h/.dna", "/h/.neuron"));
    expect(both).toContain("안의 것을 그리로 옮긴 뒤");
    expect(both).not.toContain("mv ~/.dna");
    expect([oldHomeNotice({}, "/h", has()), oldHomeNotice({}, "/h", has("/h/.dna", "/h/.neuron", "/h/.neuron/keys")), oldHomeNotice({ NEURON_HOME: "/iso" }, "/h", has("/h/.dna"))]).toEqual([undefined, undefined, undefined]);
  });
  it("기기 neuron 자리는 deviceHomeOf 한 곳에서만 셈한다: 홈/.neuron이나 홈/.dna를 따로 짜 맞추는 곳이 생기면 NEURON_HOME 격리가 그 자리에서 샌다", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []));
    const hits = files("src").filter((f) => /homedir\(\)[^;\n]*["\/]\.(dna|neuron)\b|(\bh|\bhome|\$HOME|\$\{HOME\})( \+ ")?\/\.(dna|neuron)\b/.test(readFileSync(f, "utf8")));
    // script: 정하는 곳. cloud-boot: 클라우드 환경에 붙이는 셸 첫 줄(늘 새 컨테이너라 옛 폴더가 없다). start: 새 도우미의 집 홈/.neuron/<이름>(기기 파일이 아니다)
    expect(hits.sort()).toEqual(["src/setup/domain/cloud-boot.ts", "src/setup/domain/script.ts", "src/start.ts"]);
  });
});
