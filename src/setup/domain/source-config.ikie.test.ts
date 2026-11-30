/** 원천 선언(ikie 종류): 종류를 비우면 ikie, 비운 칸은 지금 값, 이식한 저장소의 옛 선언은 그대로, 틀린 칸은 멈춘다 */
import { describe, expect, it } from "vitest";
import { SOURCE_KINDS } from "../../__fixtures__/example-assembly";
import { IKIE_DEFAULTS } from "../../source/adapters/ikie-kind";
import { resolveSource as resolveWith, sourceOf as sourceWith } from "./source-config";

const resolveSource = (d: unknown) => resolveWith(d, SOURCE_KINDS);
const sourceOf = (d: unknown) => sourceWith(d, SOURCE_KINDS);

const OLD = { origin: "https://ikie.app", docPath: "/api/v1/agent/docs/{id}", rowsPath: "/api/v1/agent/docs/{id}/rows?body=true", header: "x-ikie-key", keyEnv: "IKIE_AGENT_KEY" };

describe("원천 선언", () => {
  it("이식한 저장소의 선언(칸을 모두 적은 ikie)은 한 글자도 바뀌지 않는다", () => {
    expect(sourceOf(OLD)).toEqual(OLD);
    const noRows = { origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" };
    // 행 길을 적지 않은 옛 선언에 행 길을 지어 넣지 않는다(그 원천이 낸다고 짐작하지 않는다)
    expect(sourceOf(noRows)).toEqual(noRows);
  });
  // ikie(default)는 푼 설정에 kind를 싣지 않는다: 푼 설정을 그대로 내는 곳(선언 JSON·세션 설정)이 옛 판과 같게. 다른 종류는 kind를 싣는다(어댑터를 그것으로 고른다)
  it("kind만 적거나 비우면 ikie의 지금 값이고, 적은 칸은 그 값이 이긴다", () => {
    expect(sourceOf({ kind: "ikie" })).toEqual({ ...IKIE_DEFAULTS });
    expect(sourceOf({})).toEqual({ ...IKIE_DEFAULTS });
    expect(sourceOf({ kind: "ikie", origin: "https://ikie.acme.test", keyEnv: "ACME_KEY" })).toMatchObject({ origin: "https://ikie.acme.test", keyEnv: "ACME_KEY", docPath: IKIE_DEFAULTS.docPath });
  });
  it("해석기가 없는 종류와 틀린 칸은 짐작하지 않고 까닭을 적어 멈춘다", () => {
    expect(resolveSource({ kind: "ikie", origin: "ikie.app" })).toMatchObject({ ok: false });
    expect(resolveSource({ kind: "ikie", header: 3 })).toMatchObject({ ok: false });
  });
});
