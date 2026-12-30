import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { HOIST_MARK } from "./hoist";
import { claudeDeviceLinesOf, claudeUncovered, dispatcherOwns, oldHoisted } from "./harness/claude-code";
import { deviceSettingsOf } from "./device-dispatch";
import { inRepo, outOfRepo, codexSpotsOf, codexTrustProblem, codexTrustEditOf, parentAgentsOf, parentBlockOf } from "./harness/codex";
import { HOIST_SKIP, hoistFree, hoistSkipOf, settingsHooks } from "./hook-settings";
import { CLAUDE_HOOKS } from "../agents/claude";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Claude 사용자 설정에 기기 디스패처를 단 모양(이벤트마다 기다리는 것·따로 도는 것) */
const claudeDevice = (events: string[]) => deviceSettingsOf(null, "/h/.dna/dispatch.mjs", "claude-code", events.flatMap((event) => [{ event, bg: false }, { event, bg: true }]), 300);
const repo = { hooks: { SessionStart: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.dna/agent.mjs start', async: true }] }], PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "x tool" }, { type: "prompt" }] }] } };

describe("저장소 뿌리로 들어가는 감싸기", () => {
  it("Codex 어댑터가 감싼 앞머리를 hoist가 떼어 두 번 들어가지 않고, 감싸지 않은 글은 그대로 둔다", () => {
    expect(outOfRepo(inRepo('"$CLAUDE_PROJECT_DIR"/.dna/hook.mjs Stop'))).toBe('"$CLAUDE_PROJECT_DIR"/.dna/hook.mjs Stop');
    expect(outOfRepo("echo hi")).toBe("echo hi");
  });
});

describe("훅을 사용자 설정으로 올리기", () => {
  it("사용자 설정엔 판·자리와 상관없이 같은 기기 디스패처 부르기만 두고, 옛 dna 훅(자리 경로·case $PWD로 옮긴 것)은 모두 지운다(2026-11-08 Mac: ~/agents/dna에 기댄 디스패처·자리마다 단 Codex 훅)", () => {
    const D = "/h/.dna/dispatch.mjs";
    const old = { model: "m", hooks: { Stop: [{ hooks: [{ type: "command", command: "mine" }, { type: "command", command: `(cd '/w/b' && x stop) ${HOIST_MARK}/w/b` }, { type: "command", command: `node '/w/a/.dna/agent.mjs' dispatch Stop # dna-hoist-dispatch ${HOIST_MARK}/w/a` }] }], SessionStart: [{ hooks: [{ type: "command", command: `case "$PWD/" in '/w/a/'*) x;; esac ${HOIST_MARK}/w/a` }] }] } };
    const lines = [{ event: "Stop", bg: false }, { event: "Stop", bg: true }, { event: "SessionStart", bg: false }];
    const s = deviceSettingsOf(old, D, "claude-code", lines, 300);
    expect(s.model).toBe("m");
    expect(s.hooks!.Stop).toEqual([
      { hooks: [{ type: "command", command: "mine" }] },
      { hooks: [{ type: "command", command: `node '${D}' claude-code Stop # dna-hoist-dispatch`, timeout: 300 }] },
      { hooks: [{ type: "command", command: `node '${D}' claude-code Stop async # dna-hoist-dispatch`, async: true, timeout: 300 }] },
    ]);
    expect(s.hooks!.SessionStart).toHaveLength(1);
    // 다시 달아도 같은 글(어느 자리의 hoist든)
    expect(deviceSettingsOf(s, D, "claude-code", lines, 300)).toEqual(s);
    // 저장소 훅은 이 표시를 보고 비킨다
    expect(HOIST_SKIP).toContain("# dna-hoist-dispatch");
  });

  it("Claude 기기 줄은 자리 훅 표와 이미 단 dna 줄의 matcher 합만 달고, 고를 훅이 없는 줄은 달지 않는다(도구 한 번에 디스패처 4개, 설계 8c8464b4 걸음 6a)", () => {
    const c = (command: string, async?: boolean) => ({ type: "command", command, ...(async ? { async } : {}) });
    const table = { hooks: {
      SessionStart: [{ hooks: [c("s")] }],
      PreToolUse: [{ matcher: "Bash|mcp__.*__(merge_pull_request)", hooks: [c("p")] }, { matcher: "Edit|Write", hooks: [c("e")] }],
      PostToolUse: [{ matcher: ".*", hooks: [c("a")] }, { matcher: "Bash", hooks: [c("b", true)] }],
      UserPromptSubmit: [{ hooks: [{ type: "prompt" }] }],
    } };
    const events = ["SessionStart", "PreToolUse", "PostToolUse", "Stop", "UserPromptSubmit"], always = ["SessionStart", "Stop"];
    expect(claudeDeviceLinesOf(events, always, table, null, null)).toEqual([
      { event: "SessionStart", bg: false, matcher: "*" },
      { event: "SessionStart", bg: true, matcher: "*" },
      { event: "PreToolUse", bg: false, matcher: "Bash|mcp__.*__(merge_pull_request)|Edit|Write" },
      { event: "PostToolUse", bg: false, matcher: "*" },
      { event: "PostToolUse", bg: true, matcher: "Bash" },
      { event: "Stop", bg: false, matcher: "*" },
      { event: "Stop", bg: true, matcher: "*" },
    ]);
    // 같은 사용자 설정을 쓰는 다른 자리가 단 줄은 합으로 남고, matcher 없는 옛 줄(판 27까지)은 합에 들지 않는다
    const D = "node '/h/.dna/dispatch.mjs' claude-code";
    const user = { hooks: {
      PreToolUse: [{ matcher: "Read|Edit", hooks: [{ ...c(`${D} PreToolUse # dna-hoist-dispatch`) }] }, { hooks: [c(`${D} PreToolUse async # dna-hoist-dispatch`, true)] }],
      PostToolUse: [{ matcher: "Grep", hooks: [c("mine")] }],
    } };
    const mine = claudeDeviceLinesOf(["PreToolUse", "PostToolUse"], always, { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [c("p")] }] } }, user, null);
    expect(mine).toEqual([{ event: "PreToolUse", bg: false, matcher: "Read|Edit|Bash" }]);
    // 사용자 설정에 달면 그 줄에 matcher가 붙고, 다시 계산해도 같은 줄이다
    const s = deviceSettingsOf(user, "/h/.dna/dispatch.mjs", "claude-code", mine, 300);
    expect(s.hooks!.PreToolUse).toEqual([{ matcher: "Read|Edit|Bash", hooks: [{ type: "command", command: `${D} PreToolUse # dna-hoist-dispatch`, timeout: 300 }] }]);
    expect(s.hooks!.PostToolUse).toEqual([{ matcher: "Grep", hooks: [c("mine")] }]);
    expect(claudeDeviceLinesOf(["PreToolUse", "PostToolUse"], always, { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [c("p")] }] } }, s, null)).toEqual(mine);
  });

  it("괄호가 든 matcher도 맨 바깥 갈래로 나눠 합쳐, 다시 달아도 줄이 늘지 않고 덮임으로 읽힌다(2026-12-23 Mac 자리에서 hoist마다 한 벌씩 늘었음)", () => {
    const c = (command: string, async?: boolean) => ({ type: "command", command, ...(async ? { async } : {}) });
    const D = "node '/h/.dna/dispatch.mjs' claude-code PreToolUse # dna-hoist-dispatch";
    const table = { hooks: { PreToolUse: [{ matcher: "Bash|mcp__.*__(merge|push)", hooks: [c("p")] }, { matcher: "Edit|[a-z]+\\|x", hooks: [c("e")] }] } };
    // 앞 판이 늘려 놓은 줄(같은 갈래가 두 벌)
    const grown = { hooks: { PreToolUse: [{ matcher: "Bash|mcp__.*__(merge|push)|Edit|[a-z]+\\|x|Bash|mcp__.*__(merge|push)|Edit|[a-z]+\\|x", hooks: [c(D)] }] } };
    const want = [{ event: "PreToolUse", bg: false, matcher: "Bash|mcp__.*__(merge|push)|Edit|[a-z]+\\|x" }];
    expect(claudeDeviceLinesOf(["PreToolUse"], [], table, grown, null)).toEqual(want);
    expect(claudeUncovered(want, grown)).toBeNull();
    expect(claudeUncovered(want, { hooks: { PreToolUse: [{ matcher: "Read|[a-z]+\\|x|Edit|mcp__.*__(merge|push)|Bash", hooks: [c(D)] }] } })).toBeNull();
    expect(claudeUncovered(want, { hooks: { PreToolUse: [{ matcher: "Bash|Edit", hooks: [c(D)] }] } })).toBe("/h/.dna/dispatch.mjs");
  });

  it("이미 단 모두 매치 줄은 그것을 바라는 자리가 남아 있을 때만 이어진다(다른 자리 표를 모르면 그대로 둔다)", () => {
    const t = (matcher: string) => ({ hooks: { PostToolUse: [{ matcher, hooks: [{ type: "command", command: "x" }] }] } });
    const had = (matcher: string) => ({ hooks: { PostToolUse: [{ matcher, hooks: [{ type: "command", command: "node '/h/d.mjs' claude-code PostToolUse # dna-hoist-dispatch" }] }] } });
    const line = (user: unknown, others: unknown[] | null) => claudeDeviceLinesOf(["PostToolUse"], [], t("Bash"), user, others).map((l) => l.matcher);
    expect(line(had("*"), []), "바라는 자리가 없다").toEqual(["Bash"]);
    expect(line(had("*"), [t("Edit|Write"), null]), "다른 자리의 좁은 갈래").toEqual(["Bash|Edit|Write"]);
    expect(line(had("*"), [t(".*")]), "아직 모두 매치를 바라는 자리").toEqual(["*"]);
    expect(line(had("*"), null), "다른 자리를 모른다").toEqual(["*"]);
    expect(line(had("Read"), []), "좁은 갈래는 이어진다").toEqual(["Read|Bash"]);
  });

  it("hoist하지 않은 자리의 훅 표가 기기 줄에 덮이지 않으면 다시 달 디스패처 경로를 준다(덮이면·옛 모두 매치 줄이면 null)", () => {
    const D = "/h/it's/dispatch.mjs", cmd = (e: string, bg: boolean) => `node '/h/it'\\''s/dispatch.mjs' claude-code ${e}${bg ? " async" : ""} # dna-hoist-dispatch`;
    const want = [{ event: "PostToolUse", bg: true, matcher: "Bash|Write" }];
    const line = (matcher?: string) => ({ hooks: { PostToolUse: [{ ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: "command", command: cmd("PostToolUse", true), async: true }] }] } });
    expect(claudeUncovered(want, line("Bash"))).toBe(D);
    expect(claudeUncovered(want, line("Bash|Write"))).toBeNull();
    expect(claudeUncovered(want, line("*"))).toBeNull();
    expect(claudeUncovered(want, line())).toBeNull();
    // 기다림 줄은 async 줄을 덮지 않는다
    expect(claudeUncovered(want, { hooks: { PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: cmd("PostToolUse", false) }] }] } })).toBe(D);
    // neuron 줄이 하나도 없으면 다시 달 길을 모른다(install-hooks 몫)
    expect(claudeUncovered(want, { hooks: {} })).toBeNull();
  });

  it("Codex 훅 자리: 루트면 허락 없이 도는 시스템 층이 먼저, 아니면 사용자 층만(CODEX_HOME이 있으면 그 자리)", () => {
    expect(codexSpotsOf({ isRoot: true, codexHome: "/home/agent/.codex", home: "/root" })).toEqual([
      { dir: "/etc/codex", layer: "system", trustFree: true },
      { dir: "/home/agent/.codex", layer: "user", trustFree: false },
    ]);
    expect(codexSpotsOf({ isRoot: false, home: "/Users/c/" })).toEqual([{ dir: "/Users/c/.codex", layer: "user", trustFree: false }]);
    expect(codexSpotsOf({ isRoot: true, home: "/root", systemDir: "/tmp/sys" })[0]).toEqual({ dir: "/tmp/sys", layer: "system", trustFree: true });
  });
  it("Codex 믿기 허락은 우리가 옮겨 적은 파일의 아직 믿지 않은 훅만, Codex가 준 해시로 기록한다", () => {
    const f = "/home/agent/.codex/hooks.json";
    const h = (key: string, o: Partial<{ sourcePath: string; isManaged: boolean; trustStatus: string }> = {}) => ({ key, sourcePath: f, isManaged: false, command: "cmd-" + key, enabled: true, currentHash: "sha256:" + key, trustStatus: "untrusted", ...o });
    const hooks = [h("a"), h("b", { trustStatus: "modified" }), h("c", { trustStatus: "trusted" }), h("d", { sourcePath: "/w/a/.codex/hooks.json" }), h("e", { isManaged: true, trustStatus: "managed" })];
    expect(codexTrustEditOf(hooks, f, ["cmd-a", "cmd-b"])).toEqual({ keyPath: "hooks.state", value: { a: { trusted_hash: "sha256:a" }, b: { trusted_hash: "sha256:b" } }, mergeStrategy: "upsert" });
    expect(codexTrustEditOf([h("c", { trustStatus: "trusted" })], f, ["cmd-c"])).toBeNull();
  });

  it("저장소 훅은 사용자 설정에 디스패처나 이 자리의 옛 옮긴 훅이 있으면 건너뛴다(둘 중 하나만 돈다), 디스패처는 그 앞부분 없이 돌린다", () => {
    const home = mkdtempSync(join(tmpdir(), "dna-hoist-")), root = join(home, "repo");
    mkdirSync(join(root, ".dna"), { recursive: true });
    writeFileSync(join(root, ".dna/say.sh"), "echo ran", { mode: 0o755 });
    const repoSettings = { hooks: settingsHooks({}, [{ by: "t", event: "session-start", run: ".dna/say.sh" }], CLAUDE_HOOKS) };
    const repoCmd = repoSettings.hooks.SessionStart![0]!.hooks[0]!.command;
    expect(repoCmd.startsWith(HOIST_SKIP)).toBe(true);
    expect(hoistFree(repoCmd)).toBe('NEURON_HOOK_BUDGET=60 "$CLAUDE_PROJECT_DIR"/.dna/say.sh');
    // v0.106~0.107 저장소 훅의 옛 글도 뗀다(새 디스패처가 옛 판 저장소의 표를 읽는다)
    expect(hoistFree('grep -qsF "# dna-hoist:$CLAUDE_PROJECT_DIR\\"" "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json" || x')).toBe("x");
    const sh = (cmd: string, cwd: string) => spawnSync("sh", ["-c", cmd], { cwd, env: { PATH: process.env.PATH ?? "", HOME: home, CLAUDE_PROJECT_DIR: cwd }, encoding: "utf8" }).stdout.trim();
    mkdirSync(join(home, ".claude"));
    expect(sh(repoCmd, root)).toBe("ran");
    writeFileSync(join(home, ".claude/settings.json"), JSON.stringify(claudeDevice(["SessionStart"]), null, 2));
    expect(sh(repoCmd, root)).toBe("");
    // 옛 판이 옮긴 이 자리 표시로도 건너뛴다. 이름이 이어지는 다른 자리(repo2)의 표시로는 건너뛰지 않는다
    writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: `x ${HOIST_MARK}${root}2` }] }] } }));
    expect(sh(repoCmd, root)).toBe("ran");
    writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: `x ${HOIST_MARK}${root}` }] }] } }));
    expect(sh(repoCmd, root)).toBe("");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("oldHoisted", () => {
  it("옛 판이 글 그대로 옮긴 저장소만 참이고, 디스패처 줄 끝 표시와 이름이 이어지는 다른 자리는 치지 않는다(2026-11-06: 옛 판 저장소가 디스패처 뒤에 제 훅을 또 옮겨 시작 글이 두 번)", () => {
    const disp = JSON.stringify(claudeDevice(["Stop"]));
    expect(oldHoisted(disp, "/home/user/acme-dna")).toBe(false);
    const both = disp + JSON.stringify({ c: `(cd '/home/user/acme' && x) ${HOIST_MARK}/home/user/acme` });
    expect(oldHoisted(both, "/home/user/acme")).toBe(true);
    expect(oldHoisted(both, "/home/user/acme-dna")).toBe(false);
    expect(oldHoisted(disp, "/home/user/acme")).toBe(false);
  });
});

