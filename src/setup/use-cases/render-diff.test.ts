/** 새 그리기 나란히: 같은 선언을 두 원천으로 그려 파일마다 견준다. 못 읽은 쪽이 있으면 견주지 않는다 @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "../domain/config";
import type { NeuronModule } from "../domain/module";
import type { DocSource, Ports } from "../ports";
import { lineDiff, renderDiff } from "./render-diff";

const source = { origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" };
// 문서 d1을 읽어 out.md로 그리는 모듈 하나(하네스 없음)
const mod = {
  id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["d1"], owns: ["d1"] }] }),
  contribute: (_c: NeuronConfig, f: { docs: Record<string, { body: string }> }) => ({ edits: [{ path: "out.md", by: "x", what: "그림", next: () => f.docs["d1"]!.body }] }),
} as unknown as NeuronModule;
const draw = { modules: [mod], agents: {} };
const ports = (d: DocSource) => ({ files: { read: () => null, list: () => [] }, docs: () => d, remote: { get: async () => null }, secrets: () => true }) as unknown as Ports;
const doc = (body: string): DocSource => ({ read: async () => ({ ok: true, body, revision: 1 }) });
const run = (now: DocSource, neuron: DocSource) => renderDiff({} as NeuronConfig, ports(now), neuron, [], draw);

describe("renderDiff", () => {
  it("같은 문서면 그린 파일이 같다", async () => {
    const r = await run(doc("a\nb"), doc("a\nb"));
    // 그린 파일(모듈의 것과 compose가 늘 더하는 것)이 모두 같고, 견준 파일이 0이 아니다
    expect(r).toMatchObject({ ok: true, differ: [], onlyNow: [], onlyNeuron: [], judgeDiffer: [] });
    expect(r.ok && r.same === r.files && r.files > 0).toBe(true);
  });
  it("원천 글이 다르면 그 글을 싣는 파일이 다름으로 나온다", async () => {
    expect(await run(doc("a\nb"), doc("a\nc"))).toMatchObject({ ok: true, differ: [{ path: "out.md", onlyNow: 1, onlyNeuron: 1, first: { now: "b", neuron: "c" } }] });
  });
  it("파일이 같아도 막는 판정의 훅이 다르면 판정 다름으로 나온다(고르지 않은 하네스에 실릴 훅)", async () => {
    // 문서 글이 "on"일 때만 memory 판정 훅을 내는 모듈(파일은 내지 않는다, 하네스 없음)
    const judged = {
      id: "j", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["d1"], owns: ["d1"] }] }),
      contribute: (_c: NeuronConfig, f: { docs: Record<string, { body: string }> }) => ({ setup: { hooks: f.docs["d1"]!.body === "on" ? [{ by: "j", judge: "memory", event: "session-start", run: "m.mjs" }] : [] } }),
    } as unknown as NeuronModule;
    const r = await renderDiff({} as NeuronConfig, ports(doc("on")), doc("off"), [], { modules: [judged], agents: {} });
    expect(r).toMatchObject({ ok: true, differ: [], judges: 7, judgeDiffer: [{ judge: "memory", onlyNow: ["session-start m.mjs"], onlyNeuron: [] }] });
  });
  it("키 사실(키가 가리키는 공간)은 두 길 모두 지금 원천 키에서 온다: 문서가 같으면 그 사실을 싣는 파일도 같다", async () => {
    // 키가 가리키는 공간을 그리는 모듈(선언 없는 자리의 제품 공간 줄과 같은 꼴)
    const spaced = {
      id: "s", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["d1"] }] }),
      contribute: (_c: NeuronConfig, f: { keySpaces?: Record<string, string> }) => ({ edits: [{ path: "space.md", by: "s", what: "공간", next: () => `공간 ${f.keySpaces?.["K"] ?? "모름"}` }] }),
    } as unknown as NeuronModule;
    const now: DocSource = { ...doc("a"), whoami: async () => ({ ok: true, key: { home: { id: "sp1" } } }) } as unknown as DocSource;
    const r = await renderDiff({} as NeuronConfig, ports(now), doc("a"), [], { modules: [spaced], agents: {} });
    expect(r).toMatchObject({ ok: true, differ: [], onlyNow: [], onlyNeuron: [] });
  });
  it("neuron이 못 읽은 문서가 있으면 견주지 않고 그 목록을 준다(빈 견줌을 같음으로 세지 않는다)", async () => {
    const r = await run(doc("a"), { read: async () => ({ ok: false, error: "neuron에 d1 문서가 없어요(들이지 않은 문서)" }) });
    expect(r).toMatchObject({ ok: false, unreadNow: [] });
    expect(!r.ok && r.unreadNeuron.join()).toContain("d1");
  });
});

describe("lineDiff", () => {
  it("한쪽에만 있는 줄 수와 처음 다른 줄", () => {
    expect(lineDiff("a", "x\ny\nz", "x\nq\nz\nw")).toEqual({ path: "a", onlyNow: 1, onlyNeuron: 2, first: { now: "y", neuron: "q" } });
  });
});
