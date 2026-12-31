import { describe, expect, it } from "vitest";
import { checkEvent, SHAPE } from "../../metrics/domain/event";
import { saidSettledOf } from "../../metrics/domain/observe";
import type { ConvMessage, SaidPhone } from "../ports";
import { heardOf, heardNotes, openSaid, settleSaid, type SaidStore } from "./said";

const CONV = "feb30c2f60eed0ab2efa";
const OWNER = "0000000000000b03";
const BODY = "앞으로 효율화는 성능을 떨어뜨리지 않게 해줘";

function fakes(messages: ConvMessage[], local?: string, since: string | null = null, gone?: number) {
  const marks: { conv: string; body: string; refs: readonly string[]; id: string; toHuman: boolean }[] = [];
  const files = new Map<string, string>(local ? [[CONV, local]] : []);
  const phone: SaidPhone = {
    read: async () => ({ ok: true, messages, labels: { [OWNER]: "가람" }, ...(gone ? { gone } : {}) }),
    owner: async () => ({ ok: true, number: OWNER }),
    mark: async (conv, body, refs, id, toHuman) => { marks.push({ conv, body, refs, id, toHuman }); return { ok: true, seq: 99 }; },
  };
  const store: SaidStore = { read: (c) => files.get(c) ?? null, write: (c, t) => void files.set(c, t), since: () => since };
  return { marks, files, ports: { phone, store, now: () => Date.parse("2026-11-14T05:10:00.000Z") } };
}
const human: ConvMessage = { seq: 55, from: OWNER, kind: "say", body: BODY, at: "2026-11-14T05:08:00.000Z" };

describe("판정 남기기(settleSaid)", () => {
  it("의도로 넣으면 그 대화에 판정 글(refs said:<대화>#<차례>)을 쓰고, 이벤트는 대화#차례·판정·걸린 시간만 싣는다", async () => {
    const f = fakes([human]);
    const r = await settleSaid(f.ports, { ref: `${CONV}#55`, settle: "intent", to: "rule:speedo.no-regression" });
    expect(r.ok).toBe(true);
    expect(f.marks).toEqual([{ conv: CONV, body: "이 대화 차례 55의 말을 원천 의도 rule:speedo.no-regression에 넣었어요.", refs: [`said:${CONV}#55`], id: `said-${CONV}-55-intent`, toHuman: true }]);
    const e = saidSettledOf(r.settled!);
    expect(e).toEqual({ kind: "said.settled", source: "cli", said: `${CONV}#55`, settle: "intent", found: "self", cue: true, ms: 120000 });
    expect(JSON.stringify(e)).not.toContain("효율화");
    expect(checkEvent(e as unknown as Record<string, unknown>, SHAPE)).toEqual([]);
    expect(JSON.parse(f.files.get(CONV)!)).toEqual({ settled: [55], nudged: [] });
  });
  it("규칙 아님은 대화에 쓰지 않는다(사람에게 알림이 가지 않게). 끝 훅이 알린 글이면 찾은 길이 hook이다", async () => {
    const f = fakes([human], JSON.stringify({ settled: [], nudged: [55] }));
    const r = await settleSaid(f.ports, { ref: `${CONV}#55`, settle: "not-rule", why: "그 자리 일" });
    expect(r.ok).toBe(true);
    expect(f.marks).toEqual([]);
    expect(r.settled).toMatchObject({ settle: "not-rule", found: "hook" });
  });
  it("사람 글이 아니면 정하지 않는다(분명히 실패)", async () => {
    const f = fakes([{ ...human, from: "0000000000000b06" }]);
    const r = await settleSaid(f.ports, { ref: `${CONV}#55`, settle: "intent", to: "rule:x.y" });
    expect(r.ok).toBe(false);
    expect(r.lines[0]).toContain("사람");
    // 전달받은 사람 말이면 갈 길을 알려 준다
    expect(r.lines[1]).toBe("전달받은 사람 말이면 --said <원문 대화>#<차례> --said-via <전달 대화>#<차례>로 줘요");
    expect(f.marks).toEqual([]);
  });
  it("규칙 아님에는 까닭, 넘김에는 대화 id가 있어야 한다. 전화기가 없으면 멈춘다", async () => {
    const f = fakes([human]);
    expect((await settleSaid(f.ports, { ref: `${CONV}#55`, settle: "not-rule" })).ok).toBe(false);
    expect((await settleSaid(f.ports, { ref: `${CONV}#55`, settle: "handed", to: "speedo" })).ok).toBe(false);
    expect((await settleSaid({ ...f.ports, phone: { missing: "없는 것" } }, { ref: `${CONV}#55`, settle: "intent", to: "rule:x.y" })).lines[0]).toContain("전화기");
  });
});

