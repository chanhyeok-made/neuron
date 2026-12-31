/** 사본(copy) 시험: 꾸러미 경로가 조직 값 없이 쓰는 저장소에 옮겨지는가 @intent principle:meta.one-source@3 principle:data.fail-loudly@1 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { copyModule } from "../modules/copy";
import { COPY_LIST, copyablePaths, copyClosure, copyDirs, copyFiles, copyListOf, copyProblems, importsOf, RETIRED_COPIES } from "./copy";
import type { NeuronConfig } from "./config";
import type { Facts } from "./facts";

const root = join(__dirname, "..", "..", "..");
const listed = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? listed(join(d, n)) : [join(d, n)]));
/** 꾸러미에 실리는 모양 그대로(시험 파일 없이) 그 경로의 폴더를 읽는다 */
const packaged = (name: string) => Object.fromEntries(copyDirs(name).flatMap((d) => listed(join(root, d))).map((f) => relative(root, f)).filter((f) => !f.endsWith(".test.ts")).map((f) => [f, readFileSync(join(root, f), "utf8")]));

describe("사본(copy)", () => {
  it("도구 하나(neuron-tools/tools/asc)는 조직 값 없이 옮겨진다: 상대 가져오기만 있고 contracts/org는 들지 않는다", () => {
    const c = copyClosure("neuron-tools/tools/asc", packaged("neuron-tools/tools/asc"));
    expect(c.problems).toEqual([]);
    expect(c.files).toEqual(["src/contracts/cli-name.ts", "src/contracts/cli.ts", "src/contracts/neuron-package.json", "src/contracts/neuron-package.ts", "src/contracts/own.ts", "src/contracts/place.ts", "src/contracts/tool.ts", "src/tools/asc/domain/check.ts", "src/tools/asc/domain/model.ts", "src/tools/asc/index.ts", "src/tools/asc/ports.ts", "src/tools/asc/use-cases.ts"]);
    expect(c.files.some((f) => /contracts\/org/.test(f))).toBe(false);
  });

  it("가져오기를 모두 찾는다: import type, export … from, 여러 줄, 동적 import", () => {
    const t = `import type { A } from "./a";\nimport {\n  b,\n  c,\n} from "../b";\nexport { d } from "./d";\nexport * from "./e";\nimport "./f";\nconst g = await import("./g");\nconst s = "not from here";`;
    expect(importsOf(t)).toEqual(["./a", "../b", "./d", "./e", "./f", "./g"]);
  });

  it("바깥 꾸러미를 가져오거나 파일이 없으면 크게 멈춘다", () => {
    const files = { "src/tools/asc/index.ts": `import { x } from "zod";\nexport { y } from "./missing";` };
    const c = copyClosure("neuron-tools/tools/asc", files);
    expect(c.problems).toEqual(["neuron-tools/tools/asc: src/tools/asc/index.ts가 바깥(zod)을 가져와서 사본만으로 빌드되지 않아요", "neuron-tools/tools/asc: src/tools/asc/index.ts가 가져오는 ./missing를 꾸러미에서 찾지 못했어요"]);
  });

  it("선언 검사: 폴더는 저장소 안 상대 경로, 경로는 꾸러미가 내보내는 것만", () => {
    expect(copyProblems({ dir: "lib/dna", paths: ["neuron-tools/tools/asc"] })).toEqual([]);
    for (const dir of ["", ".", "/abs", "../out", "a//b", ".neuron/x"]) expect(copyProblems({ dir, paths: ["neuron-tools/tools/asc"] })).toHaveLength(1);
    expect(copyProblems({ dir: "lib/dna", paths: [] })[0]).toMatch(/받을 경로를 적어요/);
    expect(copyProblems({ dir: "lib/dna", paths: ["neuron-tools/nope"] })[0]).toMatch(/모르는 경로가 있어요: neuron-tools\/nope/);
  });

  it("사본은 원본 글 그대로에 머리 주석 한 줄, 들어가는 파일은 꾸러미 이름 자리에서 원본을 다시 내보낸다", () => {
    const files = packaged("neuron-tools/tools/asc");
    const m = copyFiles({ dir: "lib/dna/", paths: ["neuron-tools/tools/asc"] }, files);
    expect(m.problems).toEqual([]);
    const byPath = Object.fromEntries(m.files.map((f) => [f.path, f.text]));
    expect(Object.keys(byPath)).toContain("lib/dna/tools/asc/index.ts");
    const copied = byPath["lib/dna/tools/asc/index.ts"]!;
    expect(copied.split("\n")[0]).toMatch(/^\/\/ neuron이 만든 사본\(꾸러미의 src\/tools\/asc\/index\.ts\)/);
    expect(copied.slice(copied.indexOf("\n") + 1)).toBe(files["src/tools/asc/index.ts"]);
    expect(byPath["lib/dna/neuron-tools/tools/asc.ts"]!.split("\n")[1]).toBe(`export * from "../../tools/asc/index";`);
  });
});

