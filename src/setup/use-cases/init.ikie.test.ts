/**
 * 원클릭의 원천 구현 예 몫: init이 원천 어댑터(ikie 구현)를 가짜 원천 API 위에 끼워 집·부분·키를 세우는 동작과, 조직 값 home.source를 비웠을 때 그 구현의 기본값.
 * 틀의 시험(init.test.ts)에서 뗐다. 이름·몸은 그대로다
 * @intent rule:neuron.one-click@1
 */
import { describe, expect, it } from "vitest";
import { IKIE_DEFAULTS } from "../../source/adapters/ikie-kind";
import { SOURCE_KINDS } from "../../__fixtures__/example-assembly";
import { sourceOf } from "../domain/source-config";
import { HOME_SOURCE } from "../../app";
import { ORG, orgProblems } from "../../contracts/org";
import { NEURON_SPACE, neuronPlacesOf } from "../modules/intent";
/** 키가 neuron 제안함에 낼 수 있는 자리: 제안함 권한 자리(ikie는 지금 집의 캘린더)와 neuron 공간 */
const NEURON_PROPOSE_TO = [neuronPlacesOf("ikie").proposals, NEURON_SPACE] as const;
/** 전역 문서(메타·전역 원칙): 모든 프로젝트 키가 문서 하나씩 읽는다 */
const GLOBALS = neuronPlacesOf("ikie").globals ?? [];
import { NEURON_FEEDBACK_INBOX } from "../../contracts/org";
import type { DocSource } from "../ports";
import { ikieAdmin, type IkieApi, type IkieFieldInput } from "../adapters/ikie-setup";
import { HOME_TITLE, initConfig, makeProjectHome, mintRepoKey, REPO_KEY_DAYS, RULES_TOPIC, SPEC_TOPIC, CONTEXT_TOPIC } from "./init";
import { NEURON_PROJECT_LIST } from "../../contracts/org";
import { PART_SCHEMAS, shapeProblems } from "../domain/source-schema";
import { ikieSource } from "../adapters/ikie-source";
import { load } from "./__fixtures__/init-config";

/** 메모리 ikie: 만든 것을 적어 둔다 */
function fakeIkie(calendars: { id: string; name: string; items: string; docs: string }[], wide?: string[], space?: { can: boolean; made: { id: string; name: string } | null }, proposeTo: string[] = [NEURON_PROPOSE_TO[0]]) {
  const made: { kind: string; at: Record<string, unknown> }[] = [];
  let n = 0;
  const databases = new Set<string>();
  const fieldsOf = new Map<string, { name: string; type: string; required: boolean; unique: boolean; noDecrease: boolean; options?: string[] }[]>();
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const port: IkieApi = {
    calendars: async () => ({ ok: true, calendars, ...(wide ? { wide } : {}), ...(space ? { space } : {}), proposeTo }),
    createSpace: async (name) => { const x = id(); made.push({ kind: "space", at: { id: x, name } }); return { ok: true, id: x }; },
    createDoc: async (d) => { const x = id(); made.push({ kind: "doc", at: { id: x, ...d } }); return { ok: true, id: x }; },
    // ikie처럼: 관계 칸의 대상은 이미 칸이 있는(데이터베이스인) 문서여야 한다
    saveFields: async (docId, fields: readonly IkieFieldInput[]) => {
      if (fields.some((f) => f.target && !databases.has(f.target))) return { ok: false, error: "HTTP 422 field_invalid target" };
      databases.add(docId);
      made.push({ kind: "fields", at: { docId, fields } });
      fieldsOf.set(docId, [...(fieldsOf.get(docId) ?? []), ...fields.map((f) => ({ name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, ...(f.options ? { options: f.options.map((o) => o.name) } : {}) }))]);
      return { ok: true };
    },
    addOptions: async () => ({ ok: true }),
    setValues: async () => ({ ok: true }),
  };
  const read: DocSource = { read: async (id) => ({ ok: true, revision: 1, body: "", ...(fieldsOf.has(id) ? { fields: fieldsOf.get(id)! as never } : {}) }) };
  /** init이 쓰는 원천 포트: ikie 어댑터를 이 가짜 위에 */
  const at = (home: string) => ikieSource({ home }, port, read);
  return { port, made, at, fieldsOf };
}

