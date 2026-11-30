/** 주인 지도를 전화망에 올리기: 목록 만들기·열쇠 모양·답 판정(워크플로가 계약의 열쇠 자리를 쓰나는 그 워크플로를 가진 저장소의 시험) @intent concept:product@2 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { ProductsJson } from "../directory";
import { ORG } from "./org";
import { PHONE_URL_ENV, phoneUrlOf, receiversConfigOf, receiversKeyProblem, receiversOf, receiversVerdict } from "./receivers";

// 시험 조직 값은 전화망을 쓴다: 없으면 시험이 먼저 붉다
const R = receiversConfigOf(ORG)!;

const HUMAN = "0000000000000b03";
const table = (...owners: string[]): ProductsJson => ({ format: 1, source: "s", revision: 1, products: owners.map((owner, i) => ({ id: `id${i}`, name: `p${i}`, owner, relies: [], projects: [] })) });

describe("receiversOf", () => {
  it("주인 번호를 겹치지 않게 모으고 사람 번호 자신은 뺀다", () => {
    expect(receiversOf(table("0000000000000b02", "0000000000000b01", "0000000000000b02", HUMAN), HUMAN, {})).toEqual({ ok: true, agents: ["0000000000000b01", "0000000000000b02"] });
  });
  it("제품 주인이 아닌 받는 번호(services)도 겹치지 않게 함께 싣는다", () => {
    expect(receiversOf(table("0000000000000b02", "0000000000000b01"), HUMAN, { "0000000000000b04": "문지기", "0000000000000b01": "겹침" })).toEqual({ ok: true, agents: ["0000000000000b01", "0000000000000b02", "0000000000000b04"] });
  });
  it("조직 값 phone.services의 받는 번호가 모두 있어 매일 올릴 때도 빠지지 않는다", () => {
    const r = receiversOf(table("0000000000000b01"), HUMAN, R.services);
    expect(Object.keys(R.services).length).toBeGreaterThan(0);
    for (const n of Object.keys(R.services)) expect(r.ok && r.agents).toContain(n);
  });
  it("받는 번호 모양이 틀렸거나 사람 번호 자신이면 보내지 않는다", () => {
    expect(receiversOf(table("0000000000000b01"), HUMAN, { "4c27": "짧음" }).ok).toBe(false);
    expect(receiversOf(table("0000000000000b01"), HUMAN, { [HUMAN]: "사람" }).ok).toBe(false);
  });
  it("제품 주인이 0개면 받는 번호가 있어도 보내지 않는다(표를 못 읽은 것)", () => {
    expect(receiversOf(table(), HUMAN, {}).ok).toBe(false);
    expect(receiversOf(table(HUMAN), HUMAN, {}).ok).toBe(false);
  });
  it("번호 모양이 틀린 주인이 있으면 보내지 않는다", () => {
    const r = receiversOf(table("0000000000000b01", ""), HUMAN, {});
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("p1(없음)");
  });
});

describe("receiversKeyProblem", () => {
  it("없거나 빈칸·줄바꿈이 붙으면 까닭을 밝힌다", () => {
    expect(receiversKeyProblem(undefined, R)).toContain(R.keySecret);
    expect(receiversKeyProblem("", R)).toContain(R.keySecret);
    expect(receiversKeyProblem("ab\n", R)).toContain("줄바꿈");
    expect(receiversKeyProblem("a".repeat(64), R)).toBeNull();
  });
  it("App이 없는 조직(환경 없음)이면 Actions 비밀을 보라고 한다", () => {
    expect(receiversKeyProblem(undefined, { ...R, environment: null })).toContain("Actions 비밀");
  });
});

describe("receiversVerdict", () => {
  it("2xx이고 ignored가 비면 초록(같은 목록도)", () => {
    expect(receiversVerdict(200, { agents: ["a"], at: "t", by: "key:x", changed: true, ignored: [] })).toMatchObject({ ok: true, message: expect.stringContaining("올렸어요") });
    expect(receiversVerdict(200, { agents: ["a"], changed: false, ignored: [] })).toMatchObject({ ok: true, message: expect.stringContaining("그대로") });
  });
  it("못 받은 번호가 있으면 빨강", () => {
    const v = receiversVerdict(200, { agents: ["a"], changed: true, ignored: [{ number: "b", reason: "not_my_agent" }] });
    expect(v.ok).toBe(false);
    expect(v.message).toContain("b(not_my_agent)");
  });
  it("2xx가 아니거나 모양이 다르면 빨강", () => {
    expect(receiversVerdict(400, { error: "no_receivers" })).toMatchObject({ ok: false, message: expect.stringContaining("no_receivers") });
    expect(receiversVerdict(401, "unauthorized").ok).toBe(false);
    expect(receiversVerdict(200, { agents: ["a"] }).ok).toBe(false);
  });
});

describe("phoneUrlOf", () => {
  it("실행 곳의 설정에서 주소를 받고 끝의 /를 뗀다", () => {
    expect(phoneUrlOf({ [PHONE_URL_ENV]: "https://phone.example/" })).toEqual({ ok: true, url: "https://phone.example" });
    expect(phoneUrlOf({ [PHONE_URL_ENV]: "http://127.0.0.1:8787" })).toEqual({ ok: true, url: "http://127.0.0.1:8787" });
  });
  it("없으면 짐작하지 않고 까닭을 돌려준다", () => {
    expect(phoneUrlOf({})).toMatchObject({ ok: false, error: expect.stringContaining(PHONE_URL_ENV) });
    expect(phoneUrlOf({ [PHONE_URL_ENV]: "" }).ok).toBe(false);
  });
  it("http(s) 주소 모양이 아니거나 빈칸이 붙으면 까닭을 돌려준다", () => {
    expect(phoneUrlOf({ [PHONE_URL_ENV]: "phone.example" }).ok).toBe(false);
    expect(phoneUrlOf({ [PHONE_URL_ENV]: "https://phone.example\n" }).ok).toBe(false);
  });
});

describe("receiversConfigOf", () => {
  it("조직 값에 phone이 없으면 올릴 곳이 없다(null)", () => {
    expect(receiversConfigOf({ phone: undefined, app: undefined } as never)).toBeNull();
  });
});
