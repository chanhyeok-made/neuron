/**
 * 원클릭: 아무것도 모르는 빈 저장소에서 dna init 하나로(원천 키 없이) 메타 규칙·전역 원칙까지 서고, check가 맞다고 한다.
 * 바깥(원천·PostHog·훅 묶음)은 없다고 두고, dna 꾸러미의 전역 사본(이 저장소의 intents/)만 읽는다
 * @intent rule:dna.one-click@3
 */
import { describe, expect, it } from "vitest";
import type { DnaConfig } from "../domain/config";
import { HOME_SOURCE } from "../../app";
import { GLOBAL_DOCS } from "../modules/intent";
import type { Files, Ports } from "../ports";
import { orgGaps } from "../modules/org";
import { ORG } from "../../contracts/org";
import { CONFIG_FILE, DNA_REPO, fieldTargetsOf, fixFields, ignoreModules, holdRepoKey, initConfig, initsWithSetupKey, setupKeyWork, pinDna, REPO_KEY_DAYS, repoKeyDays, nameOf, newConfigFile, configFileOf, declarationProblemsOf, SPEC_TOPIC, withFeedback, withSession, withDocPart, writeInitConfig } from "./init";
import { EXAMPLE_BUNDLE, load, OLD_MEMORY } from "./__fixtures__/init-config";
import { COMMON_FIELDS } from "../../contracts/fields";
import { PART_SCHEMAS } from "../domain/source-schema";
import { memorySource } from "../adapters/memory-source";
import { applyProject, checkProject, planProject } from "./terraform";
import { LAUNCHER_FILE, OLD_PIN_FILE, SESSION_LAUNCHER_FILE, VERSION_ENV } from "../domain/pin";
import { hookIdOf } from "../domain/hook-dispatch";
import { DNA_REGISTRY } from "../domain/update";
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT } from "../../contracts/dna-package";

const bundledReal = EXAMPLE_BUNDLE;
function memory(files: Record<string, string> = {}): Files & { all: Record<string, string> } {
  return { all: files, read: (p) => files[p] ?? null, write: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; }, list: (d) => Object.keys(files).filter((p) => d === "." || p.startsWith(`${d}/`)).sort() };
}
const offline = (files: Files, bundled: Ports["bundled"] = bundledReal): Ports => ({ files, bundled, docs: () => null, remote: { get: async () => null }, secrets: () => false });

