// @intent rule:dna.fix-generator@1
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Files, Releases, Shell } from "../ports";
import { BODY_LIMIT, clip, fitBody, latestTag, updateDna } from "./update";
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT } from "../../contracts/dna-package";
import { DNA_REGISTRY } from "../domain/update";
import { oldUsesArgs } from "../domain/declaration-move";
import { DECLARATION_IMPORT, LAUNCHER_FILE } from "../domain/pin";
import { oldPlaceArgs } from "../domain/place-move";
import { PLACE_MARKERS } from "../../contracts/place";

const files = (pkg: string | null, more: Record<string, string> = {}): Files & { all: Record<string, string> } => {
  const all: Record<string, string> = { ...(pkg === null ? {} : { "package.json": pkg }), ...more };
  return { all, read: (p) => all[p] ?? null, write: (p, t) => { all[p] = t; }, remove: (p) => { delete all[p]; }, list: () => [] };
};
/** 옛 이름 쓰임을 세는 부름(옛 이름이 있는 동안) */
const GREP = oldUsesArgs() ? ["git", ...oldUsesArgs()!].join(" ") : null;
/** 옛 자리 길을 세는 부름(옛 자리 폴더가 있는 동안) */
const PLACE_GREP = oldPlaceArgs([]) ? ["git", ...oldPlaceArgs([])!].join(" ") : null;
const RUN = `node ${LAUNCHER_FILE}`;
const releases = (tags: string[]): Releases => ({ tags: async () => ({ ok: true, tags }) });
/** fail에 걸린 부름은 failCode로 끝난다(기본 2). 실제 셸처럼 출력 없는 실패의 out은 실패 글이다 */
const shell = (fail?: string, status = " M .github/workflows/dna.yml\n", outs: Record<string, string> = {}, failCode = 2) => {
  const calls: string[] = [];
  const s: Shell = { run: async (cmd, args) => {
    const line = [cmd, ...args].join(" "); calls.push(line);
    const failed = !!(fail && line.includes(fail));
    const out = line === "git status --porcelain" ? status : outs[line] ?? `${line} 출력`;
    return { ok: !failed, out: failed && !out ? `Command failed: ${line}` : out, code: failed ? failCode : 0 };
  } };
  return { s, calls };
};
const PKG = JSON.stringify({ devDependencies: { [DNA_PACKAGE]: `npm:${DNA_REGISTRY!.name}@0.3.3` } });