describe("사람 글 원문(heardOf)", () => {
  it("주인이 쓴 글이면 원문을 돌려주고(바뀐 기록에 베낀다), 전화망이 지운 차례는 지웠다고 말한다", async () => {
    expect(await heardOf(fakes([human]).ports.phone, `${CONV}#55`)).toMatchObject({ ok: true, heard: { ref: `${CONV}#55`, body: BODY, at: human.at, by: "가람" } });
    const gone = await heardOf(fakes([], undefined, null, 60).ports.phone, `${CONV}#55`);
    expect(gone.ok).toBe(false);
    expect((gone as { lines: string[] }).lines[0]).toContain("전화망이 지웠어요(차례 60까지");
    expect((await heardOf(fakes([], undefined, null, 40).ports.phone, `${CONV}#55`) as { lines: string[] }).lines[0]).toBe(`대화 ${CONV}에 차례 55가 없어요`);
  });
});

// @intent principle:code.tests-earn-place@1 principle:meta.one-source@3
describe("전달된 서버 인용", () => {
  const via = "0123456789abcdef0123#4";
  const citation = { ...human, conv: CONV, fromLabel: "가람" };
  const delivery: ConvMessage = { seq: 4, from: "agent", kind: "task", body: "전달자의 설명", at: "2026-11-14T05:09:00.000Z", cites: [citation] };
  it("원 대화 접근 없이 원문을 보존하고 전달 대화에 원문 refs로 판정을 남긴다", async () => {
    const f = fakes([delivery]);
    const reads: string[] = [];
    f.ports.phone.read = async (conv) => {
      reads.push(conv);
      return conv === "0123456789abcdef0123" ? { ok: true, messages: [delivery], labels: { agent: "전달자" } } : { ok: false, error: "no_conversation" };
    };
    const h = await heardOf(f.ports.phone, `${CONV}#55`, via);
    expect(h).toMatchObject({ ok: true, heard: { ref: "feb30c2f60eed0ab2efa#55", from: OWNER, by: "가람", at: "2026-11-14T05:08:00.000Z", body: BODY, via: "0123456789abcdef0123#4" } });
    if (!h.ok) throw new Error(h.lines.join("\n"));
    expect(heardNotes(undefined, h.heard)).toContain("글쓴이 번호: 0000000000000b03\n서버 인용을 받은 곳: 대화 0123456789abcdef0123 차례 4");
    expect((await settleSaid(f.ports, { ref: `${CONV}#55`, via, settle: "intent", to: "rule:x.y" })).ok).toBe(true);
    expect(reads).toEqual(["0123456789abcdef0123", "0123456789abcdef0123"]);
    expect(f.marks).toEqual([{ conv: "0123456789abcdef0123", body: "대화 feb30c2f60eed0ab2efa 차례 55의 말을 원천 의도 rule:x.y에 넣었어요.", refs: ["said:feb30c2f60eed0ab2efa#55"], id: "said-feb30c2f60eed0ab2efa-55-intent-via-0123456789abcdef0123-4", toHuman: false }]);
  });
  it("본문 복사·refs·다른 출처·중복 출처·다른 작성자는 검증하거나 판정하지 않는다", async () => {
    for (const cites of [undefined, [{ ...citation, seq: 56 }], [citation, citation], [{ ...citation, from: "agent" }]]) {
      const f = fakes([{ ...delivery, body: BODY, refs: [`${CONV}#55`], cites }]);
      expect((await settleSaid(f.ports, { ref: `${CONV}#55`, via, settle: "intent", to: "rule:x.y" })).ok).toBe(false);
      expect(f.marks).toEqual([]);
      expect(f.files.size).toBe(0);
    }
  });
  it("고른 전달 글의 인용이 불완전하면 그 까닭으로 실패하고, 같은 대화의 다른 차례 원문 판정은 된다", async () => {
    const f = fakes([{ ...human, seq: 3 }, { ...delivery, cites: undefined, citesError: "대화 0123456789abcdef0123 차례 4의 서버 인용 원문이 불완전해요" }]);
    expect(await heardOf(f.ports.phone, `${CONV}#55`, via)).toEqual({ ok: false, lines: ["대화 0123456789abcdef0123 차례 4의 서버 인용 원문이 불완전해요"] });
    expect((await heardOf(f.ports.phone, "0123456789abcdef0123#3")).ok).toBe(true);
  });
});