describe("dispatcherOwns: 저장소 훅 하나는 한 길로만 돈다", () => {
  // Claude 세션 하나를 본떠 저장소 B의 SessionStart 훅이 몇 번 도는지 센다. 판이 셋(건너뛰기 없음 ~0.105, 옛 건너뛰기 0.106~0.107, 지금)이고,
  // 사용자 설정은 hoist 차례에 따라 여러 모양이며, 세션은 저장소 위 폴더나 B 안에서 뜬다. 옛 길(글 그대로 옮긴 훅·others·저장소 설정)은 옛 판 코드 그대로 본뜬다
  const home = mkdtempSync(join(tmpdir(), "neuron-owner-")), A = join(home, "w/a"), B = join(home, "w/b"), C = join(home, "w/c"), W = join(home, "w");
  for (const r of [A, B, C]) { mkdirSync(join(r, ".dna"), { recursive: true }); writeFileSync(join(r, ".dna/say.sh"), "echo ran", { mode: 0o755 }); }
  mkdirSync(join(home, ".claude"));
  const run = '"$CLAUDE_PROJECT_DIR"/.dna/say.sh';
  const gens = { none: run, mark: 'grep -qsF "# dna-hoist:$CLAUDE_PROJECT_DIR\\"" "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json" || ' + run, now: settingsHooks({}, [{ by: "t", event: "session-start", run: ".dna/say.sh" }], CLAUDE_HOOKS).SessionStart![0]!.hooks[0]!.command };
  const verbatim = (r: string) => ({ hooks: [{ type: "command", command: `(cd '${r}' && .dna/say.sh) ${HOIST_MARK}${r}` }] });
  const others = (r: string) => ({ hooks: [{ type: "command", command: `node '${r}/.dna/agent.mjs' others SessionStart # dna-hoist-others:${r}` }] });
  const disp = (root: string) => claudeDevice(["SessionStart"]).hooks!.SessionStart!;
  const users: Record<string, { hooks: { SessionStart: unknown[] } }> = {
    "디스패처만(지금 판이 마지막에 hoist)": { hooks: { SessionStart: disp(A) } },
    "디스패처 뒤에 옛 판 B가 글 그대로 옮김": { hooks: { SessionStart: [...disp(A), verbatim(B)] } },
    "B가 디스패처를 달았음(B가 지금 판)": { hooks: { SessionStart: disp(B) } },
    "디스패처 뒤에 v0.107 C가 글 그대로+others": { hooks: { SessionStart: [...disp(A), verbatim(C), others(C)] } },
    "v0.107 C의 others가 B를 덮고 B도 옮김": { hooks: { SessionStart: [...disp(A), verbatim(C), others(C), verbatim(B)] } },
  };
  const sh = (cmd: string, cwd: string) => spawnSync("sh", ["-c", cmd], { cwd, env: { PATH: process.env.PATH ?? "", HOME: home, CLAUDE_PROJECT_DIR: cwd }, encoding: "utf8" }).stdout.trim() === "ran";
  const marked = (u: string, r: string) => u.includes(HOIST_MARK + r + '"');
  for (const [name, user] of Object.entries(users)) for (const [gen, cmd] of Object.entries(gens)) for (const at of [W, B]) {
    it(`${name} · B 판 ${gen} · 세션 ${at === W ? "위 폴더" : "B 안"}`, () => {
      const text = JSON.stringify(user, null, 2);
      writeFileSync(join(home, ".claude/settings.json"), text);
      let elsewhere = 0;
      // 사용자 설정에 글 그대로 옮긴 B 훅
      elsewhere += user.hooks.SessionStart.filter((g) => JSON.stringify(g).includes(HOIST_MARK + B + '"') && !JSON.stringify(g).includes("dna-hoist-dispatch")).length;
      // v0.107 others(옛 unhoistedOf): 세션 폴더 바로 아래에서, 표시된 root가 표시되지 않은 옆 저장소를
      if (at === W) for (const m of text.matchAll(/# dna-hoist-others:([^"]+)"/g)) if (marked(text, m[1]!) && !marked(text, B)) elsewhere++;
      // 세션이 B 안이면 Claude가 B 설정의 훅을 돌린다(앞머리는 진짜 셸로)
      if (at === B && sh(cmd, B)) elsewhere++;
      const viaDispatcher = dispatcherOwns(text, B, at, hoistSkipOf(cmd)?.kind) ? 1 : 0;
      // 디스패처는 다른 길이 돌리면 비키고, 아무도 돌리지 않으면 돌린다
      expect(viaDispatcher).toBe(elsewhere ? 0 : 1);
      // 디스패처가 낀 중복은 없다. 옛 판끼리의 중복(~0.105 저장소 설정 + 글 그대로 옮긴 훅, 세션이 저장소 안)만 옛 코드에 남는다
      if (!(gen === "none" && at === B && name.includes("B가 글 그대로") || gen === "none" && at === B && name.includes("B도 옮김"))) expect(elsewhere + viaDispatcher).toBe(1);
    });
  }
});

describe("위 폴더 지시 글(Codex 클라우드)", () => {
  const body = parentBlockOf("acme", "node .dna/agent.mjs boot");
  it("첫 일로 돌릴 boot(저장소 이름을 앞에)만 두고, 판 따라 바뀌는 글은 싣지 않는다: 캐시해도 낡지 않는다", () => {
    expect(body).toContain("`node acme/.dna/agent.mjs boot`");
    expect(body).toContain("첫 일로");
    expect(body.split("\n").filter(Boolean)).toHaveLength(2);
  });
  it("없던 파일엔 구간 하나, 다시 쓰면 같은 저장소 구간만 바꾸고 남의 글·다른 저장소 구간은 둔다", () => {
    const one = parentAgentsOf(null, "acme", "옛 글");
    expect(one).toBe("<!-- dna:boot acme -->\n옛 글\n<!-- /dna:boot acme -->\n");
    const both = parentAgentsOf("사람이 쓴 글\n" + one, "shoebox", "b");
    const again = parentAgentsOf(both, "acme", "새 글");
    expect(again).toContain("사람이 쓴 글");
    expect(again).toContain("<!-- dna:boot shoebox -->\nb\n<!-- /dna:boot shoebox -->");
    expect(again).toContain("<!-- dna:boot acme -->\n새 글\n<!-- /dna:boot acme -->");
    expect(again).not.toContain("옛 글");
    expect(parentAgentsOf(again, "acme", "새 글")).toBe(again);
    expect(parentAgentsOf("<!-- neuron:boot acme -->\n옛 글\n<!-- /neuron:boot acme -->\n", "acme", "옛 글")).toBe(one);
  });
});

/** @intent principle:code.checked-at-boundary@1 */
  it("같은 파일의 비관리 훅은 신뢰하지 않고 빠진/비활성/미신뢰 등록을 성공으로 세지 않는다", () => {
    const own = { key: "ours", sourcePath: "/home/hooks.json", command: "exact approved command", enabled: true, isManaged: false, currentHash: "sha256:own", trustStatus: "untrusted" };
    const other = { ...own, key: "foreign", command: "unapproved command", currentHash: "sha256:foreign" };
    const commands = [own.command];
    expect(codexTrustEditOf([own, other], own.sourcePath, commands)?.value).toEqual({ ours: { trusted_hash: "sha256:own" } });
    expect(codexTrustProblem([own, other], own.sourcePath, commands, false)).toBeNull();
    for (const hooks of [[], [own], [{ ...own, enabled: false }], [{ ...own, trustStatus: "unknown" }], [own, own]]) expect(codexTrustProblem(hooks, own.sourcePath, commands, true)).not.toBeNull();
    expect(codexTrustProblem([{ ...own, trustStatus: "trusted" }, other], own.sourcePath, commands, true)).toBeNull();
  });