describe("dna init", () => {
  it("빈 저장소: 선언을 쓰고, 키 없이 메타 규칙·전역 원칙까지 세우고, 다시 돌리면 바꿀 것이 없고, check가 맞다", async () => {
    const fs = memory();
    const w = writeInitConfig(fs, { name: "fresh", source: HOME_SOURCE, codeRoots: ["src"] });
    // package.json이 없는 자리는 Node가 늘 ESM으로 읽는 .mts에 쓴다(도식 8b)
    expect(w).toEqual({ wrote: true, file: `${PRODUCT}.config.mts` });
    const config = await load(fs.all[w.file]!);
    const r = await applyProject(config, offline(fs));
    expect(r.problems).toEqual([]);
    for (const g of GLOBAL_DOCS) expect(fs.all[`intents/${g.topic}.md`]).toBe(bundledReal.read(`intents/${g.topic}.md`));
    expect(fs.all["AGENTS.override.md"]).toMatch(/## 메타 규칙: meta[\s\S]*## 원칙: principles-data[\s\S]*## 원칙: principles-code/);
    // 판은 박지 않고(늘 최신 판, 생성기만 DNA_VERSION으로 고정) 실행기가 선다. 실행기 머리엔 만든 판이 적힌다
    expect(fs.all[OLD_PIN_FILE]).toBeUndefined();
    expect(fs.all[LAUNCHER_FILE]).toContain(VERSION_ENV);
    expect(fs.all[LAUNCHER_FILE]).toContain(`(dna ${JSON.parse(bundledReal.read("package.json")!).version})`);
    // 시작 훅은 커밋한 실행기가 아니라 세울 때 만든 사본을 부르고(옛 가지의 실행기에 기대지 않게), 사본은 커밋하지 않는다. 훅 이름은 그대로 dna.prepare
    expect(fs.all[SESSION_LAUNCHER_FILE]).toContain(VERSION_ENV);
    expect(fs.all[".gitignore"]).toContain(SESSION_LAUNCHER_FILE);
    const starts = (JSON.parse(fs.all[".claude/settings.local.json"] ?? "{}").hooks?.SessionStart ?? []).flatMap((g: { hooks: { command: string }[] }) => g.hooks.map((h) => h.command)) as string[];
    const prep = starts.filter((c) => c.includes("prepare --hook"));
    expect(prep.length).toBe(1);
    expect(prep[0]).toContain(SESSION_LAUNCHER_FILE);
    expect(hookIdOf(prep[0]!)).toBe("dna.prepare");
    // 원천 키는 전역 문서만 읽는 저장소에 필요 없다
    expect(r.needs.filter((n) => n.say.includes("DOCS_KEY"))).toEqual([]);
    expect((await planProject(config, offline(fs))).changes).toEqual([]);
    expect((await checkProject(config, offline(fs))).ok).toBe(true);
  });
  it("키가 전역 문서를 못 봐도(공유 키, 404) 꾸러미 사본이 원천 대신이라 할 것으로 알리지 않는다", async () => {
    const fs = memory();
    const { file } = writeInitConfig(fs, { name: "fresh", source: HOME_SOURCE, codeRoots: ["src"] });
    const config = await load(fs.all[file]!);
    const blind: Ports = { ...offline(fs), docs: () => ({ read: async () => ({ ok: false, error: "HTTP 404" }) }), secrets: () => true };
    const r = await applyProject(config, blind);
    expect(r.needs.filter((n) => n.say.includes("읽지 못했어요"))).toEqual([]);
    for (const g of GLOBAL_DOCS) expect(fs.all[`intents/${g.topic}.md`]).toBe(bundledReal.read(`intents/${g.topic}.md`));
  });
  it("선언이 있으면 건드리지 않는다", () => {
    const fs = memory({ [CONFIG_FILE]: "// 내 것" });
    expect(writeInitConfig(fs, { name: "x", source: HOME_SOURCE, codeRoots: ["src"] }).wrote).toBe(false);
    expect(fs.all[CONFIG_FILE]).toBe("// 내 것");
  });
  it("이름: package.json(범위는 뺀다) → git origin → 폴더", () => {
    expect(nameOf(JSON.stringify({ name: "@me/app" }), "o/repo", "dir")).toBe("app");
    expect(nameOf(null, "o/repo", "dir")).toBe("repo");
    expect(nameOf("{", undefined, "dir")).toBe("dir");
  });
  it("꾸러미 사본이 자리의 사본보다 앞서면 plan이 들여오고, check는 막지 않는다(dna 판만 올린 때)", async () => {
    const fs = memory();
    const { file } = writeInitConfig(fs, { name: "fresh", source: HOME_SOURCE, codeRoots: ["src"] });
    const config = await load(fs.all[file]!);
    const bumped = (topic: string) => { const t = bundledReal.read(`intents/${topic}.md`)!; return t.replace(/· 판 (\d+)\./, (_, n) => `· 판 ${Number(n) + 1}.`); };
    await applyProject(config, offline(fs));
    const newer = { read: (p: string) => (p === "intents/meta.md" ? bumped("meta") : bundledReal.read(p)) };
    const plan = await planProject(config, offline(fs, newer));
    expect(plan.changes.map((c) => c.path)).toContain("intents/meta.md");
    const check = await checkProject(config, offline(fs, newer));
    expect(check.ok).toBe(true);
    expect(check.errors).toEqual([]);
  });
  it("핵심만 쓰는 조직(app·metrics 비움)의 처음 선언은 그 칸에 기대는 기능을 켜지 않아 문의 검사를 지난다", async () => {
    const t = initConfig({ name: "x", source: HOME_SOURCE, codeRoots: ["src"] }, { registry: ORG.registry });
    const config = await load(t);
    expect(config.metrics).toBeUndefined();
    expect(config.ci).toEqual({ provider: "github", update: false });
    expect(orgGaps(config, { registry: ORG.registry })).toEqual([]);
    // 레지스트리도 없으면 CI를 켜지 않는다: CI가 dna를 받을 길이 없다(조정 대화 6480ba3499862d705631 차례 1의 16)
    const bare = await load(initConfig({ name: "x", source: HOME_SOURCE, codeRoots: ["src"] }, {}));
    expect(bare.ci).toBeUndefined();
    expect(orgGaps(bare, {})).toEqual([]);
    // 조직 값이 다 있으면 그대로 켠다
    const full = await load(initConfig({ name: "x", source: HOME_SOURCE, codeRoots: ["src"] }));
    expect(full.metrics).toEqual({});
    expect(full.ci).toEqual({ provider: "github" });
  });
  it("처음 선언의 전역 문서 id는 dna가 주인인 전역 문서와 같다", () => {
    const t = initConfig({ name: "x", source: HOME_SOURCE, codeRoots: ["src"] });
    for (const g of GLOBAL_DOCS.filter((x) => x.topic !== "meta")) expect(t).toContain(g.doc);
  });
});

describe("할 일 줄을 쓰지 않는 init(기본, worklog.tasks false)", () => {
  it("작업 기록을 안 쓰는 조직은 setup-key를 --work 없이 돌린다: 설정 키도 작업 캘린더를 고르지 않는다(조정 대화 fe13082b699a76347238 차례 11)", () => {
    expect(setupKeyWork(undefined, undefined)).toEqual({ ok: true, work: undefined });
    // 할 일 줄을 쓰지 않으면 이 자리 선언의 작업 캘린더도 가져가지 않는다(init이 새 키에 주지 않는 권한)
    expect(setupKeyWork(undefined, "cal")).toEqual({ ok: true, work: undefined });
    expect(setupKeyWork("given", undefined)).toEqual({ ok: true, work: "given" });
  });
  it("할 일 줄을 쓰게 하면 작업 캘린더가 있어야 하고, 모르면 짐작하지 않고 실패한다", () => {
    expect(setupKeyWork(undefined, "cal", true)).toEqual({ ok: true, work: "cal" });
    expect(setupKeyWork("given", "cal", true)).toEqual({ ok: true, work: "given" });
    expect(setupKeyWork(undefined, undefined, true).ok).toBe(false);
  });
});

describe("dna init(원천 키가 있을 때)", () => {
  it("새 키는 설정 키보다 오래 살지 않는다: 끝나는 때가 있으면 그 안의 온 날수, 하루도 안 남으면 만들지 않는다", () => {
    const now = Date.UTC(2026, 10, 10), day = 86_400_000;
    expect(repoKeyDays(undefined, now)).toBe(REPO_KEY_DAYS);
    expect(repoKeyDays(now + 365 * day - 1000, now)).toBe(364);
    expect(repoKeyDays(now + 500 * day, now)).toBe(REPO_KEY_DAYS);
    expect(repoKeyDays(now + day / 2, now)).toBeNull();
  });
  it("dna가 만드는 데이터베이스(규칙·스펙, 제보함, 메모리)는 모두 공통 칸(생성시각)을 한 정의에서 받는다", () => {
    for (const part of ["rules", "spec", "feedback", "memory"] as const) for (const c of COMMON_FIELDS) expect(PART_SCHEMAS[part].fields.filter((f) => f.name === c.name)).toEqual([expect.objectContaining({ name: c.name, type: c.type })]);
  });
  it("dna fields는 저장소가 고치는 데이터베이스(전역 문서 빼고, 주인이면 넣고)에 check가 더하라 한 것만 더하고, 실패는 숨기지 않는다", async () => {
    const g = GLOBAL_DOCS[1]!;
    const c = { project: { name: "x" }, intent: { source: { origin: "https://o", keyEnv: "K", docPath: "/d/{id}" }, docs: [{ topic: "rules", doc: "r1" }, { topic: g.topic, doc: g.doc }], owns: [] }, feedback: { inbox: "box" }, session: { memory: { doc: "m1" } } } as unknown as DnaConfig;
    expect(fieldTargetsOf(c).map((t) => [t.ref, t.schema.part])).toEqual([["r1", "rules"], ["box", "feedback"], ["m1", "memory"]]);
    expect(fieldTargetsOf({ ...c, intent: { ...c.intent!, owns: [g.topic] } } as DnaConfig).map((t) => t.ref)).toContain(g.doc);
    // 제품 표는 제품 표 스키마로(products 모듈이 "dna fields로 더해요"라 알리는 곳)
    expect(fieldTargetsOf({ ...c, products: { table: "p1" } } as DnaConfig).map((t) => [t.ref, t.schema.part])).toContainEqual(["p1", "products"]);
    const s = memorySource();
    const r1 = await s.provision({ part: "rules", rows: "intent", fields: PART_SCHEMAS.rules.fields.filter((f) => f.name !== "생성시각") }, "x", "rules");
    const full = await s.provision(PART_SCHEMAS.memory, "x", "memory");
    const ref = (x: typeof r1) => (x.ok ? x.ref : "");
    const r = await fixFields(s, [{ ref: ref(r1), schema: PART_SCHEMAS.rules }, { ref: ref(full), schema: PART_SCHEMAS.memory }, { ref: "없음", schema: PART_SCHEMAS.feedback }]);
    expect(r).toEqual({ added: [ref(r1)], had: [ref(full)], failed: [{ id: "없음", error: expect.any(String) }] });
    expect(await fixFields(s, [{ ref: ref(r1), schema: PART_SCHEMAS.rules }])).toMatchObject({ added: [], had: [ref(r1)] });
  });
  it("dna fields는 명세에 새로 생긴 선택지만 더하고, 이름이 다른 선택지가 있으면 건드리지 않는다(사람이 본다)", async () => {
    const s = memorySource();
    const old = { part: "feedback" as const, rows: "row" as const, fields: PART_SCHEMAS.feedback.fields.map((f) => (f.name === "종류" ? { ...f, options: ["버그", "바람", "질문", "기타"] } : f)) };
    const renamed = { part: "feedback" as const, rows: "row" as const, fields: PART_SCHEMAS.feedback.fields.map((f) => (f.name === "종류" ? { ...f, options: ["버그", "바램", "질문", "기타"] } : f)) };
    const a = await s.provision(old, "x", "a"), b = await s.provision(renamed, "x", "b");
    if (!a.ok || !b.ok) throw new Error("만들기 실패");
    expect(await fixFields(s, [{ ref: a.ref, schema: PART_SCHEMAS.feedback }, { ref: b.ref, schema: PART_SCHEMAS.feedback }])).toEqual({ added: [a.ref], had: [b.ref], failed: [] });
    expect(s.store.get(a.ref)!.fields.find((f) => f.name === "종류")!.options).toContain("작업 요청");
    expect(s.store.get(b.ref)!.fields.find((f) => f.name === "종류")!.options).not.toContain("작업 요청");
  });
  it("spec init은 선언의 intent.docs 맨 앞에 스펙을 layer spec으로 더하고, 목록을 못 찾으면 손으로 하라고 한다", async () => {
    const text = initConfig({ name: "fresh", source: HOME_SOURCE, codeRoots: ["src"] });
    const out = withDocPart(text, "spec", "spec-db");
    expect(out).not.toBeNull();
    const config = await load(out!);
    expect(config.intent!.docs).toContainEqual({ topic: SPEC_TOPIC, doc: "spec-db", layer: "spec" });
    expect(withDocPart("export default {};", "spec", "x")).toBeNull();
    expect(withDocPart(text, "context", "ctx-db")).toContain('{ topic: "context", doc: "ctx-db", layer: "context" }');
  });
});

describe("dna init이 저장소에 dna를 건다(선언이 dna 꾸러미를 가져오니까)", () => {
  const shell = (ok = true) => { const runs: string[][] = []; return { runs, run: async (cmd: string, args: readonly string[]) => { runs.push([cmd, ...args]); return { ok, out: ok ? "" : "npm ERR! 404" }; } }; };
  it("package.json이 없으면(Node가 아닌 자리) 걸지 않는다: 박은 판과 실행기가 띄운다(도식 8b)", async () => {
    const files = memory(), sh = shell();
    expect(await pinDna({ files, shell: sh }, "fresh", "0.17.0")).toEqual({ ok: true, pinned: null });
    expect(files.all["package.json"]).toBeUndefined();
    expect(sh.runs).toEqual([]);
  });
  it("Node 저장소면 이 판을 선택 의존으로 받는다(레지스트리 주소·토큰 환경 변수를 먼저 둔다)", async () => {
    const files = memory({ "package.json": JSON.stringify({ name: "fresh", type: "module" }) }), sh = shell();
    // 선언이 가져오는 이름(레지스트리 꾸러미 이름)으로 건다: 별칭 없이 판만
    expect(await pinDna({ files, shell: sh }, "fresh", "0.17.0")).toEqual({ ok: true, pinned: `${DNA_REGISTRY!.name}@0.17.0` });
    expect(files.all[".npmrc"]).toContain(`${DNA_REGISTRY!.scope}:registry=`);
    // 선택 의존으로 깐 뒤 lock만 다시 써 lock 맨 위가 package.json처럼 optionalDependencies에만 적힌다(npm 11 --save-optional은 dependencies에도 적었다)
    expect(sh.runs).toEqual([
      ["npm", "install", "--save-optional", "--save-exact", `${DNA_REGISTRY!.name}@0.17.0`, "--no-audit", "--no-fund"],
      ["npm", "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"],
    ]);
  });
  it("선언 파일 이름: ESM 저장소는 .ts, 아니면 .mts. 있는 것은 .ts → .mts 차례로 찾는다", () => {
    expect(newConfigFile(JSON.stringify({ type: "module" }))).toBe(`${PRODUCT}.config.ts`);
    for (const pkg of [null, "{}", JSON.stringify({ type: "commonjs" }), "{"]) expect(newConfigFile(pkg)).toBe(`${PRODUCT}.config.mts`);
    expect(configFileOf((f) => f === `${PRODUCT}.config.mts`)).toBe(`${PRODUCT}.config.mts`);
    expect(configFileOf(() => true)).toBe(`${PRODUCT}.config.ts`);
    expect(configFileOf(() => false)).toBeNull();
    // 옛 이름 선언도 지금 이름 뒤에서 찾는다(새 판 받기가 옮기기 전)
    if (FORMER_PRODUCT) expect(configFileOf((f) => f === `${FORMER_PRODUCT}.config.mts`)).toBe(`${FORMER_PRODUCT}.config.mts`);
    const esm = memory({ "package.json": JSON.stringify({ type: "module" }) });
    expect(writeInitConfig(esm, { name: "x", source: HOME_SOURCE, codeRoots: ["src"] }).file).toBe(`${PRODUCT}.config.ts`);
    const has = memory({ [`${PRODUCT}.config.mts`]: "// 내 것" });
    expect(writeInitConfig(has, { name: "x", source: HOME_SOURCE, codeRoots: ["src"] })).toEqual({ wrote: false, file: `${PRODUCT}.config.mts` });
  });
  it("읽은 선언이 둘이거나 project.name이 없으면(빈 파일) 뒤에서 TypeError로 죽기 전에 까닭을 담아 멈춘다", () => {
    // 이식한 저장소 PR #60(2026-11-16): .mts 저장소에 빈 dna.config.ts가 생겨 그것을 읽고 spacedPlaceOf에서 죽었다
    expect(declarationProblemsOf([`${PRODUCT}.config.mts`], { project: { name: "logoer" } }, `${PRODUCT}.config.mts`)).toEqual([]);
    expect(declarationProblemsOf([`${PRODUCT}.config.ts`, `${PRODUCT}.config.mts`], undefined, `${PRODUCT}.config.ts`)).toEqual([
      expect.stringContaining(`선언 파일이 2개예요(${PRODUCT}.config.ts·${PRODUCT}.config.mts)`),
      expect.stringContaining(`${PRODUCT}.config.ts의 default export에 project.name이 없어요(빈 파일`),
    ]);
    expect(declarationProblemsOf([], { intent: {} }, "x.mts")).toEqual([expect.stringContaining("x.mts의 default export에 project.name이 없어요:")]);
  });
  it("이미 걸었으면(판 태그가 아니어도) 건드리지 않는다", async () => {
    for (const dep of [{ optionalDependencies: { [DNA_PACKAGE]: `github:${DNA_REPO}#v0.8.4` } }, { devDependencies: { [DNA_PACKAGE]: "file:../dna" } }, { dependencies: { [DNA_REGISTRY!.name]: "0.16.0" } }]) {
      const sh = shell();
      expect(await pinDna({ files: memory({ "package.json": JSON.stringify(dep) }), shell: sh }, "x", "0.17.0")).toEqual({ ok: true, pinned: null });
      expect(sh.runs).toEqual([]);
    }
  });
  it("받지 못하면 실패를 알린다(원천에 만들기 전에)", async () => {
    const r = await pinDna({ files: memory({ "package.json": "{}" }), shell: shell(false) }, "x", "0.17.0");
    expect(r).toMatchObject({ ok: false });
  });
});

describe("dna init이 받은 꾸러미를 git이 보지 않게 한다", () => {
  it(".gitignore가 없으면 만들고, 있으면 줄이 없을 때만 끝에 더한다", () => {
    const empty = memory();
    expect(ignoreModules(empty).wrote).toBe(true);
    expect(empty.all[".gitignore"]).toBe("node_modules/\n");
    const some = memory({ ".gitignore": "dist" });
    ignoreModules(some);
    expect(some.all[".gitignore"]).toBe("dist\nnode_modules/\n");
    for (const has of ["node_modules\n", "/node_modules/\n", "dist\nnode_modules/\n"]) expect(ignoreModules(memory({ ".gitignore": has })).wrote).toBe(false);
  });
});

describe("dna session init이 이미 쓰는 저장소의 선언에 세션 잇기를 더한다", () => {
  const MEM = "11111111-2222-4333-8444-555555555555";
  it("닫는 줄 앞에 넣고, 읽은 선언에 session이 서고, 다시 돌리면 고치지 않는다", async () => {
    const before = initConfig({ name: "old", source: HOME_SOURCE, codeRoots: ["src"] }).replace(/\n {2}session:[^\n]*\n/, "\n");
    for (const text of [before, before.replace(/,(\n\}\);)/, "$1")]) {
      const after = withSession(text, MEM)!;
      expect(after).not.toBeNull();
      const c = await load(after);
      expect(c.session).toEqual({ memory: { doc: MEM, ...OLD_MEMORY } });
      expect(withSession(after, MEM)).toBeNull();
    }
  });
  it("닫는 줄을 못 찾으면 짐작해 고치지 않는다", () => {
    expect(withSession("export default x;\n", MEM)).toBeNull();
  });
});

