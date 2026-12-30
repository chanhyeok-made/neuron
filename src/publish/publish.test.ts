/**
 * 공개 저장소에 넣기: 이 기계의 빈 git 저장소를 대상으로 첫 넣기·이어 넣기·같은 트리·손으로 바뀐 대상을 본다(진짜 git, 어댑터째).
 * 옛 꼴(이름 없는 원본 하나)과, 원본 둘(`dna`가 dna/를, 뿌리가 나머지를)이 한 대상에 번갈아 넣는 꼴(조정 대화 6cd37f173d0708d046e1 차례 16)
 * @intent principle:data.fail-loudly@1
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { gitPublisher, gitSource, redact } from "./adapters/git";
import { trailerLinesOf, trailersOf } from "./domain";
import { type PublishAsk, publishTree } from "./use-cases";

// 진짜 git을 여러 번 돌려 길다(describe마다 제한 시간을 늘린다)
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } }).trim();

function setup() {
  const root = mkdtempSync(join(tmpdir(), "publish-test-"));
  dirs.push(root);
  // 원본 저장소: A ← B, A ← C(갈라진 가지)
  const repo = join(root, "source");
  mkdirSync(repo);
  git(["init", "-q"], repo);
  const commit = (m: string) => { git(["-c", "user.name=s", "-c", "user.email=s@x", "commit", "-q", "--allow-empty", "-m", m], repo); return git(["rev-parse", "HEAD"], repo); };
  const A = commit("a");
  const B = commit("b");
  git(["checkout", "-q", "-b", "side", A], repo);
  const C = commit("c");
  const target = join(root, "target.git");
  git(["init", "-q", "--bare", "-b", "main", target]);
  const tree = join(root, "tree");
  mkdirSync(join(tree, "src"), { recursive: true });
  writeFileSync(join(tree, "src", "a.ts"), "export const a = 1;\n");
  writeFileSync(join(tree, ".gitignore"), "src/\n");
  const ask = (over: Partial<PublishAsk> = {}): PublishAsk => ({ dir: tree, target, branch: "main", source: A, title: "v1", as: "publisher <publisher@example.invalid>", ...over });
  const run = (over: Partial<PublishAsk> = {}, before?: () => void) => {
    const g = gitPublisher();
    // before: 대상 머리를 읽은 뒤 밀기 전에 끼어드는 일(그새 앞서 나간 머리)
    let once = before;
    const wrapped = once ? { ...g, headOf: (t: string, b: string) => { const h = g.headOf(t, b); once?.(); once = undefined; return h; } } : g;
    try { return publishTree(wrapped, gitSource(repo), ask(over)); } finally { g.close(); }
  };
  const handPush = (name: string) => {
    const hand = join(root, `hand-${name}`);
    git(["clone", "-q", target, hand]);
    writeFileSync(join(hand, `${name}.md`), "x\n");
    git(["add", "."], hand);
    git(["-c", "user.name=h", "-c", "user.email=h@x", "commit", "-qm", "손"], hand);
    git(["push", "-q", "origin", "main"], hand);
    return hand;
  };
  return { root, target, tree, run, handPush, A, B, C };
}

describe("공개 저장소에 넣기", { timeout: 60_000 }, () => {
  it("첫 넣기는 부모 없는 커밋 하나이고, 무시 글롭에 든 파일도 싣고, 폴더 안의 .git은 싣지 않고, 실행 비트를 지키고, 글은 제목과 꼬리뿐이고 글쓴이는 받은 이름이다", () => {
    const { target, tree: dir, run, A } = setup();
    writeFileSync(join(dir, "src", "run.sh"), "#!/bin/sh\n");
    chmodSync(join(dir, "src", "run.sh"), 0o755);
    git(["init", "-q"], dir);
    git(["add", "-A"], dir);
    const r = run();
    expect(r).toMatchObject({ ok: true, kind: "first" });
    expect(git(["--git-dir", target, "rev-list", "--count", "main"])).toBe("1");
    expect(git(["--git-dir", target, "ls-tree", "-r", "--name-only", "main"]).split("\n")).toEqual([".gitignore", "src/a.ts", "src/run.sh"]);
    expect(git(["--git-dir", target, "ls-tree", "main", "src/run.sh"])).toMatch(/^100755 /);
    const tree = git(["--git-dir", target, "rev-parse", "main^{tree}"]);
    expect(git(["--git-dir", target, "log", "-1", "--format=%B", "main"])).toBe(`v1\n\nSource-Commit: ${A}\nPublic-Tree: ${tree}`);
    expect(git(["--git-dir", target, "log", "-1", "--format=%an <%ae>|%cn <%ce>", "main"])).toBe("publisher <publisher@example.invalid>|publisher <publisher@example.invalid>");
  });

  it("이어 넣기는 대상 머리 위에 쌓고, 트리가 같으면 커밋하지 않는다", () => {
    const { target, tree, run, B } = setup();
    const first = run();
    writeFileSync(join(tree, "src", "a.ts"), "export const a = 2;\n");
    const next = run({ source: B, title: "v2" });
    expect(next).toMatchObject({ ok: true, kind: "next" });
    expect(git(["--git-dir", target, "rev-parse", "main^"])).toBe(first.ok ? first.commit : "");
    expect(trailersOf(git(["--git-dir", target, "log", "-1", "--format=%B", "main"]))["Source-Commit"]).toBe(B);
    expect(run({ source: B, title: "v2" })).toMatchObject({ ok: true, kind: "same" });
    expect(git(["--git-dir", target, "rev-list", "--count", "main"])).toBe("2");
  });

  it("대상이 손으로 바뀌었으면(넣은 커밋이 아닌 머리, 꼬리와 다른 트리) 덮지 않고 멈춘다", () => {
    const { target, tree, run, handPush, A, B } = setup();
    run();
    const hand = handPush("HAND");
    const before = git(["--git-dir", target, "rev-parse", "main"]);
    writeFileSync(join(tree, "src", "a.ts"), "export const a = 3;\n");
    const r = run({ source: B });
    expect(r).toMatchObject({ ok: false, kind: "refused" });
    expect(!r.ok && r.error).toContain("손으로 바뀌었어요");
    // 꼬리를 그대로 두고 고쳐 다시 쓴 머리(amend)도 꼬리의 트리와 달라 멈춘다
    git(["-c", "user.name=h", "-c", "user.email=h@x", "commit", "-q", "--amend", "-m", `v1\n\nSource-Commit: ${A}\nPublic-Tree: ${"c".repeat(40)}`], hand);
    git(["push", "-q", "-f", "origin", "main"], hand);
    expect(run({ source: B })).toMatchObject({ ok: false, kind: "refused" });
    expect(git(["--git-dir", target, "rev-parse", "main"])).not.toBe(before);
    expect(git(["--git-dir", target, "log", "-1", "--format=%an", "main"])).toBe("h");
  });

  it("대상 머리가 넣은 원본이 이번 원본의 조상이 아니면(옛 판 되밀기·갈라진 원본) 거절하고, 원본 저장소에 없으면 모른다고 멈춘다", () => {
    const { target, tree, run, A, B, C } = setup();
    run({ source: B });
    writeFileSync(join(tree, "src", "a.ts"), "export const a = 5;\n");
    expect(run({ source: A })).toMatchObject({ ok: false, kind: "refused" });
    expect(run({ source: C })).toMatchObject({ ok: false, kind: "refused" });
    expect(git(["--git-dir", target, "rev-list", "--count", "main"])).toBe("1");
    const other = setup();
    other.run({ source: "d".repeat(40) });
    writeFileSync(join(other.tree, "src", "a.ts"), "export const a = 6;\n");
    const r = other.run({ source: other.B });
    expect(r).toMatchObject({ ok: false, kind: "failed" });
    expect(!r.ok && r.error).toContain("찾지 못해");
  });

  it("대상 머리를 읽은 뒤 그새 손 커밋이 앞서 나가 밀기가 거절되면 새 머리로 다시 짜도 넣은 커밋이 아니라 거절로 끝난다", () => {
    const { target, tree, run, handPush, B } = setup();
    run();
    writeFileSync(join(tree, "src", "a.ts"), "export const a = 4;\n");
    const r = run({ source: B }, () => handPush("RACE"));
    expect(r).toMatchObject({ ok: false, kind: "refused" });
    expect(git(["--git-dir", target, "log", "-1", "--format=%an", "main"])).toBe("h");
  });

  it("주소의 자격(user:token@)을 글에서 가린다", () => {
    expect(redact("fatal: https://x-access-token:ghs_abc@github.com/o/r.git 와 ssh://git@host/r")).toBe("fatal: https://***@github.com/o/r.git 와 ssh://***@host/r");
  });

  it("넣는 이를 주지 않거나 원본 커밋이 sha가 아니면 대상을 보기 전에 멈춘다", () => {
    const { target, run } = setup();
    expect(run({ as: undefined })).toMatchObject({ ok: false, kind: "failed" });
    expect(run({ source: "HEAD" })).toMatchObject({ ok: false, kind: "failed" });
    expect(git(["--git-dir", target, "for-each-ref"])).toBe("");
  });
});

/** 원본 둘: `dna`는 dna/를, 뿌리(가짜 둘째 원본 `base`)는 나머지(`.`)를 맡아 한 대상에 번갈아 넣는다 */
function twoSources() {
  const base = setup();
  const { root, target } = base;
  const folder = (name: string, files: Record<string, string>) => {
    const dir = join(root, name);
    rmSync(dir, { recursive: true, force: true });
    for (const [f, t] of Object.entries(files)) { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), t); }
    return dir;
  };
  const put = (name: "dna" | "base", files: Record<string, string>, over: Partial<PublishAsk> = {}, before?: () => void) =>
    base.run({ dir: folder(`out-${name}`, files), sourceName: name, own: name === "dna" ? ["dna"] : ["."], title: `${name} 판`, ...over }, before);
  const files = () => git(["--git-dir", target, "ls-tree", "-r", "--name-only", "main"]).split("\n");
  const show = (f: string) => git(["--git-dir", target, "show", `main:${f}`]);
  const count = () => Number(git(["--git-dir", target, "rev-list", "--count", "main"]));
  const tail = () => trailerLinesOf(git(["--git-dir", target, "log", "-1", "--format=%B", "main"]));
  return { ...base, put, files, show, count, tail };
}
const ROOT_V1 = { "README.md": "뿌리 1\n", LICENSE: "apache\n", "app/a.ts": "export const s = 1;\n" };
const NEURON_V1 = { "dna/package.json": "{}\n", "dna/src/x.ts": "export const x = 1;\n" };

