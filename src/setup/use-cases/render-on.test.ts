/** 서버 그리기: 서버가 자기 항목으로 그린 것이 자리가 neuron 길로 그린 것과 같고, 판·조직 값이 다르거나 못 읽은 문서가 있으면 그리지 않는다 @intent principle:code.one-implementation@1 principle:data.fail-loudly@1 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { RenderRequest } from "../../contracts/render";
import { renderRequestIn } from "../../contracts/render";
import type { NeuronConfig } from "../domain/config";
import type { NeuronModule } from "../domain/module";
import type { ItemOut } from "../domain/neuron-rows";
import type { DocSource, Ports } from "../ports";
import { orgPrint, renderDiffServer, renderOn } from "./render-on";

const source = { origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" };
// 문서 d1의 글과 꾸러미 파일 b.txt를 out.md로 그리는 모듈 하나(하네스 없음)
const mod = {
  id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["d1"] }], bundled: ["b.txt"] }),
  contribute: (_c: NeuronConfig, f: { docs: Record<string, { body: string }>; bundled: Record<string, string | null> }) => ({ edits: [{ path: "out.md", by: "x", what: "그림", next: () => `${f.docs["d1"]!.body}\n${f.bundled["b.txt"]}` }] }),
} as unknown as NeuronModule;
const draw = { modules: [mod], agents: {} };
const bundled = { read: (p: string) => (p === "package.json" ? JSON.stringify({ version: "9.9.9" }) : p === "b.txt" ? "꾸러미" : null), list: () => [] };
const head = (id: string, body: string): ItemOut => ({ id, kind: "doc", line: "제목", body: { revision: 1, body } });
const ORG = { name: "o" };
const sha256Hex = (t: string) => createHash("sha256").update(t).digest("hex");
const place = (items: ItemOut[]) => ({ items, links: [], bundled, version: "9.9.9", org: orgPrint(ORG, sha256Hex), tools: [], hash: sha256Hex, draw });
const ports = (d: DocSource) => ({ files: { read: () => null, list: () => [] }, bundled, docs: () => d, remote: { get: async () => null }, secrets: () => true }) as unknown as Ports;
const doc = (body: string): DocSource => ({ read: async () => ({ ok: true, body, revision: 1 }) });
// 자리 쪽이 보낸 요청을 JSON으로 한 번 오가게 해(HTTP처럼) 경계 검사를 지나 서버 그리기에 넘긴다
const via = (items: ItemOut[]) => async (req: RenderRequest) => {
  const v = renderRequestIn(JSON.parse(JSON.stringify(req)));
  if (typeof v === "string") throw new Error(v);
  return JSON.parse(JSON.stringify(renderOn(v, place(items))));
};

describe("renderOn", () => {
  it("서버가 자기 항목으로 그린 것이 지금 원천으로 그린 것과 같으면 다름 0이고, 문서·꾸러미 파일은 서버가 채운다", async () => {
    const r = await renderDiffServer({} as NeuronConfig, ports(doc("a\nb")), orgPrint(ORG, sha256Hex), via([head("d1", "a\nb")]), [], draw);
    expect(r).toMatchObject({ ok: true, differ: [], onlyNow: [], onlyNeuron: [], judgeDiffer: [] });
    expect(r.ok && r.same === r.files && r.files > 0 && /^[0-9a-f]{64}$/.test(String((r as { id?: string }).id))).toBe(true);
  });
  it("neuron 항목 글이 다르면 그 글을 싣는 파일이 다름으로 나온다", async () => {
    expect(await renderDiffServer({} as NeuronConfig, ports(doc("a\nb")), orgPrint(ORG, sha256Hex), via([head("d1", "a\nc")]), [], draw)).toMatchObject({ ok: true, differ: [{ path: "out.md", first: { now: "b", neuron: "c" } }] });
  });
  it("같은 입력이면 같은 판 id다(저장하지 않고 내용에서 계산한다)", () => {
    const req = { version: "9.9.9", org: orgPrint(ORG, sha256Hex), config: {}, facts: { files: {}, remote: {}, secrets: {} } };
    const a = renderOn(req, place([head("d1", "a")])), b = renderOn(req, place([head("d1", "a")])), c = renderOn(req, place([head("d1", "z")]));
    expect(a.ok && b.ok && c.ok && a.id === b.id && a.id !== c.id).toBe(true);
  });
  it("꾸러미 판이나 조직 값 지문이 다르면 그리지 않는다(skipped)", () => {
    const req = { version: "9.9.8", org: orgPrint(ORG, sha256Hex), config: {}, facts: {} };
    expect(renderOn(req, place([]))).toEqual({ ok: false, skipped: "version", mine: "9.9.9", yours: "9.9.8" });
    expect(renderOn({ ...req, version: "9.9.9", org: orgPrint({ name: "p" }, sha256Hex) }, place([]))).toMatchObject({ ok: false, skipped: "org" });
  });
  it("서버가 못 읽은 문서가 있으면 그리지 않고 그 목록을 준다(자리 쪽은 neuron 못 읽음으로 받는다)", async () => {
    const r = await renderDiffServer({} as NeuronConfig, ports(doc("a")), orgPrint(ORG, sha256Hex), via([]), [], draw);
    expect(r).toMatchObject({ ok: false, unreadNow: [] });
    expect(!r.ok && "unreadNeuron" in r && r.unreadNeuron.join()).toContain("d1");
  });
  it("자리가 서버가 채우는 칸(문서 등)을 보내면 경계에서 막는다", () => {
    expect(renderRequestIn({ version: "1", org: orgPrint(ORG, sha256Hex), config: {}, facts: { docs: {} } })).toContain("docs");
  });
});
