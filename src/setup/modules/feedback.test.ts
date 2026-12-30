/** 제보 모듈: 받는 함을 지시 글 한 구간으로 알리고, 함 id 모양만 본다 */
import { describe, expect, it } from "vitest";
import { assembly, installAssembly } from "../../assembly";
import type { NeuronConfig } from "../domain/config";
import { NEURON_FEEDBACK_INBOX } from "../../contracts/org";
import { FEEDBACK_COMMAND, feedbackModule } from "./feedback";

const INBOX = "9148730e-fd74-4b9e-9cb5-ba83d6d55969";
const base: NeuronConfig = { project: { name: "svc" } };

describe("제보 모듈", () => {
  it("선언에 feedback이 있을 때만 켜지고, 함 id가 원천 자리 id 모양이 아니면 알린다", () => {
    expect(feedbackModule.enabled(base)).toBe(false);
    expect(feedbackModule.enabled({ ...base, feedback: { inbox: INBOX } })).toBe(true);
    expect(feedbackModule.problems!({ ...base, feedback: { inbox: INBOX } }, [])).toEqual([]);
    expect(feedbackModule.problems!({ ...base, feedback: { inbox: "inbox" } }, []).length).toBe(1);
  });
  it("지시 글은 저장소 이름·함 id·내는 명령을 싣는다(여러 저장소의 지시 글이 함께 실려도 어느 저장소 제보함인지 안다)", () => {
    const c = feedbackModule.contribute({ ...base, feedback: { inbox: INBOX } }, {} as never);
    const s = c.setup!.sections![0]!;
    expect(s.id).toBe("feedback");
    expect(s.body).toContain(INBOX);
    expect(s.body).toContain(FEEDBACK_COMMAND);
    expect(s.body).toContain(`svc에 들어온 제보`);
    // neuron 자체의 문제는 neuron 제보함으로(이식한 저장소만, neuron 자신의 함이면 같은 곳이라 싣지 않는다)
    expect(s.body).toContain("--to neuron");
    const own = feedbackModule.contribute({ ...base, feedback: { inbox: NEURON_FEEDBACK_INBOX } }, {} as never).setup!.sections![0]!;
    expect(own.body).not.toContain("--to neuron");
  });
  it("열린 일 도구가 제보를 받는 조직이면 함이 있어도 제보 구간을 싣지 않는다(내는 법은 열린 일 구간에 있다)", () => {
    const before = assembly();
    installAssembly({ ...before, openWork: { ...before.openWork, feedback: "제보는 큐에 내요" } });
    try {
      expect(feedbackModule.contribute({ ...base, feedback: { inbox: INBOX } }, {} as never).setup).toBeUndefined();
    } finally { installAssembly(before); }
  });
  it("함의 칸을 명세와 견준다: 선택지가 다르면 알리고, 맞으면 조용하다", async () => {
    const { FEEDBACK_SCHEMA } = await import("../../contracts/feedback");
    const good = FEEDBACK_SCHEMA.map((x) => ({ name: x.name, type: x.type, required: !!x.required, unique: false, noDecrease: false, ...(x.options ? { options: x.options } : {}) }));
    const facts = (fields: typeof good) => ({ docs: { [INBOX]: { revision: 1, body: "", fields, rows: [] } } }) as never;
    const c = { ...base, feedback: { inbox: INBOX } };
    expect(feedbackModule.contribute(c, facts(good)).needs).toEqual([]);
    const sourceLike = good.map((x) => (x.name === "상태" ? { ...x, options: ["새로", "진행 중", "완료", "폐기"] } : x));
    const needs = feedbackModule.contribute(c, facts(sourceLike)).needs!;
    expect(needs.length).toBe(1);
    expect(needs[0]!.say).toContain("상태");
    expect(needs[0]!.say).toContain("진행 중");
    expect(feedbackModule.contribute(c, facts(good.filter((x) => x.name !== "링크"))).needs![0]!.say).toContain("링크");
    // 명세에 새로 생긴 선택지만 빠졌으면(이름이 다른 것 없이) neuron fields가 더한다: apply가 그 명령을 돌린다
    const older = good.map((x) => (x.name === "종류" ? { ...x, options: x.options!.filter((o) => o !== "작업 요청") } : x));
    const add = feedbackModule.contribute(c, facts(older)).needs!;
    expect(add).toEqual([expect.objectContaining({ who: "agent", run: "node .neuron/neuron.mjs fields", say: expect.stringContaining('칸 "종류"에 선택지 작업 요청가 없어요') })]);
  });
  it("원천을 읽는 곳(intent.source)이 있으면 함의 칸만 읽겠다고 말한다", () => {
    const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
    const w = feedbackModule.wants!({ ...base, feedback: { inbox: INBOX }, intent: { source, dir: "i", docs: [], code: { roots: [], test: "x" } } });
    expect(w.docs).toEqual([{ source, ids: [INBOX], owns: [INBOX], shallow: [INBOX] }]);
    expect(feedbackModule.wants!({ ...base, feedback: { inbox: INBOX } })).toEqual({});
  });
  it("키가 함에 쓸 수 없으면 사람에게 키 권한을 더하라고 알리고, 함을 잠깐 못 읽었으면(네트워크) 알리기만 한다(키 실패는 원천 읽기의 문이 막는다)", () => {
    const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
    const c = { ...base, feedback: { inbox: INBOX }, intent: { source, dir: "i", docs: [], code: { roots: [], test: "x" } } };
    const ro = feedbackModule.contribute(c, { docs: {}, docErrors: {}, writable: { [INBOX]: false } } as never).needs!;
    expect(ro).toEqual([expect.objectContaining({ who: "human", say: expect.stringContaining("K로 쓸 수 없어요") })]);
    const net = feedbackModule.contribute(c, { docs: {}, docErrors: { [INBOX]: "HTTP 503" }, docCauses: { [INBOX]: "network" }, writable: {} } as never).needs!;
    expect(net[0]!.say).toContain("잠깐 읽지 못했어요(네트워크, HTTP 503)");
    expect(feedbackModule.contribute(c, { docs: {}, docErrors: {}, writable: { [INBOX]: true } } as never).needs).toEqual([]);
  });
});
