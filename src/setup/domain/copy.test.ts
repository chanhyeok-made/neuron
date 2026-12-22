/** 사본(copy) 시험: 제보 명세가 조직 값 없이 쓰는 저장소에 옮겨지는가 @intent principle:meta.one-source@3 principle:data.fail-loudly@1 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { copyModule } from "../modules/copy";
import { FORMER_PRODUCT, PRODUCT } from "../../contracts/dna-package";
import { COPY_LIST, copyClosure, copyDirs, copyFiles, copyListOf, copyProblems, importsOf } from "./copy";
import type { DnaConfig } from "./config";
import type { Facts } from "./facts";

const root = join(__dirname, "..", "..", "..");
const listed = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? listed(join(d, n)) : [join(d, n)]));
/** 꾸러미에 실리는 모양 그대로(시험 파일 없이) 그 경로의 폴더를 읽는다 */
const packaged = (name: string) => Object.fromEntries(copyDirs(name).flatMap((d) => listed(join(root, d))).map((f) => relative(root, f)).filter((f) => !f.endsWith(".test.ts")).map((f) => [f, readFileSync(join(root, f), "utf8")]));

describe("사본(copy)", () => {
  it("제보 명세(dna-tools/feedback)는 조직 값 없이 옮겨진다: 상대 가져오기만 있고 contracts/org는 들지 않는다", () => {
    const c = copyClosure("dna-tools/feedback", packaged("dna-tools/feedback"));
    expect(c.problems).toEqual([]);
    expect(c.files).toEqual(["src/contracts/cli-name.ts", "src/contracts/dna-package.json", "src/contracts/dna-package.ts", "src/contracts/feedback.ts", "src/contracts/fields.ts", "src/contracts/place.ts", "src/feedback/index.ts", "src/feedback/ports.ts", "src/feedback/use-cases.ts"]);
    expect(c.files.some((f) => /contracts\/org/.test(f))).toBe(false);
  });

  it("가져오기를 모두 찾는다: import type, export … from, 여러 줄, 동적 import", () => {
    const t = `import type { A } from "./a";\nimport {\n  b,\n  c,\n} from "../b";\nexport { d } from "./d";\nexport * from "./e";\nimport "./f";\nconst g = await import("./g");\nconst s = "not from here";`;
    expect(importsOf(t)).toEqual(["./a", "../b", "./d", "./e", "./f", "./g"]);
  });

  it("바깥 꾸러미를 가져오거나 파일이 없으면 크게 멈춘다", () => {
    const files = { "src/feedback/index.ts": `import { x } from "zod";\nexport { y } from "./missing";` };
    const c = copyClosure("dna-tools/feedback", files);
    expect(c.problems).toEqual(["dna-tools/feedback: src/feedback/index.ts가 바깥(zod)을 가져와서 사본만으로 빌드되지 않아요", "dna-tools/feedback: src/feedback/index.ts가 가져오는 ./missing를 꾸러미에서 찾지 못했어요"]);
  });

  it("선언 검사: 폴더는 저장소 안 상대 경로, 경로는 꾸러미가 내보내는 것만", () => {
    expect(copyProblems({ dir: "lib/dna", paths: ["dna-tools/feedback"] })).toEqual([]);
    // 지금 제품 이름과 옛 제품 이름(걷는 날까지) 둘 다 받는다: 옛 이름으로 적은 선언이 이름을 바꾼 판에서 멈추지 않게
    expect([PRODUCT, FORMER_PRODUCT].map((p) => copyProblems({ dir: "lib/dna", paths: [`${p}-tools/feedback`] }))).toEqual([[], []]);
    for (const dir of ["", ".", "/abs", "../out", "a//b", ".neuron/x"]) expect(copyProblems({ dir, paths: ["dna-tools/feedback"] })).toHaveLength(1);
    expect(copyProblems({ dir: "lib/dna", paths: [] })[0]).toMatch(/받을 경로를 적어요/);
    expect(copyProblems({ dir: "lib/dna", paths: ["dna-tools/nope"] })[0]).toMatch(/모르는 경로가 있어요: dna-tools\/nope/);
  });

  it("사본은 원본 글 그대로에 머리 주석 한 줄, 들어가는 파일은 꾸러미 이름 자리에서 원본을 다시 내보낸다", () => {
    const files = packaged("dna-tools/feedback");
    const m = copyFiles({ dir: "lib/dna/", paths: ["dna-tools/feedback"] }, files);
    expect(m.problems).toEqual([]);
    const byPath = Object.fromEntries(m.files.map((f) => [f.path, f.text]));
    expect(Object.keys(byPath)).toContain("lib/dna/contracts/feedback.ts");
    const copied = byPath["lib/dna/contracts/feedback.ts"]!;
    expect(copied.split("\n")[0]).toMatch(/^\/\/ neuron이 만든 사본\(꾸러미의 src\/contracts\/feedback\.ts\)/);
    expect(copied.slice(copied.indexOf("\n") + 1)).toBe(files["src/contracts/feedback.ts"]);
    expect(byPath["lib/dna/dna-tools/feedback.ts"]!.split("\n")[1]).toBe(`export * from "../feedback/index";`);
  });
});

describe("사본 모듈", () => {
  const config = { project: { name: "x" }, copy: { dir: "lib/dna", paths: ["dna-tools/feedback"] } } as unknown as DnaConfig;
  const facts = (files: Record<string, string | null>): Facts => ({ files, remote: {}, secrets: {}, tools: [], bundled: packaged("dna-tools/feedback") } as unknown as Facts);

  it("사본과 목록을 쓰고, 목록에 있었는데 빠진 사본만 지운다(손으로 둔 파일은 목록에 없어 그대로)", () => {
    const old = copyListOf([{ path: "lib/dna/old.ts", text: "", from: "" }, { path: "lib/dna/contracts/feedback.ts", text: "", from: "" }]);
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
    const listed = { "lib/dna": ["lib/dna/contracts/feedback.ts", "lib/dna/mine.ts"] };
    const out = copyModule.contribute(config, { ...facts({ [`lib/dna/${COPY_LIST}`]: null, "lib/dna/contracts/feedback.ts": "사람이 쓴 글" }), listed } as Facts);
    expect(out.edits).toBeUndefined();
    expect(out.needs).toMatchObject([{ by: "copy", blocks: true }]);
    expect(out.needs![0]!.say).toContain("lib/dna/contracts/feedback.ts");
    expect(out.needs![0]!.say).not.toContain("mine.ts");
    // 목록에 있던 사본이면 dna가 쓴 것이라 그대로 새로 쓴다
    const old = copyListOf([{ path: "lib/dna/contracts/feedback.ts", text: "", from: "" }]);
    expect(copyModule.contribute(config, { ...facts({ [`lib/dna/${COPY_LIST}`]: old }), listed } as Facts).edits).toBeDefined();
  });

  it("읽을 꾸러미 폴더와 목록 파일을 바란다", () => {
    const w = copyModule.wants!(config);
    expect(w.files).toEqual([`lib/dna/${COPY_LIST}`]);
    expect(w.dirs).toEqual(["lib/dna"]);
    expect(w.bundledDirs).toEqual(expect.arrayContaining(["src/feedback", "src/contracts"]));
  });
});