describe("판정 없는 사람 글(openSaid)", () => {
  it("판정 글이 있는 차례는 빼고 보인다", async () => {
    const f = fakes([human, { seq: 56, from: OWNER, kind: "say", body: "절대 main에 바로 밀지 마", at: "2026-11-14T05:09:00.000Z" }, { seq: 57, from: "0000000000000b01", kind: "say", body: "넣었어요", at: "2026-11-14T05:09:30.000Z", refs: [`said:${CONV}#55`] }]);
    const r = await openSaid(f.ports, CONV, false);
    expect(r.ok).toBe(true);
    expect(r.lines.filter((l) => l.startsWith("- "))).toEqual([`- ${CONV}#56 (2026-11-14T05:09:00.000Z) 절대 main에 바로 밀지 마`]);
  });
});

describe("시작한 때(since)", () => {
  it("거른 목록은 이 기기가 보기 시작한 뒤의 글만, --all이면 그 전의 글까지", async () => {
    const f = fakes([human, { seq: 60, from: OWNER, kind: "say", body: "앞으로 늘 이렇게 해", at: "2026-11-14T06:00:00.000Z" }], undefined, "2026-11-14T05:30:00.000Z");
    expect((await openSaid(f.ports, CONV, false)).lines.filter((l) => l.startsWith("- ")).map((l) => l.split(" ")[1])).toEqual([`${CONV}#60`]);
    expect((await openSaid(f.ports, CONV, true)).lines.filter((l) => l.startsWith("- ")).map((l) => l.split(" ")[1])).toEqual([`${CONV}#55`, `${CONV}#60`]);
  });
});

describe("재기 계약", () => {
  it("said 이벤트에 글 칸을 섞으면 막는다", () => {
    expect(checkEvent({ kind: "said.settled", source: "cli", said: `${CONV}#55`, settle: "intent", found: "self", body: BODY }, SHAPE)).toContain("said.settled에 없는 칸 body");
    expect(checkEvent({ kind: "said.nudged", source: "hook", said: BODY }, SHAPE).length).toBe(1);
    expect(checkEvent({ kind: "said.nudged", source: "hook", said: `${CONV}#55` }, SHAPE)).toEqual([]);
    // 0.289.0 훅이 쌓아 둔 옛 모양(saids 목록)도 버리지 않고 받는다
    expect(checkEvent({ kind: "said.nudged", source: "hook", saids: [`${CONV}#55`] }, SHAPE)).toEqual([]);
    expect(checkEvent({ kind: "said.nudged", source: "hook", saids: [BODY] }, SHAPE).length).toBe(1);
  });
});