describe("할 일 줄을 쓰지 않는 init(기본, worklog.tasks false)", () => {
  const DNA = { id: "dna-cal", name: "DNA", items: "read", docs: "read" };
  const W = { items: "write", docs: "write", propose: "write" };
  const MASTER = { all: W, picked: [], docs: [{ id: NEURON_FEEDBACK_INBOX, access: "write" }, { id: NEURON_PROJECT_LIST, access: "write" }, ...GLOBALS.map((id) => ({ id, access: "read" }))], makeSpace: W, makeKeys: true };
  it("작업 캘린더 없이 틀을 세우고, 선언에 calendar 대신 tasks: false를 적는다", async () => {
    const ikie = fakeIkie([DNA], undefined, { can: true, made: null });
    expect((await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true)).ok).toBe(false);
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.made.calendar).toBeUndefined();
    const text = initConfig({ name: "fresh", source: HOME_SOURCE, codeRoots: ["src"], made: r.made });
    expect(text).toContain("tasks: false");
    expect(text).not.toContain("calendar:");
  });
  it("기본은 할 일 줄을 쓰지 않는다: tasks를 주지 않은 init도 작업 캘린더 없이 세운다(2026-11-17, 대화 3a2deeb1d42ab8b41249 차례 58)", async () => {
    const ikie = fakeIkie([DNA], undefined, { can: true, made: null });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.made.calendar).toBeUndefined();
  });
  it("설정 키로 만드는 새 키에 작업 캘린더 쓰기를 주지 않는다", async () => {
    const asked: { calendars: { id: string }[]; docs: { id: string; access: string }[] }[] = [];
    const setup = { ...fakeIkie([]).port, calendars: async () => ({ ok: true as const, calendars: [], space: { can: true, made: null }, proposeTo: [NEURON_PROPOSE_TO[0]], issuer: MASTER }), mintKey: async (m: unknown) => { asked.push(m as never); return { ok: true as const, secret: "s", space: { id: "sp", name: "x" } }; } };
    expect((await mintRepoKey(ikieAdmin(setup), "x", Date.now(), true)).ok).toBe(false);
    expect((await mintRepoKey(ikieAdmin(setup), "x", Date.now(), false)).ok).toBe(true);
    expect(asked[0]!.calendars).toEqual([]);
    expect(asked[0]!.docs).toContainEqual({ id: NEURON_PROPOSE_TO[0], access: "append" });
  });
});

