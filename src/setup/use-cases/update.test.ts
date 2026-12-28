// @intent rule:neuron.fix-generator@1
import { describe, expect, it } from "vitest";
import type { Files, Releases, Shell } from "../ports";
import { BODY_LIMIT, clip, fitBody, latestTag, updateNeuron } from "./update";
import { PRODUCT } from "../../contracts/neuron-package";
import { DECLARATION_IMPORT, LAUNCH_PACKAGE, LAUNCHER_FILE } from "../domain/pin";

const files = (pkg: string | null, more: Record<string, string> = {}): Files & { all: Record<string, string> } => {
  const all: Record<string, string> = { ...(pkg === null ? {} : { "package.json": pkg }), ...more };
  return { all, read: (p) => all[p] ?? null, write: (p, t) => { all[p] = t; }, remove: (p) => { delete all[p]; }, list: () => [] };
};
const RUN = `node ${LAUNCHER_FILE}`;
const releases = (tags: string[]): Releases => ({ tags: async () => ({ ok: true, tags }) });
/** fail에 걸린 부름은 2로 끝난다. 실제 셸처럼 출력 없는 실패의 out은 실패 글이다 */
const shell = (fail?: string, status = " M .github/workflows/dna.yml\n", outs: Record<string, string> = {}) => {
  const calls: string[] = [];
  const s: Shell = { run: async (cmd, args) => {
    const line = [cmd, ...args].join(" "); calls.push(line);
    const failed = !!(fail && line.includes(fail));
    const out = line === "git status --porcelain" ? status : outs[line] ?? `${line} 출력`;
    return { ok: !failed, out: failed && !out ? `Command failed: ${line}` : out, code: failed ? 2 : 0 };
  } };
  return { s, calls };
};
/** 0.4.0을 거는 인자: 받는 꾸러미와 이름이 다르면 별칭 */
const INSTALL = `${DECLARATION_IMPORT}@${LAUNCH_PACKAGE === DECLARATION_IMPORT ? "" : `npm:${LAUNCH_PACKAGE}@`}0.4.0`;
const PKG = JSON.stringify({ devDependencies: { [DECLARATION_IMPORT]: "0.3.3" } });

