/**
 * 원천 길(SourceWire) 시험(ikie 구현): ikie 길은 옛 글자 그대로의 요청(길·몸)을 짓고, 답 모양이 다르면 짐작하지 않는다.
 * 입구 스크립트(session.mjs·agent.mjs)는 원천 길을 실어 쓰고 ikie 길을 스스로 적지 않는다(실은 원천 길·키 묻는 길과 선언한 메모리 읽기 길만 남는다)
 * @intent principle:code.one-implementation@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "../../setup/domain/config";
import { AGENT_FILE } from "../../setup/domain/agent-cli";
import { agentModule } from "../../setup/modules/agent";
import { sessionScript } from "../../setup/modules/session";
import { IKIE_KEY_PROBE } from "./ikie-key";
import { IKIE_WIRE } from "./ikie-wire";
import { IKIE_STAMPS_PATH } from "./ikie-kind";

describe("ikie 원천 길: 옛 글자 그대로의 요청", () => {
  const w = IKIE_WIRE;
  it("문서 읽기·행 더하기(쓰기·넣기만)·칸 값·제목과 글", () => {
    expect(w.docCall("a b")).toEqual({ method: "GET", path: "/api/v1/docs/a%20b?children=false" });
    expect(w.appendCall("r", "- 한 줄")).toEqual({ method: "POST", path: "/api/v1/docs/r/append", body: { text: "- 한 줄" } });
    expect(w.pageCall("db", { limit: 200, where: { 상태: "쓰는 중" }, cursor: "c 1" })).toEqual({ method: "GET", path: "/api/v1/docs/db/rows?limit=200&where=" + encodeURIComponent('{"상태":"쓰는 중"}') + "&cursor=c%201" });
    expect(w.pageCall("db", { limit: 200 })).toEqual({ method: "GET", path: "/api/v1/docs/db/rows?limit=200" });
    expect(w.briefCall("/agent/brief")).toEqual({ method: "GET", path: "/agent/brief" });
    // 바뀌었나 하나: 원천 사본 층과 같은 길(IKIE_STAMPS_PATH)에 id 하나, 답에서 그 문서의 표만(없거나 빈 표면 모른다)
    expect(w.stampCall!("a b")).toEqual({ method: "GET", path: IKIE_STAMPS_PATH + "&id=a%20b" });
    expect(w.stampOf!({ docs: [{ id: "x", stamp: "s0" }, { id: "db", stamp: "s1" }] }, "db")).toBe("s1");
    expect(w.stampOf!({ docs: [{ id: "db", stamp: null }] }, "db")).toBeUndefined();
    expect(w.stampOf!({ rows: [] }, "db")).toBeUndefined();
    expect(w.addCall("db", { title: "t", body: "b", values: { k: 1 } })).toEqual({ method: "POST", path: "/api/v1/docs", body: { parentId: "db", title: "t", body: "b", values: { k: 1 } } });
    expect(w.addCall("db", { title: "t", body: "b", values: { k: 1 } }, true)).toEqual({ method: "POST", path: "/api/v1/docs/db/children", body: { title: "t", body: "b", values: { k: 1 } } });
    // 비운 본문·값은 보내는 몸에서 빠진다(JSON은 undefined를 적지 않는다: 옛 어댑터가 행을 그대로 보낸 것과 같다)
    expect(JSON.parse(JSON.stringify(w.addCall("db", { title: "t" }).body))).toEqual({ parentId: "db", title: "t" });
    expect(w.setCall("r", { k: "v" })).toEqual({ method: "PATCH", path: "/api/v1/docs/r/values", body: { values: { k: "v" } } });
    expect(w.setTextCall("r", { body: "새 글", revision: 3 })).toEqual({ method: "PATCH", path: "/api/v1/docs/r", body: { body: "새 글", revision: 3 } });
    expect(w.setTextCall("r", { title: "새 제목", revision: 1 })).toEqual({ method: "PATCH", path: "/api/v1/docs/r", body: { title: "새 제목", revision: 1 } });
  });
  it("칸 더하기: 선택지는 { name }, 관계 대상은 target, 필수는 있을 때만", () => {
    expect(w.addFieldsCall("db", [{ name: "종류", type: "select", options: ["a", "b"], required: true }, { name: "묶음", type: "relation", target: "db" }, { name: "글", type: "text" }])).toEqual({
      method: "PUT",
      path: "/api/v1/docs/db/fields",
      body: { fields: [{ name: "종류", type: "select", required: true, options: [{ name: "a" }, { name: "b" }] }, { name: "묶음", type: "relation", target: "db" }, { name: "글", type: "text" }] },
    });
  });
  it("행 찾기·제안함·문서 주소", () => {
    expect(w.rowsCall("db", { kind: "request", state: "new" })).toEqual({ method: "GET", path: "/api/v1/docs/db/rows?where=" + encodeURIComponent(JSON.stringify({ kind: "request", state: "new" })) });
    expect(w.proposalsCall("cal")).toEqual({ method: "GET", path: "/api/v1/items/cal/inside" });
    expect(w.docLink("https://ikie.app", "d1")).toBe("https://ikie.app/docs/d1");
  });
  it("답 읽기: 있는 것만 주고, 모양이 다르면 없음(null·undefined)이다", () => {
    expect(w.docOf({ body: "글", revision: 2, editable: false, database: { fields: [{ name: "제목" }] } })).toEqual({ body: "글", revision: 2, editable: false, fields: ["제목"], fieldDefs: [{ name: "제목" }] });
    expect(w.pageOf({ rows: [{ id: "r1" }], next: "c2" })).toEqual({ rows: [{ id: "r1" }], next: "c2" });
    expect(w.pageOf({ rows: [], next: "" })).toEqual({ rows: [] });
    expect(w.pageOf({})).toBeNull();
    expect(w.docOf("깨진 답")).toEqual({});
    expect(w.addedOf({ id: "n1" })).toBe("n1");
    expect(w.addedOf({ id: "" })).toBeUndefined();
    expect(w.addedOf(null)).toBeUndefined();
    expect(w.rowsOf({ rows: [{ id: "r1", title: "하나" }, null] })).toEqual([{ id: "r1", title: "하나" }]);
    expect(w.rowsOf({})).toBeNull();
    expect(w.openOf({ children: [{ id: "p1", title: "열림", status: "todo" }, { id: "p2", title: "끝", status: "done" }, { title: "id 없음" }] })).toEqual([{ id: "p1", title: "열림" }]);
    expect(w.openOf({ items: [] })).toBeNull();
  });
});

describe("입구 스크립트는 원천 길을 실어 쓴다", () => {
  const source = { origin: "https://ikie.example", keyEnv: "K", docPath: "/agent/docs/{id}" };
  // 실은 원천 길·키 묻는 길의 글을 빼면, 스크립트 스스로 적은 ikie 길이 남는다(없어야 한다)
  const carried = [...Object.values(IKIE_WIRE).map(String), JSON.stringify(IKIE_KEY_PROBE.call)];
  const ownPaths = (text: string) => carried.reduce((t, p) => t.split(p).join(""), text).match(/\/api\/v1[^"'`\s]*/g) ?? [];
  it("session.mjs: 실은 원천 길 밖에 ikie 길이 없다", () => {
    const c: NeuronConfig = { project: { name: "svc" }, intent: { source, dir: "intents", docs: [] } as never, session: { memory: { doc: "m" }, brief: { path: "/agent/brief" } } };
    const text = sessionScript(c);
    expect(text).toContain("const wire = { send: ikieSend");
    expect(ownPaths(text)).toEqual([]);
  });
  it("agent.mjs: ikie 길이 없다", () => {
    const c = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents", source, docs: [] } } as never, {} as never);
    const text = c.edits!.find((e) => e.path === AGENT_FILE)!.next!("");
    expect(text).toContain("const wire = { send: ikieSend");
    expect(ownPaths(text)).toEqual([]);
  });
});
