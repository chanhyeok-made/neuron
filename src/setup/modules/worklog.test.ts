/** 작업 기록 모듈(worklog.ts)의 원천 종류와 상관없는 몫: 할 일 줄의 정본, 작업 기록 도구가 없는 원천. 작업 기록 구현을 끼워 보는 몫은 그 구현 시험 파일 @intent rule:neuron.worklog-bundle@1 */
import { describe, expect, it } from "vitest";
import { HOOKS_LAYER } from "../domain/judges";
import { compose } from "../compose";
import { workToolOf, worklogModule } from "./worklog";
import type { NeuronConfig } from "../domain/config";
import { EXAMPLE_SOURCES } from "../../__fixtures__/example-assembly";
import { memorySource } from "../adapters/memory-source";
import { projectFromParts, withProjectParts } from "../domain/project-pack";
import { PART_SCHEMAS } from "../domain/source-schema";
import { setWorklogTasks } from "../use-cases/worklog-tasks";

/** 이 판에 깐 작업 기록 구현 모두: 작업 기록 도구가 없는 원천에는 그 어느 것의 이름도 실리지 않는다 */
const TOOLS = Object.values(EXAMPLE_SOURCES.kinds).flatMap((k) => (k.worklog ? [k.worklog] : []));

describe("할 일 줄의 정본은 프로젝트 DB의 작업 기록 행", () => {
  it("worklog tasks off가 작업 기록 행에 적고, 프로젝트 팩이 worklog.tasks로 읽어 선언보다 이긴다", async () => {
    const s = memorySource();
    expect((await setWorklogTasks(s, false)).ok).toBe(false);
    const w = await s.provision(PART_SCHEMAS.worklog, "x", "worklog");
    if (!w.ok) throw new Error(w.error);
    const before = await s.parts();
    expect(before.ok && projectFromParts(before.parts).worklog?.tasks).toBeUndefined();
    const r = await setWorklogTasks(s, false);
    expect(r.ok && r.say).toContain("껐어요");
    const after = await s.parts();
    if (!after.ok) throw new Error(after.error);
    const found = projectFromParts(after.parts);
    expect(found.worklog).toMatchObject({ docs: { id: w.ref }, tasks: false });
    const declared = { project: { name: "x" }, intent: { source: {}, dir: "d", docs: [] }, worklog: { calendar: { name: "c", id: "c" }, tasks: true } } as unknown as NeuronConfig;
    const { config, stale } = withProjectParts(declared, found);
    expect(config.worklog?.tasks).toBe(false);
    expect(stale).toContain("worklog.tasks");
  });
});

describe("작업 문서를 쓰는 도구가 없는 원천(파일 원천, SourceKind.workTool 없음)", () => {
  const file = { project: { name: "x" }, intent: { source: { kind: "file", origin: "/tmp/acme" }, dir: ".dna/intents", docs: [], home: "h", space: "s" } } as unknown as NeuronConfig;
  const withPart: NeuronConfig = { ...file, worklog: { docs: { name: "x 작업 기록", id: "docs-1" }, tasks: false } };
  const facts = { remote: {}, files: {}, secrets: {}, spaces: {} } as never;
  it("작업 기록 자리가 있어도 원천 구현의 훅 묶음·작업 기록 키·도구를 바라지 않고, 한 일을 남길 곳만 한 절로 알린다", () => {
    expect(worklogModule.wants!(withPart)).toEqual({});
    expect(worklogModule.requires!(withPart)).toEqual([]);
    const c = worklogModule.contribute(withPart, facts);
    expect(c.needs).toEqual([]);
    expect(c.edits).toEqual([]);
    expect(c.setup!.hooks ?? []).toEqual([]);
    expect(c.setup!.sections!.map((s) => s.title)).toEqual(["작업 기록"]);
    // 묶음 아래에 neuron 명령으로 남기라고 한다(PR 본문으로 돌리지 않는다)
    expect(c.setup!.sections![0]!.body).toContain("docs-1");
    expect(c.setup!.sections![0]!.body).toMatch(/worklog new[\s\S]*worklog note[\s\S]*--done/);
    expect(c.setup!.sections![0]!.body).not.toContain("PR 본문");
    expect(TOOLS.length).toBeGreaterThan(0);
    for (const t of TOOLS) for (const name of [t.packDir, t.keyEnv, t.say.pack]) expect(JSON.stringify(c)).not.toContain(name);
  });
  it("작업 기록 자리가 없으면 작업 문서 신호(원천 구현의 묶음)도 달지 않는다", () => {
    expect(worklogModule.enabled(file)).toBe(false);
  });
  it("모든 모듈을 묶어도(compose) 원천 구현의 키·묶음·작업 기록 판정이 없고, 4층 판정에 빠진 훅이 없다", () => {
    const all = { docs: {}, docErrors: {}, files: {}, listed: {}, bundled: {}, bundledListed: {}, remote: {}, secrets: {}, tools: [], spaces: {} } as never;
    const out = compose(withPart, all);
    for (const t of TOOLS) {
      expect(out.secrets).not.toContain(t.keyEnv);
      expect(out.needs.map((n) => n.say).join("\n")).not.toContain(t.keyEnv);
      expect(out.edits.map((e) => e.path).filter((p) => p.startsWith(`${t.packDir}/`))).toEqual([]);
    }
    const made = { pathRules: out.setup.pathRules.length, workTool: !!workToolOf(withPart), phone: true };
    expect(made.workTool).toBe(false);
    const need = HOOKS_LAYER.requires({ config: withPart, made, hooks: out.setup.hooks });
    expect(need.map((n) => n.judge)).not.toContain("worklog");
    expect(HOOKS_LAYER.compare(need, out.setup.hooks, []).filter((f) => f.level === "error")).toEqual([]);
  });
});