describe("dna 맞추기(update): 늘 최신 판으로 만든 파일을 맞춘다", () => {
  it("가장 새 판을 고른다(미리보기 태그·큰 판 가리지 않음)", () => {
    expect(latestTag(["v0.3.3", "v1.0.0", "v0.10.0", "v1.0.1-rc.1"])).toBe("v1.0.0");
    expect(latestTag(["main"])).toBeNull();
  });
  it("package.json에 건 dna 꾸러미를 최신 판으로 깔고, 최신 판으로 apply해 바뀐 것이 있으면 check까지 PR 본문에 싣는다", async () => {
    const { s, calls } = shell();
    const r = await updateNeuron({ files: files(PKG), releases: releases(["v0.3.3", "v0.4.0"]), shell: s });
    expect(calls).toEqual([
      `npm install --save-dev --save-exact ${INSTALL} --prefer-online --ignore-scripts --no-audit --no-fund`,
      `${RUN} apply`,
      "git status --porcelain",
      `${RUN} check`,
    ]);
    expect(r).toMatchObject({ ok: true, changed: true, to: "v0.4.0", title: "neuron v0.4.0로 맞추기" });
    expect(r.body).toContain("## check 맞아요");
  });
  it("선택 의존으로 건 자리는 깐 뒤 lock만 다시 써 lock 맨 위를 package.json과 맞춘다(npm --save-optional이 dependencies에도 적었다)", async () => {
    const { s, calls } = shell();
    const pkg = JSON.stringify({ optionalDependencies: { [DECLARATION_IMPORT]: "0.3.3" } });
    await updateNeuron({ files: files(pkg), releases: releases(["v0.4.0"]), shell: s });
    expect(calls.slice(0, 2)).toEqual([
      `npm install --save-optional --save-exact ${INSTALL} --prefer-online --ignore-scripts --no-audit --no-fund`,
      "npm install --package-lock-only --ignore-scripts --no-audit --no-fund",
    ]);
  });
  it("범위를 바꾼 판이면 깔기 전에 선언의 가져오기를 지금 이름으로 고치고(남의 꾸러미일 수 있어 하나씩 보인다), 다시 돌리면 할 것이 없다", async () => {
    const decl = `import { defineConfig } from "@acme/${PRODUCT}";\nimport type { X } from '@acme/${PRODUCT}/frame';\nimport y from "@acme/${PRODUCT}-core";\nexport default defineConfig({ project: { name: "p" } });\n`;
    const fs = files(PKG, { [`${PRODUCT}.config.mts`]: decl });
    const r = await updateNeuron({ files: fs, releases: releases(["v0.4.0"]), shell: shell().s });
    const now = fs.all[`${PRODUCT}.config.mts`]!;
    expect(now).toBe(`import { defineConfig } from "${DECLARATION_IMPORT}";\nimport type { X } from '${DECLARATION_IMPORT}/frame';\nimport y from "@acme/${PRODUCT}-core";\nexport default defineConfig({ project: { name: "p" } });\n`);
    expect(r.body).toContain(`고친 가져오기: \`'@acme/${PRODUCT}' → '${DECLARATION_IMPORT}'\`, \`'@acme/${PRODUCT}/frame' → '${DECLARATION_IMPORT}/frame'\``);
    const again = files(PKG, { [`${PRODUCT}.config.mts`]: now });
    expect((await updateNeuron({ files: again, releases: releases(["v0.4.0"]), shell: shell().s })).body).not.toContain("고친 가져오기");
    expect(again.all).toEqual({ "package.json": PKG, [`${PRODUCT}.config.mts`]: now });
  });
  it("선언이 둘이면 둘 다 대며 멈추고 아무것도 깔지 않는다", async () => {
    const { s: sh, calls } = shell();
    const r = await updateNeuron({ files: files(PKG, { [`${PRODUCT}.config.ts`]: "a", [`${PRODUCT}.config.mts`]: "b" }), releases: releases(["v0.4.0"]), shell: sh });
    expect(r).toMatchObject({ ok: false, changed: false, title: "선언의 가져오기를 맞추지 못했어요" });
    expect(r.body).toContain(`${PRODUCT}.config.ts·${PRODUCT}.config.mts`);
    expect(calls).toEqual([]);
  });
  it("Node가 아닌 자리는 npm 없이 apply만, 바뀐 것이 없으면 PR을 열지 않는다", async () => {
    const { s, calls } = shell(undefined, "");
    const r = await updateNeuron({ files: files(null), releases: releases(["v0.4.0"]), shell: s });
    expect(calls).toEqual([`${RUN} apply`, "git status --porcelain"]);
    expect(r).toMatchObject({ ok: true, changed: false, title: "neuron v0.4.0와 맞아요" });
  });
  it("check가 어긋나도 PR은 열고 본문에 알린다", async () => {
    const r = await updateNeuron({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(`${RUN} check`).s });
    expect(r).toMatchObject({ ok: true, changed: true });
    expect(r.body).toContain("어긋났어요");
  });
  it("깔기·apply·태그 읽기가 실패하면 분명히 실패한다", async () => {
    expect(await updateNeuron({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell("npm install").s })).toMatchObject({ ok: false, title: "neuron v0.4.0를 깔지 못했어요" });
    expect((await updateNeuron({ files: files(null), releases: releases(["v0.4.0"]), shell: shell(`${RUN} apply`).s })).title).toMatch(/다시 세우지 못했어요/);
    expect(await updateNeuron({ files: files(PKG), releases: { tags: async () => ({ ok: false, error: "인증 없음" }) }, shell: shell().s })).toMatchObject({ ok: false, changed: false, title: "인증 없음" });
  });
  it("apply·check 출력이 길어도 PR 본문은 GitHub 상한(65536자) 안이고, 줄인 곳을 적고, 실행 기록엔 전체를 찍는다", async () => {
    // 2026-11-14 한 소비 저장소: 본문이 상한을 넘어 "Body is too long"으로 새 판 PR이 5번 안 열렸다
    const many = (word: string, n: number) => Array.from({ length: n }, (_, k) => `${word} ${k} ${"가".repeat(40)}`).join("\n");
    const outs = { [`${RUN} apply`]: many("썼어요", 3000), [`${RUN} check`]: `${many("어긋남", 2000)}\n마지막 줄` };
    const r = await updateNeuron({ files: files(PKG), releases: releases(["v0.4.0"]), shell: shell(undefined, undefined, outs).s });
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