describe("사본 모듈", () => {
  const config = { project: { name: "x" }, copy: { dir: "lib/dna", paths: ["neuron-tools/tools/asc"] } } as unknown as NeuronConfig;
  const facts = (files: Record<string, string | null>): Facts => ({ files, remote: {}, secrets: {}, tools: [], bundled: packaged("neuron-tools/tools/asc") } as unknown as Facts);

  it("사본과 목록을 쓰고, 목록에 있었는데 빠진 사본만 지운다(손으로 둔 파일은 목록에 없어 그대로)", () => {
    const old = copyListOf([{ path: "lib/dna/old.ts", text: "", from: "" }, { path: "lib/dna/tools/asc/index.ts", text: "", from: "" }]);
    const out = copyModule.contribute(config, facts({ [`lib/dna/${COPY_LIST}`]: old, "lib/dna/mine.ts": "손으로" }));
    expect(out.needs).toEqual([]);
    const removed = out.edits!.filter((e) => e.remove).map((e) => e.path);
    expect(removed).toEqual(["lib/dna/old.ts"]);
    expect(out.edits!.map((e) => e.path)).toContain(`lib/dna/${COPY_LIST}`);
    expect(out.edits!.every((e) => e.path !== "lib/dna/mine.ts")).toBe(true);
  });

  it("꾸러미에서 원본을 못 읽으면 쓰지 않고 막는다", () => {
    const out = copyModule.contribute(config, { ...facts({}), bundled: {} } as Facts);
    expect(out.edits).toBeUndefined();
    expect(out.needs![0]).toMatchObject({ by: "copy", blocks: true });
  });

  it("사본이 쓸 자리에 목록에 없는 파일(사람이 둔 것)이 있으면 덮지 않고 사본을 하나도 쓰지 않은 채 막는다", () => {
    const listed = { "lib/dna": ["lib/dna/tools/asc/index.ts", "lib/dna/mine.ts"] };
    const out = copyModule.contribute(config, { ...facts({ [`lib/dna/${COPY_LIST}`]: null, "lib/dna/tools/asc/index.ts": "사람이 쓴 글" }), listed } as Facts);
    expect(out.edits).toBeUndefined();
    expect(out.needs).toMatchObject([{ by: "copy", blocks: true }]);
    expect(out.needs![0]!.say).toContain("lib/dna/tools/asc/index.ts");
    expect(out.needs![0]!.say).not.toContain("mine.ts");
    // 목록에 있던 사본이면 neuron이 쓴 것이라 그대로 새로 쓴다
    const old = copyListOf([{ path: "lib/dna/tools/asc/index.ts", text: "", from: "" }]);
    expect(copyModule.contribute(config, { ...facts({ [`lib/dna/${COPY_LIST}`]: old }), listed } as Facts).edits).toBeDefined();
  });

  it("읽을 꾸러미 폴더와 목록 파일을 바란다", () => {
    const w = copyModule.wants!(config);
    expect(w.files).toEqual([`lib/dna/${COPY_LIST}`]);
    expect(w.dirs).toEqual(["lib/dna"]);
    expect(w.bundledDirs).toEqual(expect.arrayContaining(["src/tools", "src/contracts"]));
  });
});

/** @intent principle:code.api-compat@1 */
describe("걷은 사본 이름(제보 보내기)", () => {
  const list = `lib/dna/${COPY_LIST}`;
  const have = { files: { [list]: copyListOf([{ path: "lib/dna/contracts/feedback.ts" }, { path: "lib/dna/feedback/index.ts" }]) }, listed: { "lib/dna": ["lib/dna/contracts/feedback.ts", "lib/dna/feedback/index.ts"] } };
  const at = (paths: string[]) => copyModule.contribute({ project: { name: "x" }, copy: { dir: "lib/dna", paths } } as unknown as NeuronConfig, { ...have, remote: {}, secrets: {}, tools: [], bundled: packaged("neuron-tools/tools/asc") } as unknown as Facts);
  it("받을 수 있는 이름은 아니지만 선언에 남아 있어도 막지 않고, 받은 파일과 목록을 그대로 두며 할 일로만 알린다", () => {
    expect(RETIRED_COPIES).toEqual(["neuron-tools/feedback", "neuron-tools/feedback/http"]);
    expect(Object.keys(copyablePaths()).filter((n) => RETIRED_COPIES.includes(n))).toEqual([]);
    expect(copyProblems({ dir: "lib/dna", paths: ["neuron-tools/feedback"] })).toEqual([]);
    const out = at(["neuron-tools/feedback"]);
    expect(out.needs).toHaveLength(1);
    expect(out.needs![0]!.blocks).toBeUndefined();
    expect(out.edits!.filter((e) => e.remove)).toEqual([]);
    expect(out.edits!.find((e) => e.path === list)!.next!("")).toBe(have.files[list]);
  });
  it("이름을 선언에서 지우면 받았던 파일을 지운다", () => {
    expect(at(["neuron-tools/tools/asc"]).edits!.filter((e) => e.remove).map((e) => e.path)).toEqual(["lib/dna/contracts/feedback.ts", "lib/dna/feedback/index.ts"]);
  });
});
