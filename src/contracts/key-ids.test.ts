/** 키 이름 계약의 순수 부분 @intent principle:data.fixed-ids@1 */
import { describe, expect, it } from "vitest";
import { snapshotScope } from "../setup/adapters/snapshot";
import { KEY_IDS_ENV, keyIdOf } from "./key-ids";

describe("keyIdOf", () => {
  it("그 키 값의 이름만 돌려주고, 없거나 모양이 다르면 null", () => {
    const env = { [KEY_IDS_ENV]: JSON.stringify({ t1: "dna/doc-key-dna", t2: "", t3: 7 }) };
    expect(keyIdOf(env, "t1")).toBe("dna/doc-key-dna");
    expect(keyIdOf(env, "t2")).toBeNull();
    expect(keyIdOf(env, "t3")).toBeNull();
    expect(keyIdOf(env, "other")).toBeNull();
    expect(keyIdOf(env, "")).toBeNull();
    expect(keyIdOf({}, "t1")).toBeNull();
    expect(keyIdOf({ [KEY_IDS_ENV]: "not json" }, "t1")).toBeNull();
    expect(keyIdOf({ [KEY_IDS_ENV]: "[\"t1\"]" }, "0")).toBeNull();
    expect(keyIdOf({ [KEY_IDS_ENV]: "{}" }, "toString")).toBeNull();
  });
});

describe("snapshotScope", () => {
  it("이름이 있으면 주소·키와 상관없이 이름으로, 없으면 주소·키로 가른다", () => {
    expect(snapshotScope("http://127.0.0.1:1/o", "t1", "k")).toBe(snapshotScope("http://127.0.0.1:2/o", "t2", "k"));
    expect(snapshotScope("http://127.0.0.1:1/o", "t1", "k")).not.toBe(snapshotScope("http://127.0.0.1:1/o", "t1", "j"));
    expect(snapshotScope("https://docs.example", "t1")).not.toBe(snapshotScope("https://docs.example", "t1", "t1"));
    expect(snapshotScope("https://docs.example", "t1", null)).toBe(snapshotScope("https://docs.example", "t1"));
  });
});