describe("dna feedback init이 이미 쓰는 저장소의 선언에 제보함을 더한다", () => {
  const BOX = "66666666-7777-4888-8999-000000000000";
  it("닫는 줄 앞에 넣고, 읽은 선언에 feedback이 서고, 다시 돌리면 고치지 않는다", async () => {
    const before = initConfig({ name: "old", source: HOME_SOURCE, codeRoots: ["src"] });
    expect(before).not.toContain("feedback:");
    for (const text of [before, before.replace(/,(\n\}\);)/, "$1")]) {
      const after = withFeedback(text, BOX)!;
      expect(after).not.toBeNull();
      expect((await load(after)).feedback).toEqual({ inbox: BOX });
      expect(withFeedback(after, BOX)).toBeNull();
    }
    expect(withFeedback("export default x;\n", BOX)).toBeNull();
  });
});

describe("initsWithSetupKey", () => {
  it("선언 없는 폴더에 설정 키가 있으면 세션의 원천 키가 있어도 설정 키로 세운다(제보 17ce844a)", () => {
    expect(initsWithSetupKey(false, { SETUP_KEY: "s", DOCS_KEY: "dna 자리 키" }, "SETUP_KEY")).toBe(true);
    expect(initsWithSetupKey(false, { SETUP_KEY: "s" }, "SETUP_KEY")).toBe(true);
  });
  it("설정 키가 없거나 선언이 이미 있으면 설정 키 길을 타지 않는다", () => {
    expect(initsWithSetupKey(false, { DOCS_KEY: "k" }, "SETUP_KEY")).toBe(false);
    expect(initsWithSetupKey(true, { SETUP_KEY: "s" }, "SETUP_KEY")).toBe(false);
    expect(initsWithSetupKey(false, { SETUP_KEY: "" }, "SETUP_KEY")).toBe(false);
  });
});

