/**
 * 서버 그리기(걸음 2 ②): 파일 하나 꼴의 HTTP 문(POST /v1/renders)으로 서버가 그린 것이, 자리가 같은 서버 항목을 neuron 원천 어댑터로 읽어 그린 것과 같다.
 * 그리고 이 꾸러미의 입구를 열어 그리기를 달 수 있다(묶음 없이 도는 꼴)
 * @intent principle:code.one-implementation@1 principle:code.side-by-side@1
 */
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { doorAt, PACKAGE_ROOT } from "../../src/door";
import { neuronGet, neuronRender, neuronSource } from "../../src/setup/adapters/neuron-source";
import type { NeuronConfig } from "../../src/setup/domain/config";
import type { NeuronModule } from "../../src/setup/domain/module";
import type { DocSource, Ports } from "../../src/setup/ports";
import { renderDiff } from "../../src/setup/use-cases/render-diff";
import { orgPrint, renderDiffServer, renderOn } from "../../src/setup/use-cases/render-on";
import { openFile } from "./file";
import { fillDraw, NO_BUNDLE } from "./fill";
import type { Renderer } from "./http";

const KEY = "local-file-key-0123456789abcdefghijkl";
const hdr = { authorization: `Bearer ${KEY}`, "content-type": "application/json" };
const source = { origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" };
// 문서 d1(데이터베이스 아님)의 제목·글을 그리는 모듈 하나(하네스 없음)
const mod = {
  id: "x", enabled: () => true, wants: () => ({ docs: [{ source, ids: ["d1"] }] }),
  contribute: (_c: NeuronConfig, f: { docs: Record<string, { title?: string; body: string }> }) => ({ edits: [{ path: "out.md", by: "x", what: "그림", next: () => `${f.docs["d1"]!.title}\n${f.docs["d1"]!.body}` }] }),
} as unknown as NeuronModule;
const draw = { modules: [mod], agents: {} };
const bundled = { read: (p: string) => (p === "package.json" ? JSON.stringify({ version: "9.9.9" }) : null), list: () => [] };
const ORG = { name: "o" };
const sha256Hex = (t: string) => createHash("sha256").update(t).digest("hex");
const render: Renderer = (req, items, links, files) => fillDraw(files, bundled, (b) => renderOn(req, { items, links, bundled: b, version: "9.9.9", org: orgPrint(ORG, sha256Hex), tools: [], hash: sha256Hex, draw }));
const ports = (d: DocSource) => ({ files: { read: () => null, list: () => [] }, bundled, docs: () => d, remote: { get: async () => null }, secrets: () => true }) as unknown as Ports;

it("파일 꼴에서 서버 그리기와 자리의 neuron 길 그리기가 같다", async () => {
  const f = await openFile(join(mkdtempSync(join(tmpdir(), "neuron-render-")), "neuron.db"), KEY, render);
  await new Promise<void>((ok) => f.server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(f.server.address() as AddressInfo).port}`;
  try {
    expect((await fetch(`${base}/v1/items/d1`, { method: "PUT", headers: hdr, body: JSON.stringify({ kind: "doc", line: "머리", body: { revision: 2, body: "a\nb" } }) })).status).toBe(200);
    // 받은 묶음이 없으면 서버는 그리지 않는다(꾸러미 사본으로 짐작하지 않는다): 제 파일 항목 하나를 둔다
    const bare = await (await fetch(`${base}/v1/renders`, { method: "POST", headers: hdr, body: JSON.stringify({ version: "9.9.9", org: orgPrint(ORG, sha256Hex), config: {}, facts: {} }) })).json();
    expect(bare).toMatchObject({ ok: false, unread: [NO_BUNDLE] });
    expect((await fetch(`${base}/v1/items/f1`, { method: "PUT", headers: hdr, body: JSON.stringify({ kind: "file", line: "intents/x.md", body: { path: "intents/x.md", text: "x" } }) })).status).toBe(200);
    const bearer = async () => KEY;
    const viaNeuron = await renderDiff({} as NeuronConfig, ports(neuronSource(neuronGet(base, bearer))), neuronSource(neuronGet(base, bearer)), [], draw);
    const viaServer = await renderDiffServer({} as NeuronConfig, ports(neuronSource(neuronGet(base, bearer))), orgPrint(ORG, sha256Hex), neuronRender(base, bearer), [], draw);
    // 두 쪽 모두 자리의 neuron 길(같은 항목)과 견주니 다름 0이고, 견준 파일 수가 같다
    expect(viaNeuron).toMatchObject({ ok: true, differ: [], onlyNow: [], onlyNeuron: [] });
    expect(viaServer).toMatchObject({ ok: true, differ: [], onlyNow: [], onlyNeuron: [], judgeDiffer: [], files: (viaNeuron as { files: number }).files });
    // 서버가 그린 글에 항목의 제목·글이 실렸다(빈 그림을 같음으로 세지 않는다)
    const drawn = await (await fetch(`${base}/v1/renders`, { method: "POST", headers: hdr, body: JSON.stringify({ version: "9.9.9", org: orgPrint(ORG, sha256Hex), config: {}, facts: {} }) })).json() as { files: Record<string, string> };
    expect(drawn.files["out.md"]).toBe("머리\na\nb");
    expect((await fetch(`${base}/v1/renders`, { method: "POST", headers: hdr, body: JSON.stringify({ version: "9.9.9", org: "x", config: {}, facts: {} }) })).status).toBe(400);
  } finally {
    await new Promise<void>((ok) => f.server.close(() => ok()));
    await f.close();
  }
}, 60_000);

// 우리 층 입구가 있을 때만(공개 트리는 우리 층을 빼서 문이 틀의 입구를 고르고, 그 입구는 원천 자리 없이 열지 않는다: 그때 서버는 그리기만 501)
const picked = doorAt(PACKAGE_ROOT);
it.runIf(picked.ok && picked.door.entry.startsWith("src/our/"))("이 꾸러미의 입구를 열어 그리기를 단다: 판이 다르면 그리지 않는다", async () => {
  const { openRenderer } = await import("./render");
  const r = await openRenderer();
  expect(r({ version: "0.0.0-not", org: "0".repeat(64), config: {}, facts: {} }, [], [], { files: {}, unread: [], sources: 1 }).response).toMatchObject({ ok: false, skipped: "version", yours: "0.0.0-not" });
}, 60_000);