describe("dna init + ikie(원천 키가 있을 때)", () => {
  const DNA = { id: "dna-cal", name: "DNA", items: "read", docs: "read" };
  const WORK = { id: "work-cal", name: "Aikie", items: "write", docs: "write" };
  it("키의 제품 공간에 문서 자리와 .dna 아래 원천(작업 기록 포함)을 만들고, 키가 쓰는 캘린더를 작업 캘린더로 선언에 잇는다", async () => {
    const ikie = fakeIkie([DNA, WORK], undefined, { can: true, made: null });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [space, root, home, homeFields, rules, fields, relations, context, contextFields, contextRelations, spec, specFields, specRelations] = ikie.made;
    expect(space).toMatchObject({ kind: "space", at: { name: "fresh" } });
    expect(root!.at).toMatchObject({ title: "fresh", spaceId: space!.at.id });
    // neuron 몫은 모두 .dna 아래에(원천의 부분)
    expect(home!.at).toMatchObject({ title: HOME_TITLE, spaceId: space!.at.id });
    // .dna는 프로젝트 DB(칸 종류·이름), 부분은 그 행이면서 데이터베이스(설계 ikie 119070d6)
    expect(homeFields!.at.docId).toBe(home!.at.id);
    expect((homeFields!.at.fields as IkieFieldInput[]).map((f) => f.name)).toEqual(["종류", "이름", "할 일 줄", "뺀 까닭"]);
    expect(rules!.at).toMatchObject({ title: "규칙 · fresh", parentId: home!.at.id, values: { 종류: "규칙", 이름: "rules" } });
    expect(fields!.at.docId).toBe(rules!.at.id);
    expect(relations!.at.docId).toBe(rules!.at.id);
    expect((relations!.at.fields as IkieFieldInput[]).every((f) => f.type === "relation" && f.target === (f.name === "구체화하는 원칙" || f.name === "따르는 원칙" ? null : rules!.at.id))).toBe(true);
    // 맥락도 같은 칸의 데이터베이스(필수 부분, 구성도 14df4ee6 8절)
    expect(context!.at).toMatchObject({ title: "맥락 · fresh", parentId: home!.at.id });
    expect(contextFields!.at.docId).toBe(context!.at.id);
    expect(contextRelations!.at.docId).toBe(context!.at.id);
    // 스펙도 규칙과 같은 칸의 데이터베이스(관계는 자기 자신을 가리킨다)
    expect(spec!.at).toMatchObject({ title: "스펙 · fresh", parentId: home!.at.id });
    expect(specFields!.at.docId).toBe(spec!.at.id);
    expect((specRelations!.at.fields as IkieFieldInput[]).every((f) => f.type === "relation" && f.target === (f.name === "구체화하는 원칙" || f.name === "따르는 원칙" ? null : spec!.at.id))).toBe(true);
    const [feedback, boxFields] = ikie.made.slice(13);
    expect(feedback!.at).toMatchObject({ title: "제보 · fresh", parentId: home!.at.id });
    expect(boxFields!.at).toMatchObject({ docId: feedback!.at.id });
    // 만든 부분은 모두 같은 판정(shapeProblems)을 지난다
    for (const [part, ref] of [["rules", rules!.at.id], ["context", context!.at.id], ["spec", spec!.at.id], ["feedback", feedback!.at.id]] as const) expect(shapeProblems(PART_SCHEMAS[part], ikie.fieldsOf.get(ref as string)!)).toEqual([]);
    const [memoryDoc] = ikie.made.slice(15);
    expect(memoryDoc!.at).toMatchObject({ title: "메모리 · fresh", parentId: home!.at.id });
    // 작업 기록도 .dna의 부분 행: 선언 없이 프로젝트 DB만 읽는 자리(저장소 없는 자리)도 작업 문서 자리를 안다(제보 a560102a).
    // ikie에선 칸 없는 그냥 문서(작업 문서의 부모): 칸을 두면 필수 칸이 값 없는 작업 문서를 막는다
    const worklog = ikie.made.find((m) => m.kind === "doc" && (m.at as { values?: { 종류?: string } }).values?.종류 === "작업 기록");
    expect(worklog!.at).toMatchObject({ title: "작업 기록 · fresh", parentId: home!.at.id, values: { 종류: "작업 기록", 이름: "worklog" } });
    expect(ikie.made.some((m) => m.kind !== "doc" && m.kind !== "space" && m.at.docId === worklog!.at.id)).toBe(false);
    // 바뀐 기록도 만든다: intent add|edit가 쓰기 전에 요구해서, 없으면 세운 프로젝트가 의도를 하나도 넣지 못한다(review 2026-11-13)
    const changelogDoc = ikie.made.find((m) => m.kind === "doc" && (m.at as { values?: { 종류?: string } }).values?.종류 === "바뀐 기록");
    expect(changelogDoc!.at).toMatchObject({ parentId: home!.at.id, values: { 종류: "바뀐 기록", 이름: "changelog" } });
    expect(shapeProblems(PART_SCHEMAS.changelog, ikie.fieldsOf.get(changelogDoc!.at.id as string)!)).toEqual([]);
    expect(r.made).toEqual({ calendar: { id: "work-cal", name: "Aikie" }, worklog: { id: worklog!.at.id, name: "작업 기록 · fresh" }, home: home!.at.id, rules: rules!.at.id, context: context!.at.id, spec: spec!.at.id, feedback: feedback!.at.id, memory: memoryDoc!.at.id, changelog: changelogDoc!.at.id, space: { id: space!.at.id, name: "fresh" } });
    const config = await load(initConfig({ name: "fresh", source: HOME_SOURCE, codeRoots: ["src"], made: r.made }));
    expect(config.intent!.docs).toContainEqual({ topic: RULES_TOPIC, doc: r.made.rules, layer: "rule" });
    expect(config.intent!.docs).toContainEqual({ topic: SPEC_TOPIC, doc: r.made.spec, layer: "spec" });
    expect(config.intent!.docs).toContainEqual({ topic: CONTEXT_TOPIC, doc: r.made.context, layer: "context" });
    // 층은 docs의 layer 한 곳: 옛 역할 목록(agentRules·principles)을 쓰지 않는다
    expect([config.intent!.agentRules, config.intent!.principles]).toEqual([undefined, undefined]);
    expect(config.intent!.home).toBe(r.made.home);
    expect(config.intent!.space).toBe(r.made.space.id);
    expect(config.worklog).toEqual({ calendar: { name: "Aikie", id: "work-cal" }, docs: { name: "작업 기록 · fresh", id: worklog!.at.id } });
    expect(config.feedback).toEqual({ inbox: r.made.feedback });
    expect(config.session).toEqual({ memory: { doc: r.made.memory } });
  });
  it("키가 공간을 만들 수 있으면 제품 공간을 만들고 문서 틀을 그 공간 맨 위에 둔다(할 일에 붙이지 않는다)", async () => {
    const ikie = fakeIkie([DNA, WORK], undefined, { can: true, made: null });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [space, root] = ikie.made;
    expect(space).toMatchObject({ kind: "space", at: { name: "fresh" } });
    expect(root!.at).toEqual({ id: root!.at.id, title: "fresh", body: expect.any(String), spaceId: space!.at.id });
    // 공간이면 .dna는 공간 맨 위에 문서 자리와 나란히
    expect(ikie.made.find((m) => m.at.title === HOME_TITLE)!.at).toMatchObject({ spaceId: space!.at.id });
    expect(ikie.made.some((m) => m.kind === "task")).toBe(false);
    expect(r.made.space).toEqual({ id: space!.at.id, name: "fresh" });
  });
  it("키가 이미 만든 공간이 있으면 새로 만들지 않고 그 공간에 둔다(키 하나에 공간 하나)", async () => {
    const ikie = fakeIkie([WORK], undefined, { can: true, made: { id: "sp", name: "fresh" } });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    expect(ikie.made.some((m) => m.kind === "space")).toBe(false);
    expect(ikie.made[0]!.at).toMatchObject({ title: "fresh", spaceId: "sp" });
    expect(r).toMatchObject({ ok: true, made: { space: { id: "sp", name: "fresh" } } });
  });
  const W = { items: "write", docs: "write", propose: "write" };
  const MASTER = { all: W, picked: [{ id: WORK.id, ...W }], docs: [{ id: NEURON_FEEDBACK_INBOX, access: "write" }, { id: NEURON_PROJECT_LIST, access: "write" }, ...GLOBALS.map((id) => ({ id, access: "read" }))], makeSpace: W, makeKeys: true };
  it("설정 키면 프로젝트 키 모양(작업 캘린더·DNA 제안·제보함 넣기·프로젝트 목록 읽기·새 공간)으로 키를 만들고, 그 공간에 틀을 세운다", async () => {
    const asked: unknown[] = [];
    const setup = { ...fakeIkie([WORK]).port, calendars: async () => ({ ok: true as const, calendars: [WORK], space: { can: true, made: null }, proposeTo: [NEURON_PROPOSE_TO[0]], issuer: MASTER }), mintKey: async (m: unknown) => { asked.push(m); return { ok: true as const, secret: "ikie_hk_x", space: { id: "sp", name: "fresh" } }; } };
    expect(await mintRepoKey(ikieAdmin(setup), "fresh", Date.now(), true)).toEqual({ ok: true, secret: "ikie_hk_x", space: { id: "sp", name: "fresh" } });
    expect(asked[0]).toMatchObject({ name: "fresh 원천 키", spaceName: "fresh", expiry: REPO_KEY_DAYS, calendars: [{ id: WORK.id, items: "write", docs: "write" }], space: { items: "write", docs: "write" }, docs: [{ id: NEURON_PROPOSE_TO[0], access: "append" }, { id: NEURON_FEEDBACK_INBOX, access: "append" }, { id: NEURON_PROJECT_LIST, access: "read" }, ...GLOBALS.map((id) => ({ id, access: "read" }))] });
    expect(GLOBALS.length).toBe(3);
    const ikie = fakeIkie([WORK], undefined, undefined);
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, { space: { id: "sp", name: "fresh" } }, true);
    expect(r.ok).toBe(true);
    expect(ikie.made.some((x) => x.kind === "space")).toBe(false);
    expect(ikie.made[0]!.at).toMatchObject({ title: "fresh", spaceId: "sp" });
  });
  it("설정 키 모양이 모자라면(모든 캘린더 쓰기가 없어 새 공간이 설정 키 밖이 되는 것 포함) 키를 만들지 않고 무엇을 켤지 알린다(2026-11-10 401)", async () => {
    const mintKey = async () => { throw new Error("부르면 안 돼요"); };
    const ok = { calendars: [WORK], space: { can: true, made: null }, proposeTo: [], issuer: MASTER };
    const cases: [Record<string, unknown>, string][] = [[{ issuer: { ...MASTER, makeKeys: false } }, "키 만들기"], [{ issuer: { ...MASTER, all: null } }, "모든 캘린더"], [{ issuer: { ...MASTER, makeSpace: null } }, "공간 만들기"], [{ calendars: [] }, "작업 캘린더"], [{ issuer: undefined }, "권한을 읽지"]];
    for (const [over, says] of cases) {
      const setup = { ...fakeIkie([WORK]).port, mintKey, calendars: async () => ({ ok: true as const, ...ok, ...over }) } as IkieApi;
      expect(await mintRepoKey(ikieAdmin(setup), "x", Date.now(), true)).toMatchObject({ ok: false, error: expect.stringContaining(says) });
    }
    // 고른 문서는 neuron이 막지 않는다: 설정 키가 그 문서에 닿나는 ikie가 문서 사실로 보고, 닿지 않으면 만들기 전에 403 key_scope로 거절한다(2026-11-22 전화 대화 41d28184b607441e5d04 차례 2)
    const asked: unknown[] = [];
    const noDocs = { ...fakeIkie([WORK]).port, mintKey: async (m: unknown) => { asked.push(m); return { ok: true as const, secret: "ikie_hk_x", space: { id: "sp", name: "x" } }; }, calendars: async () => ({ ok: true as const, ...ok, issuer: { ...MASTER, docs: [] } }) } as IkieApi;
    expect(await mintRepoKey(ikieAdmin(noDocs), "x", Date.now(), true)).toMatchObject({ ok: true });
    expect(asked).toHaveLength(1);
  });
  it("관계 칸: 원칙을 가리키는 칸은 대상 없는 관계, 개념은 스펙 안에서 자기 자신, 규칙에는 다른 부분(스펙)을 가리키는 칸을 처음에 두지 않는다", async () => {
    const ikie = fakeIkie([DNA, WORK], undefined, { can: true, made: null });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    if (!r.ok) throw new Error(r.error);
    const rel = ikie.made.filter((m) => m.kind === "fields" && m.at.docId === r.made.rules).flatMap((m) => m.at.fields as IkieFieldInput[]);
    expect(rel.find((x) => x.name === "구체화하는 원칙")).toEqual({ name: "구체화하는 원칙", type: "relation", target: null });
    expect(rel.find((x) => x.name === "걸리는 개념")).toBeUndefined();
    const spec = ikie.made.filter((m) => m.kind === "fields" && m.at.docId === r.made.spec).flatMap((m) => m.at.fields as IkieFieldInput[]);
    expect(spec.find((x) => x.name === "걸리는 개념")).toEqual({ name: "걸리는 개념", type: "relation", target: r.made.spec });
  });
  it("키가 공간을 만들 수 없으면(공용 키) 아무것도 만들지 않고 키 권한을 고치라고 알린다(개인 문서로 비켜 가지 않는다)", async () => {
    const ikie = fakeIkie([WORK], undefined, { can: false, made: null });
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("공간 만들기") });
    expect(ikie.made).toEqual([]);
  });
  it("키가 dna 제안함에 낼 수 없으면 만들지 않고 DNA 제안 쓰기를 켜라고 알린다(DNA 캘린더나 공간 어느 쪽이든 된다)", async () => {
    const none = fakeIkie([WORK], undefined, { can: true, made: null }, []);
    expect(await makeProjectHome(ikieAdmin(none.port), "fresh", none.at, undefined, true)).toMatchObject({ ok: false, error: expect.stringContaining("제안") });
    expect(none.made).toEqual([]);
    const bySpace = fakeIkie([WORK], undefined, { can: true, made: null }, [NEURON_PROPOSE_TO[1]]);
    expect((await makeProjectHome(ikieAdmin(bySpace.port), "fresh", bySpace.at, undefined, true)).ok).toBe(true);
  });
  it("사람이 앱에서 만든 공간 하나에 쓰기를 준 키(공간 만들기 없이)로 init하면 그 공간에 세운다", async () => {
    const ikie = fakeIkie([WORK], undefined, { can: false, made: null, writable: [{ id: "sp", name: "fresh" }] } as never);
    const r = await makeProjectHome(ikieAdmin(ikie.port), "fresh", ikie.at, undefined, true);
    expect(r).toMatchObject({ ok: true, made: { space: { id: "sp" } } });
    expect(ikie.made.some((x) => x.kind === "space")).toBe(false);
  });
  it("쓸 수 있는 캘린더가 없거나 여럿이면 만들지 않고 실패한다(짐작하지 않는다)", async () => {
    for (const cals of [[DNA], [WORK, { ...WORK, id: "other", name: "Other" }]]) {
      const ikie = fakeIkie(cals);
      expect((await makeProjectHome(ikieAdmin(ikie.port), "x", ikie.at, undefined, true)).ok).toBe(false);
      expect(ikie.made).toEqual([]);
    }
  });
  it("모든 캘린더·공간 모두로만 쓰기를 받은 키는 캘린더를 고르지 못하니 그 까닭을 알린다", async () => {
    const ikie = fakeIkie([DNA], ["공간 dna 모두"]);
    const r = await makeProjectHome(ikieAdmin(ikie.port), "x", ikie.at, undefined, true);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("공간 dna 모두") });
    expect(ikie.made).toEqual([]);
  });
});

