/**
 * 새 번호의 project new를 이은 문 전체로: 이은 Emer 조직에 막 든 번호가 neuron에 미리 등록하지 않고 자기 확인표만으로 프로젝트를 세운다(원천 키 없음).
 * 자리가 단추 하나로 이 길을 부른다(전화 대화 954a3e2bee38c88bafb1). 확인표 검증은 assertion.test, 사본 맞추기의 갈래는 emer-copy.test가 본다: 여기는 그 끝이 이어지나만
 * @intent rule:neuron.one-click@1 rule:neuron.key-no-fallback@1
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sourceDocsFor, sourceStoreFor, sourceWritesFor, useSourcePrimary } from "../../src/app";
import { assembly } from "../../src/assembly";
import { neuronPrimaryOf } from "../../src/neuron-access";
import { sourceProjects } from "../../src/setup/adapters/source-projects";
import { makeHome, REQUIRED_PARTS } from "../../src/setup/use-cases/init";
import { newProject } from "../../src/setup/use-cases/new-project";
import { ENGINES } from "../scenarios/engines";
import type { AssertionCheck } from "./assertion";
import { door } from "./door";
import type { EmerMember } from "./emer-org";
import { httpServer } from "./http";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
const OWNER = "0123456789abcdef", FRESH = "1111111111111111", OTHER = "2222222222222222", OUTSIDE = "3333333333333333", GONE = "4444444444444444";
const S = { origin: "https://docs.test", originEnv: "DOCS_ORIGIN", docPath: "/docs/{id}", header: "x-docs-key", keyEnv: "DOCS_KEY" };
let members: EmerMember[], rev = 1, org = "", base = "", phone = "", list = "", space = "";
const stops: (() => void | Promise<void>)[] = [];
const listen = async (s: Server) => {
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  stops.push(() => { s.close(); });
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
/** 가짜 확인표 <번호>.a.b: Emer 조직에 든 번호에만 orgs 줄이 실린다 */
const check: AssertionCheck = async (t) => {
  const number = t.split(".")[0]!, m = members.find((x) => x.number === number);
  return { ok: true, who: { number, kind: number === OWNER ? "person" : "agent", scope: "write", orgs: m ? [{ id: "e1", role: m.role, members_rev: rev }] : [] } };
};
/** 그 번호의 자리: 전화망이 준 확인표 열쇠만 있고 원천 키·서비스 열쇠는 없다 */
const seat = (number: string) => {
  const names = assembly().phone.env;
  const p = neuronPrimaryOf({ url: base, aud: "neuron", org }, { [names.assertionUrl]: phone, [names.assertionKey]: number }, "시험");
  if ("error" in p) throw new Error(p.error);
  useSourcePrimary(p.primary);
  return p.primary;
};
const make = (name: string, number: string) => {
  const p = seat(number);
  return newProject({
    projects: (({ all, add }) => ({ all: all!, add: add! }))(sourceProjects(sourceDocsFor(S, {})!, list, p.source, sourceWritesFor(S, {})!)),
    home: () => makeHome(p.admin, name, undefined, undefined, { places: { proposals: list } as never, space }),
    sourceAt: (home) => sourceStoreFor(S, home, {})!,
  }, name, number);
};

beforeAll(async () => {
  const p = await engine.open();
  stops.push(() => p.close());
  await migrate(p.owner);
  members = [{ number: OWNER, role: "owner", kind: "person" }];
  const d = door(await p.app(), { emer: async () => ({ ok: true, org: { id: "e1", name: "n", members_rev: rev, members } }) });
  const f = await d.foundOrg(OWNER, "이은 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  expect(await d.linkEmerOrg({ org }, "e1", `${OWNER}.a.b`)).toEqual({ ok: true });
  base = await listen(httpServer(d, check, undefined, undefined, undefined, () => {}));
  phone = await listen(createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ token: `${q.headers.authorization!.slice(7)}.a.b`, exp: new Date(Date.now() + 300_000).toISOString() })); }));
  const owner = seat(OWNER);
  const made = await owner.admin.makeHome!("조직");
  if (!made.ok) throw new Error(made.error);
  space = made.id;
  const top = await owner.admin.addTop(space, "프로젝트 목록", "");
  if (!top.ok) throw new Error(top.error);
  list = top.id;
  expect(await sourceWritesFor(S, {})!.addFields(list, [{ name: ".dna", type: "text" }, { name: "번호", type: "text" }])).toMatchObject({ ok: true });
  // 조직을 이은 뒤에 난 번호들: neuron에는 아무 기록이 없다
  members = [...members, { number: FRESH, role: "member", kind: "agent" }, { number: OTHER, role: "member", kind: "agent" }, { number: GONE, role: "member", kind: "agent" }];
  rev = 2;
});
afterAll(async () => { useSourcePrimary(null); for (const s of stops.reverse()) await s(); });

it("Emer 조직에 막 든 번호는 자기 확인표만으로 프로젝트를 세우고(키 없음), 다시 부르면 그 행을 받는다", async () => {
  const r = await make("reviewer", FRESH);
  expect(r).toMatchObject({ ok: true, created: true, name: "reviewer", number: FRESH, key: null, parts: { added: [...REQUIRED_PARTS] } });
  expect(await make("reviewer", FRESH)).toMatchObject({ ok: true, created: false, projectId: r.ok && r.projectId, key: null });
  // 이름이 겹친 다른 번호는 그 행을 데이터로 받는다
  expect(await make("reviewer", OTHER)).toMatchObject({ ok: false, code: "name_taken", rows: [{ id: r.ok && r.projectId, name: "reviewer", number: FRESH }] });
});

it("걷은 프로젝트의 번호와 이름은 막지 않는다: 같은 번호·이름으로 다시 부르면 새로 세운다", async () => {
  const old = await make("trial", GONE);
  if (!old.ok) throw new Error(old.error);
  const at = `${base}/v1/items/${old.projectId}`, headers = { authorization: `Bearer ${GONE}.a.b`, "content-type": "application/json" };
  const { item } = (await (await fetch(at, { headers })).json()) as { item: { kind: string; line: string; body: object } };
  const put = await fetch(at, { method: "PUT", headers, body: JSON.stringify({ kind: item.kind, line: item.line, body: { ...item.body, state: "retired" }, why: "시험" }) });
  expect(put.status).toBe(200);
  const again = await make("trial", GONE);
  expect(again).toMatchObject({ ok: true, created: true, name: "trial", number: GONE });
  expect(again.ok && again.projectId).not.toBe(old.projectId);
});

it("Emer 조직에 없는 번호는 조직·구성원이 없다는 까닭으로 멈춘다", async () => {
  expect(await make("outsider", OUTSIDE)).toMatchObject({ ok: false, error: expect.stringContaining("이 번호가 이어진 조직·구성원이 없어요") });
});