describe("holdRepoKey", () => {
  const files: string[] = [];
  const toFile = (secret: string) => { files.push(secret); return "/home/keys/source-key-x"; };
  it("받는 곳이 있으면 넘기고 keyRef만, 파일에는 두지 않는다", () => {
    files.length = 0;
    const got: [string, string][] = [];
    const r = holdRepoKey({ put: (n, s) => { got.push([n, s]); return { ok: true, keyRef: `orchard:sink-${n}` }; } }, toFile, "logoer", "비밀");
    expect(r).toEqual({ kind: "sink", keyRef: "orchard:sink-dna-source-logoer" });
    expect(got).toEqual([["dna-source-logoer", "비밀"]]);
    expect(files).toEqual([]);
  });
  it("받는 곳이 없으면 키 파일에", () => {
    files.length = 0;
    expect(holdRepoKey(null, toFile, "logoer", "비밀")).toEqual({ kind: "file", file: "/home/keys/source-key-x" });
    expect(files).toEqual(["비밀"]);
  });
  it("받는 곳이 못 받으면 키를 잃지 않게 파일에 두고 까닭을 함께(이름 모양이 안 맞아도)", () => {
    files.length = 0;
    expect(holdRepoKey({ put: () => ({ ok: false, error: "이미 있어요" }) }, toFile, "logoer", "비밀")).toEqual({ kind: "file", file: "/home/keys/source-key-x", sinkError: "이미 있어요" });
    expect(holdRepoKey({ put: () => { throw new Error("부르면 안 돼요"); } }, toFile, "로고어", "비밀")).toMatchObject({ kind: "file", sinkError: expect.stringContaining("로고어") });
    expect(files).toEqual(["비밀", "비밀"]);
  });
});