const homeSourceOf = (s: Readonly<Record<string, unknown>> | undefined) => sourceOf(s ?? {}, SOURCE_KINDS);
describe("dna 집이 선 원천(조직 값 home.source)", () => {
  it("비우면 ikie 지금 값 그대로, 값만 바꾸면 새 프로젝트의 원천이 바뀌고, 모르는 종류는 짐작하지 않고 멈춘다", () => {
    expect(homeSourceOf(undefined)).toEqual(IKIE_DEFAULTS);
    expect(Object.keys(homeSourceOf(undefined))).toEqual(Object.keys(IKIE_DEFAULTS));
    expect(HOME_SOURCE).toEqual(ORG.home.source === undefined ? IKIE_DEFAULTS : homeSourceOf(ORG.home.source));
    expect(homeSourceOf({ origin: "https://docs.acme.test", keyEnv: "ACME_KEY" })).toMatchObject({ origin: "https://docs.acme.test", keyEnv: "ACME_KEY", docPath: IKIE_DEFAULTS.docPath });
    expect(() => homeSourceOf({ kind: "mysql", keyEnv: "K" })).toThrow(/원천 종류 mysql/);
    expect(orgProblems({ ...ORG, home: { ...ORG.home, source: "ikie" } })).toEqual(["home가 없거나 모양이 틀렸어요"]);
    expect(orgProblems({ ...ORG, home: { ...ORG.home, source: { kind: "ikie" } } })).toEqual([]);
  });
});
