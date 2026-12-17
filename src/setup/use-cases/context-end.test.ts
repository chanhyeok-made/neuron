/** 끝 훅 맥락 쌓기: 맥락 책에만 한 줄, 겹치면 안 쓰고, 실패는 까닭과 함께 @intent concept:context@1 */
import { expect, it } from "vitest";
import { lineOf, staleLine } from "../domain/context-extract";
import { type ContextSink, contextEnd, contextEndLine, settled } from "./context-end";

const usage = { inputTokens: 1200, outputTokens: 40, costUsd: 0.0014 };
const long = "[사람] 해파리 이야기를 했어요. ".repeat(30);
const sinkOf = (recent: string) => {
  const added: string[] = [];
  const sink: ContextSink = { recent: async () => ({ ok: true, text: recent }), add: async (l) => { added.push(l); return { ok: true, id: `b:c-${added.length}` }; } };
  return { sink, added };
};
const modelSays = (text: string) => ({ turn: async () => ({ text, usage }) });

it("모델이 낸 일화 한 줄을 맥락 책에 쓰고, 쓴 양을 보고에 싣는다", async () => {
  const { sink, added } = sinkOf("");
  const r = await contextEnd(long, sink, modelSays('{"line": "미나와 해파리 이야기, 사진을 보여 주기로 하고 끝남"}'));
  expect(added).toEqual(["미나와 해파리 이야기, 사진을 보여 주기로 하고 끝남"]);
  expect(settled(r)).toBe(true);
  expect(contextEndLine(r)).toBe("맥락을 적었어요: 미나와 해파리 이야기, 사진을 보여 주기로 하고 끝남 (b:c-1) (입력 1200·출력 40 토큰, $0.00140)");
});

it("최근 맥락과 같은 줄은 쓰지 않고, 짧은 기록은 모델을 부르지 않고 다음 끝으로 미룬다", async () => {
  const { sink, added } = sinkOf("- 2026-12-16 미나와 해파리 이야기, 사진을 보여 주기로 하고 끝남");
  expect(await contextEnd(long, sink, modelSays('{"line": "미나와 해파리 이야기, 사진을 보여 주기로 하고 끝남"}'))).toMatchObject({ kind: "skipped" });
  const short = await contextEnd("[사람] 안녕", sink, { turn: async () => { throw new Error("부르면 안 돼요"); } });
  expect(short).toEqual({ kind: "short", chars: 7 });
  expect(settled(short)).toBe(false);
  expect(added).toEqual([]);
});

it("답 모양이 틀리거나 책에 못 쓰면 실패로 알리고 커서를 옮기지 않는다", async () => {
  const bad = await contextEnd(long, sinkOf("").sink, modelSays("적을 게 없네요"));
  expect(bad).toMatchObject({ kind: "failed" });
  expect(settled(bad)).toBe(false);
  const refused: ContextSink = { recent: async () => ({ ok: true, text: "" }), add: async () => ({ ok: false, why: "neuron 403: 번호 책은 그 번호만 읽고 써요" }) };
  const r = await contextEnd(long, refused, modelSays('{"line": "준과 일정 이야기"}'));
  expect(r).toMatchObject({ kind: "failed", why: "맥락 책에 쓰지 못했어요: neuron 403: 번호 책은 그 번호만 읽고 써요" });
});

it("답 읽기: 빈 글은 적을 일이 없음, 머리 붙은 최근 줄과도 견준다", () => {
  expect(lineOf('```json\n{"line": "  "}\n```')).toEqual({ ok: true, line: null });
  expect(lineOf('{"line": 3}')).toMatchObject({ ok: false });
  expect(staleLine("준과 일정 이야기", "- 2026-12-01 준과 일정 이야기")).not.toBeNull();
  expect(staleLine("준과 저녁 메뉴 이야기, 다음 주에 다시 보기로 함", "- 2026-12-01 미나와 해파리 이야기")).toBeNull();
});
