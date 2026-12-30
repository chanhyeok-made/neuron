/**
 * 따로 내는 꾸러미가 혼자서 돈다: 실은 파일끼리 가져오기가 모두 닿고, 내보내는 경로를 실제로 가져올 수 있고, 경계 밖 파일은 싣지 않는다
 * @intent rule:neuron.abstract-first@1 rule:neuron.source-copy@1 principle:meta.check-over-memory@2 concept:product@2
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ORG } from "./contracts/org";
import { CLI_EXPORTS, FRAME_PACKAGE, packageOf, SUBPACKAGES } from "./packages";
import { release } from "./release";
import { importsOf } from "./setup/domain/copy";

const ROOT = join(import.meta.dirname, "..");
const out = mkdtempSync(join(tmpdir(), "dna-release-"));
// 시험 조직의 범위·시험 제품 이름과 기계 사본으로 낸다(우리 값 없이): 묶은 ex-owner는 이 표로 답한다. 꾸러미 이름과 명령 이름(<제품>-owner·-floor)은 이 둘에서만 나온다
const TABLE = join(ROOT, "src", "__fixtures__", "bundled", "intents", "products.json");
const S = ORG.registry!.scope;
const made = release(ROOT, out, { scope: S, product: "ex", products: readFileSync(TABLE, "utf8") });
afterAll(() => rmSync(out, { recursive: true, force: true }));
const listed = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listed(join(dir, n)) : [join(dir, n)]));

describe("따로 내는 꾸러미", () => {
  it("directory는 directory 파일만, core는 core·directory 파일만, tools는 core·directory·tools 파일만 싣고 시험·명령 입구는 싣지 않는다", () => {
    const of = (id: string) => listed(join(out, id, "src")).map((f) => relative(join(out, id, "src"), f));
    expect(new Set(of("directory").map(packageOf))).toEqual(new Set(["directory"]));
    expect(new Set(of("core").map(packageOf))).toEqual(new Set(["core", "directory"]));
    expect(new Set(of("tools").map(packageOf))).toEqual(new Set(["core", "directory", "tools"]));
    expect([...of("directory"), ...of("core"), ...of("tools")].filter((f) => f.endsWith(".test.ts") || f === "directory/bin.ts")).toEqual([]);
    expect(made.map((m) => m.id)).toEqual(["directory", "core", "tools", "floor", "frame"]);
    // 검사 바닥은 명령만 내서 원본 없이 묶은 파일 하나와 꾸러미 글만 싣는다
    expect(existsSync(join(out, "floor", "src"))).toBe(false);
    expect(listed(join(out, "floor")).map((f) => relative(join(out, "floor"), f)).sort()).toEqual(["LICENSE", "NOTICE", "dist/bin/ex-floor.mjs", "package.json"]);
  });

  it("실은 파일의 상대 가져오기는 모두 꾸러미 안에 닿는다", () => {
    for (const { dir } of made) {
      for (const f of existsSync(join(dir, "src")) ? listed(join(dir, "src")) : []) {
        for (const m of readFileSync(f, "utf8").matchAll(/from "(\.[^"]+)"/g)) {
          const to = join(dirname(f), m[1]!);
          expect([to, `${to}.ts`, to.replace(/\.js$/, ".ts"), join(to, "index.ts")].some((p) => existsSync(p) && statSync(p).isFile()), `${relative(out, f)} → ${m[1]}`).toBe(true);
        }
      }
    }
  });

  it("내보내는 경로는 조직 값(contracts/org·org.json)에 닿지 않는다: 어느 조직이 받아도 같은 코드가 같게 돈다(조정 대화 fe13082b699a76347238 차례 11)", () => {
    const ORG_FILES = /^src\/contracts\/(org|org-shape|org-given|neuron-app|receivers)\.ts$|org\.json$/;
    for (const id of Object.keys(SUBPACKAGES) as (keyof typeof SUBPACKAGES)[]) {
      const p = SUBPACKAGES[id];
      for (const [path, entry] of Object.entries({ ...Object.assign({}, ...p.with.map((w) => SUBPACKAGES[w].exports)), ...p.exports } as Record<string, string>)) {
        const seen = new Set<string>(), via = new Map<string, string>(), queue = [entry.replace(/^\.\//, "")];
        while (queue.length) {
          const f = queue.shift()!;
          if (seen.has(f)) continue;
          seen.add(f);
          for (const spec of importsOf(readFileSync(join(ROOT, f), "utf8"))) {
            if (!spec.startsWith(".")) continue;
            const to = relative(ROOT, join(ROOT, dirname(f), spec));
            const hit = [to, `${to}.ts`, join(to, "index.ts")].find((x) => existsSync(join(ROOT, x)) && statSync(join(ROOT, x)).isFile());
            if (hit && !seen.has(hit)) { via.set(hit, f); queue.push(hit); }
          }
        }
        const chain = (f: string) => { const c = [f]; while (via.has(c[0]!)) c.unshift(via.get(c[0]!)!); return c.join(" → "); };
        expect([...seen].filter((f) => ORG_FILES.test(f)).map(chain), `${id}${path.slice(1)}`).toEqual([]);
      }
    }
  });

  // 모든 꾸러미의 원본·번들을 실제로 가져오는 통합 시험이다. CI 전체 실행에서 5초를 넘을 수 있으므로 여정 시험과 같은 한도를 쓴다(성능 기준이 아님).
  it("판은 본 꾸러미와 같고, 내보내는 경로는 실은 파일만 가리키며 실제로 가져와진다", { timeout: 30_000 }, async () => {
    const base = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const manifests = Object.fromEntries(made.map((m) => [m.id, JSON.parse(readFileSync(join(m.dir, "package.json"), "utf8"))]));
    expect(manifests.core).toMatchObject({ name: `${S}/ex-core`, version: base.version, type: "module" });
    expect(manifests.tools).toMatchObject({ name: `${S}/ex-tools`, version: base.version, type: "module" });
    expect(Object.keys(manifests.core.exports).sort()).toEqual(["./contracts/owns", "./contracts/permissions", "./contracts/tool", "./directory", "./intent"]);
    expect(manifests.directory).toMatchObject({ name: `${S}/ex-directory`, version: base.version, type: "module", bin: { "ex-owner": "./dist/bin/ex-owner.mjs" } });
    expect(Object.keys(manifests.directory.exports)).toEqual(["./directory"]);
    expect(manifests.floor).toMatchObject({ name: `${S}/ex-floor`, version: base.version, type: "module", bin: { "ex-floor": "./dist/bin/ex-floor.mjs" }, files: ["dist"], exports: {} });
    expect(Object.keys(manifests.tools.exports).sort()).toEqual(["./contracts/owns", "./contracts/permissions", "./contracts/tool", "./directory", "./feedback", "./feedback/http", "./intent", "./tools/asc", "./tools/asc/http"]);
    expect(base.exports, "본 꾸러미(cli)는 선언의 입구(층 표가 둔 문의 조립, 0.442.0)와 틀의 문(다른 조립이 우리 층을 거치지 않고 쓰는 길, 0.390.0)과 그 문의 노드 없는 재기 묶음 몫(0.409.0)만 내보낸다: 옛 속 경로는 v0.133.0에서 지웠다").toEqual({ ".": "./src/index.ts", "./frame": "./src/frame.ts", "./frame/eval": "./src/evals/frame.ts" });
    expect(base.exports, "본 꾸러미 package.json의 exports는 꾸러미 표(CLI_EXPORTS)와 같다: 옛 모양 세기가 그 표로 살아 있는 길을 가른다").toEqual(CLI_EXPORTS);
    for (const m of made) {
      for (const [path, to] of Object.entries(manifests[m.id].exports as Record<string, { types: string; default: string }>)) {
        expect(existsSync(join(m.dir, to.types)), `${m.id} ${path}는 실은 파일`).toBe(true);
        if (m.id !== FRAME_PACKAGE.id) expect(new Set([m.id, ...SUBPACKAGES[m.id as keyof typeof SUBPACKAGES].with]).has(packageOf(to.types.slice("./src/".length))), `${m.id} ${path}는 실은 꾸러미의 파일`).toBe(true);
        const mod = await import(join(m.dir, to.types));
        const typesOnly = m.id === FRAME_PACKAGE.id && (FRAME_PACKAGE.typesOnly as readonly string[]).includes(path);
        expect(Object.keys(mod).length > 0, `${m.id} ${path}`).toBe(!typesOnly);
        // 묶은 파일은 원본과 같은 이름을 내보낸다
        expect(Object.keys(await import(join(m.dir, to.default))).sort(), `${m.id} ${path} 묶은 파일`).toEqual(Object.keys(mod).sort());
      }
    }
  });

  it("라이선스는 본 꾸러미 package.json의 license 한 곳에서 정해진다: 따로 내는 꾸러미의 license 칸과 실은 LICENSE가 같고, 뿌리 LICENSE가 그 라이선스의 전문이다(조정 대화 6cd37f173d0708d046e1 차례 3)", () => {
    const base = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    // 라이선스 id(SPDX)마다 전문이 그 라이선스임을 가르는 머리. 라이선스를 바꾸면 package.json의 license와 LICENSE를 함께 바꾸고, 표에 없는 id면 머리를 더한다
    const HEADS: Record<string, RegExp> = { "Apache-2.0": /^\s*Apache License\s+Version 2\.0, January 2004\b/, MIT: /^\s*MIT License\b/ };
    expect(Object.keys(HEADS), "package.json의 license가 머리 표에 있다").toContain(base.license);
    const text = readFileSync(join(ROOT, "LICENSE"), "utf8");
    expect(HEADS[base.license]!.test(text), `LICENSE가 ${base.license} 전문이다`).toBe(true);
    for (const m of made) {
      expect(JSON.parse(readFileSync(join(m.dir, "package.json"), "utf8")).license, `${m.id} license 칸`).toBe(base.license);
      expect(readFileSync(join(m.dir, "LICENSE"), "utf8"), `${m.id} LICENSE`).toBe(text);
      expect(readFileSync(join(m.dir, "NOTICE"), "utf8"), `${m.id} NOTICE`).toBe(readFileSync(join(ROOT, "NOTICE"), "utf8"));
    }
  });

  it("맨 node(tsx 없이)가 node_modules에 깔린 꾸러미의 내보내기를 모두 가져온다: node는 node_modules 아래 .ts의 타입을 벗기지 않는다(2026-11-14)", () => {
    const app = mkdtempSync(join(tmpdir(), "dna-release-app-"));
    try {
      const names: string[] = [];
      for (const m of made) {
        const manifest = JSON.parse(readFileSync(join(m.dir, "package.json"), "utf8"));
        cpSync(m.dir, join(app, "node_modules", manifest.name), { recursive: true });
        const typesOnly = m.id === FRAME_PACKAGE.id ? (FRAME_PACKAGE.typesOnly as readonly string[]) : [];
        names.push(...Object.keys(manifest.exports).filter((p) => !typesOnly.includes(p)).map((p) => `${manifest.name}${p.slice(1)}`));
      }
      const script = `for (const n of ${JSON.stringify(names)}) { const m = await import(n); if (!Object.keys(m).length) throw new Error(n); }`;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: app, encoding: "utf8", env: { PATH: process.env.PATH ?? "" } });
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
    } finally { rmSync(app, { recursive: true, force: true }); }
  });

  it("검사 바닥은 따로 선 단위다: 명령에서 닿는 파일은 src/floor와 core의 글롭·맡는 길 판정(glob·owns)뿐이고, 지시 글 생성기·훅·의도 사본을 가져오지 않는다(조정 대화 12572f49e544c7dd7e87 차례 2)", () => {
    const seen = new Set<string>(), outside: string[] = [], queue = ["src/floor/bin.ts"];
    while (queue.length) {
      const f = queue.shift()!;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const spec of importsOf(readFileSync(join(ROOT, f), "utf8"))) {
        if (!spec.startsWith(".")) { if (!spec.startsWith("node:")) outside.push(`${f} → ${spec}`); continue; }
        const to = relative(ROOT, join(ROOT, dirname(f), spec));
        const hit = [to, `${to}.ts`, join(to, "index.ts")].find((x) => existsSync(join(ROOT, x)) && statSync(join(ROOT, x)).isFile());
        if (hit) queue.push(hit);
      }
    }
    expect([...seen].filter((f) => !f.startsWith("src/floor/") && !["src/contracts/glob.ts", "src/contracts/owns.ts"].includes(f))).toEqual([]);
    expect(outside).toEqual([]);
  });

  it("묶은 <제품>-floor는 dna를 깔지 않은 저장소에서 혼자 돈다: floor.json만 두고, 늘면 까닭·근거·대신과 함께 막고, 까닭을 달면 통과한다", () => {
    const repo = mkdtempSync(join(tmpdir(), "neuron-floor-alone-"));
    const env = { PATH: process.env.PATH ?? "", HOME: repo, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
    const sh = (cmd: string, ...args: string[]) => spawnSync(cmd, args, { cwd: repo, encoding: "utf8", env });
    const bin = join(out, "floor", "dist", "bin", "ex-floor.mjs");
    const skip = (n: string) => ["it", `.skip("${n}", () => {});`].join("");
    try {
      const floorJson = { checks: { "skip-needs-issue": { count: { files: ["**/*.test.js"], pattern: "^\\s*it\\.skip\\(", unlessAbove: "//\\s*skip:\\s*#\\d+\\s+\\S" }, why: "건너뛴 시험은 지키던 것을 놓아요", link: "https://example.com/rule", instead: "윗줄에 까닭을 달아요" } } };
      sh("git", "init", "-q", "-b", "main");
      writeFileSync(join(repo, "floor.json"), JSON.stringify(floorJson));
      writeFileSync(join(repo, "a.test.js"), skip("옛것"));
      sh("git", "add", "-A"); sh("git", "commit", "-qm", "base");
      expect(existsSync(join(repo, ".dna")) || existsSync(join(repo, "node_modules")) || existsSync(join(repo, "neuron.config.ts"))).toBe(false);
      const quiet = sh(process.execPath, bin, "--ci");
      expect(quiet.status, quiet.stderr).toBe(0);
      writeFileSync(join(repo, "b.test.js"), skip("새것"));
      const grew = sh(process.execPath, bin, "--ci");
      expect(grew.status).toBe(1);
      expect(grew.stdout).toContain("기준선 1개에서 2개로 늘었어요");
      expect(grew.stdout).toContain("왜: 건너뛴 시험은 지키던 것을 놓아요");
      expect(grew.stdout).toContain("근거: https://example.com/rule");
      expect(grew.stdout).toContain("대신: 윗줄에 까닭을 달아요");
      writeFileSync(join(repo, "b.test.js"), `// skip: #7 서버가 없어요\n${skip("새것")}`);
      expect(sh(process.execPath, bin, "--ci").status).toBe(0);
    } finally { rmSync(repo, { recursive: true, force: true }); }
  });
  /** 원본에서 상대 가져오기를 따라 닿는 파일(저장소 뿌리 기준)과 바깥 꾸러미 가져오기 */
  const reach = (start: string) => {
    const seen = new Set<string>(), outside: string[] = [], queue = [start];
    while (queue.length) {
      const f = queue.shift()!;
      if (seen.has(f)) continue;
      seen.add(f);
      if (!f.endsWith(".ts")) continue;
      for (const spec of importsOf(readFileSync(join(ROOT, f), "utf8"))) {
        if (!spec.startsWith(".")) { if (!spec.startsWith("node:")) outside.push(`${f} → ${spec}`); continue; }
        const to = relative(ROOT, join(ROOT, dirname(f), spec));
        const hit = [to, `${to}.ts`, join(to, "index.ts")].find((x) => existsSync(join(ROOT, x)) && statSync(join(ROOT, x)).isFile());
        if (hit) queue.push(hit);
      }
    }
    return { seen: [...seen], outside };
  };

  it("주인 지도는 따로 선 단위다: 명령·문에서 닿는 파일은 src/directory뿐이고(기계 사본은 묶을 때 조직이 준다), 지시 글 생성기·훅·의도 사본·조직 값을 가져오지 않는다(조정 대화 0e54c8aea1cfe5dc32f5 차례 1)", () => {
    for (const start of ["src/directory/bin.ts", "src/directory/index.ts"]) {
      const r = reach(start);
      expect(r.seen.filter((f) => !f.startsWith("src/directory/")), start).toEqual([]);
      expect(r.outside, start).toEqual([]);
    }
  });

  it("묶은 <제품>-owner는 dna를 깔지 않은 폴더에서 혼자 돈다: 묶을 때 실은 그 판의 표로 답하고, 짐작하지 않는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "neuron-owner-alone-"));
    const bin = join(out, "directory", "dist", "bin", "ex-owner.mjs");
    const run = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: dir } });
    try {
      const table = JSON.parse(readFileSync(TABLE, "utf8")) as { products: { name: string; owner: string }[] };
      const dna = table.products.find((p) => p.name === "dna")!;
      const ok = run("dna", "--json");
      expect(ok.status, ok.stderr).toBe(0);
      expect(JSON.parse(ok.stdout)).toMatchObject({ format: 1, query: "dna", products: [{ name: "dna", owner: dna.owner }] });
      expect(run("dna").stdout).toContain(`dna: 주인 ${dna.owner}`);
      // 쓰는 법은 제 명령 이름(제품 이름에서 지은 것)으로 말한다
      expect(run().stderr).toContain("쓰는 법: ex-owner ");
      const miss = run("dn", "--json");
      expect(miss.status).toBe(1);
      expect(miss.stdout).toBe("");
      expect(miss.stderr).toContain("짐작하지 않아요");
      expect(readdirSync(dir)).toEqual([]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