describe("dna 맞추기(update): 늘 최신 판으로 만든 파일을 맞춘다", () => {
  it("가장 새 판을 고른다(미리보기 태그·큰 판 가리지 않음)", () => {
    expect(latestTag(["v0.3.3", "v1.0.0", "v0.10.0", "v1.0.1-rc.1"])).toBe("v1.0.0");
    expect(latestTag(["main"])).toBeNull();
  });
  it("package.json에 건 dna 꾸러미를 최신 판으로 깔고, 최신 판으로 apply해 바뀐 것이 있으면 check까지 PR 본문에 싣는다", async () => {
    const { s, calls } = shell();
    const r = await updateDna({ files: files(PKG), releases: releases(["v0.3.3", "v0.4.0"]), shell: s });
    expect(calls).toEqual([
      // 옛 별칭만 건 자리는 선언이 가져오는 지금 이름을 같은 칸에 더한다(옛 별칭은 2026-12-31까지 그대로)
      `npm install --save-dev --save-exact ${DNA_PACKAGE}@npm:${DNA_REGISTRY!.name}@0.4.0 ${DECLARATION_IMPORT}@0.4.0 --prefer-online --ignore-scripts --no-audit --no-fund`,
      `${RUN} apply`,
      "git status --porcelain",
      `${RUN} check`,
      ...(GREP ? [GREP] : []),
      ...(PLACE_GREP ? [PLACE_GREP] : []),
    ]);
    expect(r).toMatchObject({ ok: true, changed: true, to: "v0.4.0", title: "dna v0.4.0로 맞추기" });
    expect(r.body).toContain("## check 맞아요");
  });
  it("선택 의존으로 건 자리는 깐 뒤 lock만 다시 써 lock 맨 위를 package.json과 맞춘다(npm --save-optional이 dependencies에도 적었다)", async () => {
    const { s, calls } = shell();
    const pkg = JSON.stringify({ optionalDependencies: { [DECLARATION_IMPORT]: "0.3.3" } });
    await updateDna({ files: files(pkg), releases: releases(["v0.4.0"]), shell: s });
    expect(calls.slice(0, 2)).toEqual([
      `npm install --save-optional --save-exact ${DECLARATION_IMPORT}@0.4.0 --prefer-online --ignore-scripts --no-audit --no-fund`,
      "npm install --package-lock-only --ignore-scripts --no-audit --no-fund",
    ]);
  });
  it.runIf(FORMER_PRODUCT)("옛 이름 선언은 깔기 전에 지금 이름으로 옮기고(확장자 그대로, 가져오기·문 이름도), 다시 돌리면 할 것이 없다", async () => {
    const decl = `import { defineDna } from "${DNA_PACKAGE}";\nimport type { X } from '@acme/${FORMER_PRODUCT}/frame';\nexport default defineDna({ project: { name: "p" } });\n`;
    const fs = files(PKG, { [`${FORMER_PRODUCT}.config.mts`]: decl });
    const r = await updateDna({ files: fs, releases: releases(["v0.4.0"]), shell: shell().s });
    expect(fs.all[`${FORMER_PRODUCT}.config.mts`]).toBeUndefined();
    expect(fs.all[`${PRODUCT}.config.mts`]).toBe(`import { defineConfig } from "${DECLARATION_IMPORT}";\nimport type { X } from '${DECLARATION_IMPORT}/frame';\nexport default defineConfig({ project: { name: "p" } });\n`);
    expect(r.body).toContain(`선언을 ${FORMER_PRODUCT}.config.mts에서 ${PRODUCT}.config.mts로 옮기고`);
    // 범위를 가리지 않고 끝 이름으로 고르니(남의 꾸러미일 수 있다) 고친 가져오기를 하나씩 보인다
    expect(r.body).toContain(`고친 가져오기: \`'${DNA_PACKAGE}' → '${DECLARATION_IMPORT}'\`, \`'@acme/${FORMER_PRODUCT}/frame' → '${DECLARATION_IMPORT}/frame'\``);
    const again = files(PKG, { [`${PRODUCT}.config.mts`]: fs.all[`${PRODUCT}.config.mts`]! });
    expect((await updateDna({ files: again, releases: releases(["v0.4.0"]), shell: shell().s })).body).not.toContain("선언을");
    expect(again.all).toEqual({ "package.json": PKG, [`${PRODUCT}.config.mts`]: fs.all[`${PRODUCT}.config.mts`] });
  });
  it.runIf(FORMER_PRODUCT)("옛 이름과 지금 이름 선언이 함께 있으면 둘 다 대며 멈추고 아무것도 깔지 않는다", async () => {
    const { s: sh, calls } = shell();
    const fs = files(PKG, { [`${PRODUCT}.config.ts`]: "a", [`${FORMER_PRODUCT}.config.ts`]: "b" });
    const r = await updateDna({ files: fs, releases: releases(["v0.4.0"]), shell: sh });
    expect(r).toMatchObject({ ok: false, changed: false, title: "선언을 지금 이름으로 옮기지 못했어요" });
    expect(r.body).toContain(`${PRODUCT}.config.ts·${FORMER_PRODUCT}.config.ts`);
    expect(calls).toEqual([]);
    expect(fs.all[`${FORMER_PRODUCT}.config.ts`]).toBe("b");
  });
  it.runIf(FORMER_PRODUCT)("본문에 손으로 쓴 옛 이름 쓰임을 파일마다 센 줄을 싣는다(없으면 0곳, 세지 못하면 그렇게)", async () => {
    const found = { [GREP!]: `release/public-tree.mjs:40:const p = "${FORMER_PRODUCT}.config.ts";\nrelease/public-tree.mjs:72:"${DNA_PACKAGE}"\nsrc/evals/phone.test.ts:5:import x from "${DNA_PACKAGE}/frame/eval";\n` };
    const r = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(undefined, undefined, found).s });
    expect(r.body).toContain(`옛 이름 가져오기 3곳(release/public-tree.mjs 2, src/evals/phone.test.ts 1): 2026-12-31까지 지금 이름(${DECLARATION_IMPORT}·${PRODUCT}.config.ts)으로 고쳐요`);
    const none = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("git grep", undefined, { [GREP!]: "" }, 1).s });
    expect(none.body).toContain("옛 이름 가져오기 0곳");
    const broken = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("git grep").s });
    expect(broken.body).toContain("옛 이름 가져오기를 세지 못했어요");
  });
  it.runIf(FORMER_PRODUCT)("선언을 옮긴 뒤 apply가 멈추면 손으로 쓴 옛 선언 가져오기를 센 줄을 실패 글 맨 앞에 싣는다(옮기지 않았으면 apply 출력만)", async () => {
    const found = { [GREP!]: `packages/policy/src/source.ts:3:import config from "../../../${FORMER_PRODUCT}.config";\n` };
    const r = await updateDna({ files: files(PKG, { [`${FORMER_PRODUCT}.config.ts`]: "export default {}" }), releases: releases(["v0.4.0"]), shell: shell(`${RUN} apply`, undefined, found).s });
    expect(r).toMatchObject({ ok: false, changed: false, title: "dna v0.4.0로 다시 세우지 못했어요" });
    expect(r.body.split("\n")[0]).toBe(`선언을 ${FORMER_PRODUCT}.config.ts에서 ${PRODUCT}.config.ts로 옮긴 뒤 apply가 멈췄어요. 손으로 쓴 옛 선언 가져오기가 남았으면 지금 이름으로 고쳐요.`);
    expect(r.body).toContain("옛 이름 가져오기 1곳(packages/policy/src/source.ts 1)");
    expect(r.body).toContain(`${RUN} apply 출력`);
    const stay = await updateDna({ files: files(PKG, { [`${PRODUCT}.config.ts`]: "export default {}" }), releases: releases(["v0.4.0"]), shell: shell(`${RUN} apply`, undefined, found).s });
    expect(stay.body).not.toContain("옛 이름 가져오기");
  });
  it.runIf(FORMER_PRODUCT)("옛 이름 셈은 확장자 없이 옛 선언을 가져오는 길도 센다(남의 이름 끝은 세지 않는다)", () => {
    const dir = mkdtempSync(join(tmpdir(), "old-uses-"));
    const file = join(dir, "a.ts");
    writeFileSync(file, [`import c from "../../../${FORMER_PRODUCT}.config";`, `import d from './${FORMER_PRODUCT}.config'`, `import e from "../my${FORMER_PRODUCT}.config";`, `import f from "../${FORMER_PRODUCT}.configs";`].join("\n"));
    const args = oldUsesArgs()!;
    const patterns = args.flatMap((a, k) => (a === "-e" ? ["-e", args[k + 1]!] : []));
    const hits = spawnSync("grep", ["-n", "-E", ...patterns, file], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => Number(l.split(":")[0]));
    expect(hits).toEqual([1, 2]);
  });
  it.runIf(FORMER_PRODUCT)("옛 이름 셈은 따옴표 안 꾸러미 이름을 가져오는 꼴과 의존성 칸 이름으로 쓸 때만 센다(데이터 속 같은 글은 세지 않는다)", () => {
    const dir = mkdtempSync(join(tmpdir(), "old-uses-"));
    const file = join(dir, "a.ts");
    writeFileSync(file, [
      `import { defineConfig } from "${DNA_PACKAGE}";`,
      `const m = await import('${DNA_PACKAGE}/frame');`,
      `const r = require("${DNA_PACKAGE}");`,
      `  "${DNA_PACKAGE}": "npm:x@1",`,
      `  actor: { project: "${DNA_PACKAGE}" },`,
      `const names = ["${DNA_PACKAGE}"];`,
    ].join("\n"));
    const args = oldUsesArgs()!;
    const patterns = args.flatMap((a, k) => (a === "-e" ? ["-e", args[k + 1]!] : []));
    const hits = spawnSync("grep", ["-n", "-E", ...patterns, file], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => Number(l.split(":")[0]));
    expect(hits).toEqual([1, 2, 3, 4]);
  });
  it.runIf(PLACE_MARKERS.length > 1)("옮기기 전 자리는 있는 옛 실행기로 apply하고, apply가 새 길을 세웠으면 check는 새 길로 돈다", async () => {
    const fs = files(PKG, { [PLACE_MARKERS[1]!]: "옛 실행기" });
    const calls: string[] = [];
    const s: Shell = { run: async (cmd, args) => { const line = [cmd, ...args].join(" "); calls.push(line); if (line.endsWith(" apply")) fs.all[PLACE_MARKERS[0]!] = "새 실행기"; return { ok: true, out: line === "git status --porcelain" ? " M x\n" : "" }; } };
    await updateDna({ files: fs, releases: releases(["v0.4.0"]), shell: s });
    expect(calls.filter((c) => c.startsWith("node "))).toEqual([`node ${PLACE_MARKERS[1]} apply`, `node ${PLACE_MARKERS[0]} check`]);
  });
  it.runIf(PLACE_GREP)("본문에 손으로 쓴 옛 자리 길을 파일마다 센 줄을 싣는다(없으면 0곳, 세지 못하면 그렇게)", async () => {
    const found = { [PLACE_GREP!]: `scripts/ci.sh:3:node ${PLACE_MARKERS[1]} check\nscripts/ci.sh:9:node ${PLACE_MARKERS[1]} apply\nMakefile:2:\tnode .dna/agent.mjs boot\n` };
    const r = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(undefined, undefined, found).s });
    expect(r.body).toContain("옛 자리 길 3곳(Makefile 1, scripts/ci.sh 2): 2026-12-31까지 지금 길(.neuron/ 아래 같은 길, 실행기는 .neuron/neuron.mjs)로 고쳐요. 그날 옛 길 넘기기를 걷어요");
    const none = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("git grep", undefined, { [PLACE_GREP!]: "", ...(GREP ? { [GREP]: "" } : {}) }, 1).s });
    expect(none.body).toContain("옛 자리 길 0곳");
    const broken = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("git grep").s });
    expect(broken.body).toContain("옛 자리 길을 세지 못했어요");
  });
  it("Node가 아닌 자리는 npm 없이 apply만, 바뀐 것이 없으면 PR을 열지 않는다", async () => {
    const { s, calls } = shell(undefined, "");
    const r = await updateDna({ files: files(null), releases: releases(["v0.4.0"]), shell: s });
    expect(calls).toEqual([`${RUN} apply`, "git status --porcelain"]);
    expect(r).toMatchObject({ ok: true, changed: false, title: "dna v0.4.0와 맞아요" });
  });
  it("check가 어긋나도 PR은 열고 본문에 알린다", async () => {
    const r = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(`${RUN} check`).s });
    expect(r).toMatchObject({ ok: true, changed: true });
    expect(r.body).toContain("어긋났어요");
  });
  it("깔기·apply·태그 읽기가 실패하면 분명히 실패한다", async () => {
    expect(await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("npm install").s })).toMatchObject({ ok: false, title: "dna v0.4.0를 깔지 못했어요" });
    expect((await updateDna({ files: files(null), releases: releases(["v0.4.0"]), shell: shell(`${RUN} apply`).s })).title).toMatch(/다시 세우지 못했어요/);
    expect(await updateDna({ files: files(PKG), releases: { tags: async () => ({ ok: false, error: "인증 없음" }) }, shell: shell().s })).toMatchObject({ ok: false, changed: false, title: "인증 없음" });
  });
  it("apply·check 출력이 길어도 PR 본문은 GitHub 상한(65536자) 안이고, 줄인 곳을 적고, 실행 기록엔 전체를 찍는다", async () => {
    // 2026-11-14 한 소비 저장소: 본문이 상한을 넘어 "Body is too long"으로 새 판 PR이 5번 안 열렸다
    const many = (word: string, n: number) => Array.from({ length: n }, (_, k) => `${word} ${k} ${"가".repeat(40)}`).join("\n");
    const outs = { [`${RUN} apply`]: many("썼어요", 3000), [`${RUN} check`]: `${many("어긋남", 2000)}\n마지막 줄` };
    const r = await updateDna({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(undefined, undefined, outs).s });
    expect(r.log.length).toBeGreaterThan(65536);
    expect(r.body.length).toBeLessThanOrEqual(BODY_LIMIT);
    expect(r.body).toContain("## check 맞아요");
    expect(r.body).toContain("만든 파일은 손으로 고치지 않아요");
    expect(r.body).toMatch(/가운데 \d+줄을 줄였어요/);
    expect(r.body).toContain("썼어요 0 ");
    expect(r.body).toContain("마지막 줄");
    expect(r.log).toContain("썼어요 2999 ");
  });
  it("짧은 출력은 그대로 두고 남은 몫을 긴 출력에 준다, 상한 안이면 본문과 기록이 같다", () => {
    const short = fitBody(["# 머리", { out: "짧아요" }, { out: "x\n".repeat(10) }], 1000);
    expect(short.body).toBe(short.log);
    const r = fitBody(["# 머리", { out: "짧아요" }, { out: "긴 줄\n".repeat(500) }], 600);
    expect(r.body.length).toBeLessThanOrEqual(600);
    expect(r.body).toContain("짧아요");
    expect(r.body).toMatch(/가운데 \d+줄을 줄였어요/);
  });
  it("줄바꿈 없는 한 줄도 글자로 잘라 상한을 지킨다", () => {
    const c = clip("a".repeat(5000), 400);
    expect(c.length).toBeLessThanOrEqual(400);
    expect(c.startsWith("a")).toBe(true);
    expect(c.endsWith("a")).toBe(true);
  });
});
