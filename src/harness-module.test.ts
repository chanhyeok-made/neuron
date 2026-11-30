/** 바깥 하네스 모듈 계약(harness-module.ts): 받을 때 판정이 딱 갈리는 것만 멈추고, 맞으면 조립의 하네스 표 뒤에 붙는다(조정 대화 6480ba3499862d705631 차례 15)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:code.ports-adapters@1
 */
import { describe, expect, it } from "vitest";
import { assembly } from "./assembly";
import * as door from "./frame";
import { isModulePointer } from "./contracts/org-shape";
import { HARNESS_MODULE_CONTRACT, type HarnessModule, type HarnessParts, withHarnessModules } from "./harness-module";

/** 글의 예 모듈(다른 조직 세우기 시험이 저장소에 두는 그 파일): 글로 둔 .mjs라 타입 없이 가져와 계약 타입으로 본다 */
const EXAMPLE: string = "../docs/examples/harness-module.mjs";
const example = ((await import(EXAMPLE)) as { default: HarnessModule<typeof door> }).default;
type Parts = HarnessParts & { agents: NonNullable<HarnessParts["agents"]> };
const toy = (): Parts => example.of(door) as Parts;
/** 예 모듈의 몫을 조금 바꾼 모듈 */
const mod = (change: (p: Parts) => unknown = (p) => p, contract = HARNESS_MODULE_CONTRACT) => ({ from: "./harness/toy.mjs", value: { contract, of: () => change(toy()) } });
const join = (...m: ReturnType<typeof mod>[]) => withHarnessModules(assembly(), m, door);
const error = (r: ReturnType<typeof join>) => (r.ok ? "" : r.error);

describe("바깥 하네스 모듈 끼우기", () => {
  it("예 모듈(docs/examples)은 계약에 맞고, 조립의 하네스 표 뒤에 probe·script·어댑터가 붙는다(있던 것은 그대로)", () => {
    const before = assembly().harnesses;
    const r = join(mod());
    if (!r.ok) throw new Error(r.error);
    const hs = r.assembly.harnesses;
    expect(hs.scripts.map((s) => s.harness.id)).toEqual([...before.scripts.map((s) => s.harness.id), "toy"]);
    expect(hs.probes.at(-1)?.id).toBe("toy");
    expect(hs.agents.toy?.serves).toEqual(["toy"]);
    for (const k of Object.keys(before.agents)) expect(hs.agents[k]).toBe(before.agents[k]);
    expect(assembly().harnesses).toBe(before);
  });
  it("모듈이 없으면 조립 그대로", () => {
    const r = withHarnessModules(assembly(), [], door);
    expect(r.ok && r.assembly).toBe(assembly());
  });
  it("계약 판이 다르면 두 판을 말하고 멈춘다", () => {
    expect(error(join(mod(undefined, HARNESS_MODULE_CONTRACT + 1)))).toContain(`판 ${HARNESS_MODULE_CONTRACT + 1}에 맞춰 지었는데 이 꾸러미는 판 ${HARNESS_MODULE_CONTRACT}`);
  });
  it("기본 내보내기·몫의 모양이 틀리면 가리킴과 함께 멈춘다", () => {
    expect(error(withHarnessModules(assembly(), [{ from: "./x.mjs", value: undefined }], door))).toContain("./x.mjs: 기본 내보내기가 { contract, of(door) }");
    expect(error(join(mod(() => ({ probe: {} }))))).toContain("probe가 HarnessProbe 모양이 아니에요");
    expect(error(join(mod((p) => ({ ...p, script: { ...p.script, runtime: 1 } }))))).toContain("script가 HarnessScript 모양이 아니에요");
    expect(error(join(mod(() => { throw new Error("펑"); })))).toContain("of(door)가 멈췄어요(펑)");
  });
  it("있는 하네스 id·어댑터 id는 덮어쓰지 않는다", () => {
    const id = assembly().harnesses.scripts[0]!.harness.id;
    expect(error(join(mod((p) => ({ ...p, probe: { ...p.probe, id }, script: { ...p.script, harness: { ...p.script.harness, id }, conf: { [id]: {} } } }))))).toContain(`하네스 id ${id}가 이미 있어요`);
    const agent = Object.keys(assembly().harnesses.agents)[0]!;
    expect(error(join(mod((p) => ({ ...p, agents: { ...p.agents, [agent]: p.agents.toy } }))))).toContain(`어댑터 id ${agent}가 이미 있어요`);
    expect(error(join(mod(), mod()))).toContain("하네스 id toy가 이미 있어요");
  });
  it("입구에 실을 함수: 이름 없는 모양과, 다른 함수가 같은 이름이면 멈추고, 같은 함수를 같이 싣는 것은 된다", () => {
    expect(error(join(mod((p) => ({ ...p, script: { ...p.script, functions: [(x: number) => x] } }))))).toContain("이름 있는 function 모양이어야 해요");
    const clashing = assembly().harnesses.scripts.flatMap((s) => s.functions)[0]!;
    const fake = new Function(`return function ${clashing.name}() { return 1; }`)() as typeof clashing;
    expect(error(join(mod((p) => ({ ...p, script: { ...p.script, functions: [fake] } }))))).toContain(`함수 이름이 다른 하네스와 겹쳐요(${clashing.name})`);
    expect(join(mod((p) => ({ ...p, script: { ...p.script, functions: [clashing] } }))).ok).toBe(true);
  });
  it("입구 설정에는 제 id 칸 하나만, 그 하네스를 섬기는 어댑터가 있어야 한다", () => {
    expect(error(join(mod((p) => ({ ...p, script: { ...p.script, conf: { ...p.script.conf, files: [] } } }))))).toContain("하네스 id 칸(toy) 하나만 둬요: files");
    expect(error(join(mod((p) => ({ ...p, agents: {} }))))).toContain("하네스 toy를 섬기는 어댑터가 없어요");
  });
});

describe("조직 값 harnesses의 가리킴 모양", () => {
  it("저장소 뿌리에서의 상대 경로나 꾸러미 이름만 받는다", () => {
    for (const ok of ["./harness/toy.mjs", "../shared/h.mjs", "acme-harness", "@acme/harness", "@acme/harness/toy"]) expect(isModulePointer(ok), ok).toBe(true);
    for (const bad of ["/abs/h.mjs", "file:///h.mjs", "https://x/h.mjs", "node:fs", "", "C:\\h.mjs"]) expect(isModulePointer(bad), bad).toBe(false);
  });
});