describe("원본 둘이 한 대상의 폴더를 나눠 넣기", { timeout: 60_000 }, () => {
  it("빈 bare 저장소에 dna와 뿌리를 번갈아 넣으면 폴더가 서로를 지우지 않고 한 기록에 쌓이며, 꼬리에 원본마다 세 줄이 실린다", () => {
    const t = twoSources();
    expect(t.put("dna", NEURON_V1, { source: t.A })).toMatchObject({ ok: true, kind: "first" });
    expect(t.files()).toEqual(["dna/package.json", "dna/src/x.ts"]);
    expect(t.put("base", ROOT_V1, { source: t.A })).toMatchObject({ ok: true, kind: "next" });
    expect(t.files()).toEqual(["LICENSE", "README.md", "app/a.ts", "dna/package.json", "dna/src/x.ts"]);
    expect(t.put("dna", { ...NEURON_V1, "dna/src/x.ts": "export const x = 2;\n" }, { source: t.B })).toMatchObject({ ok: true, kind: "next" });
    expect(t.put("base", { ...ROOT_V1, "README.md": "뿌리 2\n" }, { source: t.B })).toMatchObject({ ok: true, kind: "next" });
    expect(t.files()).toEqual(["LICENSE", "README.md", "app/a.ts", "dna/package.json", "dna/src/x.ts"]);
    expect([t.show("dna/src/x.ts"), t.show("README.md")]).toEqual(["export const x = 2;", "뿌리 2"]);
    expect(t.count()).toBe(4);
    expect(git(["--git-dir", t.target, "rev-list", "--max-parents=0", "main"]).split("\n")).toHaveLength(1);
    const neuronTree = git(["--git-dir", t.target, "rev-parse", "main:dna"]);
    expect(t.tail().map(([k, v]) => `${k}: ${v.replace(/ [0-9a-f]{40}$/, (m) => (m.trim() === t.B ? " B" : " <트리>"))}`)).toEqual([
      "Source-Commit: base B", "Source-Tree: base <트리>", "Source-Paths: base .",
      "Source-Commit: dna B", "Source-Tree: dna <트리>", "Source-Paths: dna dna",
    ]);
    // neuron의 Source-Tree는 맨 위 neuron 항목 하나만 담은 트리다
    const neuronLine = t.tail().find(([k, v]) => k === "Source-Tree" && v.startsWith("dna "))![1].split(" ")[1]!;
    expect(execFileSync("git", ["--git-dir", t.target, "mktree"], { input: `040000 tree ${neuronTree}\tdna\n`, encoding: "utf8" }).trim()).toBe(neuronLine);
    // 내 길이 같으면 넣지 않는다(원본 커밋이 바뀌어도)
    expect(t.put("dna", { ...NEURON_V1, "dna/src/x.ts": "export const x = 2;\n" }, { source: t.B })).toMatchObject({ ok: true, kind: "same" });
    expect(t.count()).toBe(4);
  });

  it("손 바뀜은 내 길에서만 본다: 남의 폴더가 손으로 바뀌어도 넣고, 내 폴더가 바뀌면 거절한다. 원본이 뒤로 가도 거절한다", () => {
    const t = twoSources();
    t.put("dna", NEURON_V1, { source: t.A });
    t.put("base", ROOT_V1, { source: t.A });
    // 손이 dna/를 고치되 꼬리를 그대로 옮긴 커밋(꼬리만 보면 기계 커밋)
    const hand = join(t.root, "hand");
    git(["clone", "-q", t.target, hand]);
    writeFileSync(join(hand, "dna", "src", "x.ts"), "손\n");
    git(["add", "."], hand);
    git(["-c", "user.name=h", "-c", "user.email=h@x", "commit", "-q", "-m", git(["log", "-1", "--format=%B"], hand)], hand);
    git(["push", "-q", "origin", "main"], hand);
    expect(t.put("base", { ...ROOT_V1, "README.md": "뿌리 2\n" }, { source: t.B })).toMatchObject({ ok: true, kind: "next" });
    const r = t.put("dna", { ...NEURON_V1, "dna/src/x.ts": "export const x = 3;\n" }, { source: t.B });
    expect(r).toMatchObject({ ok: false, kind: "refused" });
    expect(!r.ok && r.error).toContain("dna의 길(dna)");
    expect(t.show("dna/src/x.ts")).toBe("손");
    // 뿌리가 옛 원본으로 되밀면 거절
    expect(t.put("base", { ...ROOT_V1, "README.md": "옛\n" }, { source: t.A })).toMatchObject({ ok: false, kind: "refused" });
    // 뿌리 나머지에 낯선 파일이 손으로 들면 뿌리가 거절한다
    writeFileSync(join(hand, "STRAY.md"), "x\n");
    git(["pull", "-q", "--ff-only"], hand);
    git(["add", "."], hand);
    git(["-c", "user.name=h", "-c", "user.email=h@x", "commit", "-q", "-m", git(["log", "-1", "--format=%B"], hand)], hand);
    git(["push", "-q", "origin", "main"], hand);
    expect(t.put("base", { ...ROOT_V1, "README.md": "뿌리 3\n" }, { source: t.C })).toMatchObject({ ok: false, kind: "refused" });
  });

  it("남의 길과 겹치면 실패한다: 같은 이름 길, 나머지 둘, 뿌리의 꺼낸 나무에 dna/, 맡지 않은 길, 남의 나머지에 이미 있는 길", () => {
    const t = twoSources();
    t.put("dna", NEURON_V1, { source: t.A });
    t.put("base", ROOT_V1, { source: t.A });
    const fails = [
      t.put("base", { ...ROOT_V1, "dna/y.ts": "x\n" }, { source: t.B }),
      t.put("base", { "dna/package.json": "{}\n" }, { source: t.B, own: ["dna"] }),
      t.put("dna", { ...NEURON_V1, "x.md": "x\n" }, { source: t.B, own: ["dna", "."] }),
      t.put("dna", { ...NEURON_V1, "app/b.ts": "x\n" }, { source: t.B }),
      t.put("dna", { ...NEURON_V1, "README.md": "x\n" }, { source: t.B, own: ["dna", "README.md"] }),
      t.put("dna", { "dna/a": "x\n" }, { source: t.B, own: ["dna/src"] }),
    ];
    expect(fails.map((r) => (r.ok ? r.kind : r.kind))).toEqual(["failed", "failed", "failed", "failed", "failed", "failed"]);
    expect(fails.map((r) => (!r.ok ? r.error.split(":")[0] : ""))).toEqual([
      "꺼낸 폴더에 남이 맡는 길이 있어요", "맡는 길이 남의 길과 겹쳐요", "나머지(`.`)는 이미 base가 맡아요",
      "꺼낸 폴더에 맡지 않은 길이 있어요", "맡으려는 길이 이미 base의 나머지에 있어요", "맡는 길 \"dna/src\"는 맨 위 이름 하나나 `.`이어야 해요(영문·숫자·.·_·@·+·-만, 빈칸·쉼표·/ 없이. 예",
    ]);
    expect(t.count()).toBe(2);
  });

  it("그새 다른 원본의 기계 커밋이 앞서 나가면 새 머리 위에 다시 짜서 둘 다 남는다", () => {
    const t = twoSources();
    t.put("base", ROOT_V1, { source: t.A });
    const r = t.put("dna", NEURON_V1, { source: t.A }, () => { t.put("base", { ...ROOT_V1, "README.md": "그새\n" }, { source: t.B }); });
    expect(r).toMatchObject({ ok: true, kind: "next", rebuilt: 1 });
    expect([t.show("README.md"), t.files().includes("dna/src/x.ts")]).toEqual(["그새", true]);
    expect(t.count()).toBe(3);
  });

  it("이름 있는 원본은 옛 꼴 대상에, 이름 없는 부름은 이름 있는 대상에 넣지 않는다", () => {
    const old = setup();
    old.run();
    writeFileSync(join(old.tree, "src", "a.ts"), "export const a = 9;\n");
    expect(old.run({ source: old.B, sourceName: "dna", own: ["."] })).toMatchObject({ ok: false, kind: "failed" });
    const t = twoSources();
    t.put("dna", NEURON_V1, { source: t.A });
    expect(t.run({ source: t.B })).toMatchObject({ ok: false, kind: "failed" });
    expect(t.put("dna", NEURON_V1, { source: t.B, sourceName: "Bad Name" })).toMatchObject({ ok: false, kind: "failed" });
  });

  it("꼬리가 다시 읽지 못할 길(빈칸·쉼표)은 넣기 전에 실패하고, 넣을 수 있는 길은 다음 넣기에서 다시 읽힌다", () => {
    const t = twoSources();
    t.put("base", ROOT_V1, { source: t.A });
    for (const own of [["my dir"], ["a,b"], ["tab\tdir"]]) {
      const files = Object.fromEntries(own.map((p) => [`${p}/x.ts`, "x\n"]));
      expect(t.put("dna", files, { source: t.A, own })).toMatchObject({ ok: false, kind: "failed" });
    }
    expect(t.count()).toBe(1);
    const own = [".github", "@scope", "a+b", "v1.2_x-y"];
    const files = Object.fromEntries(own.map((p) => [`${p}/x.ts`, "x\n"]));
    expect(t.put("dna", files, { source: t.A, own })).toMatchObject({ ok: true, kind: "next" });
    expect(t.put("dna", { ...files, "a+b/x.ts": "y\n" }, { source: t.B, own })).toMatchObject({ ok: true, kind: "next" });
  });
});

describe("명령 publish", () => {
  it("선언 파일도 프로젝트도 없는 저장소에서 넣는다", { timeout: 60_000 }, () => {
    const { root, target, tree, A } = setup();
    const bin = fileURLToPath(new URL("../__fixtures__/example-bin.mjs", import.meta.url));
    const env = { PATH: process.env.PATH ?? "", HOME: root, NEURON_HOME: join(root, ".dna"), GIT_CONFIG_GLOBAL: "/dev/null" };
    const r = spawnSync(process.execPath, [bin, "publish", tree, "--to", target, "--source", A, "--title", "v1", "--as", "publisher <publisher@example.invalid>"], { cwd: join(root, "source"), encoding: "utf8", env });
    expect([r.status, git(["log", "--format=%s", "main"], target)], `${r.stdout}${r.stderr}`).toEqual([0, "v1"]);
  });
});
