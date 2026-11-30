import { describe, expect, it } from "vitest";
import { configProblems } from "../domain/config";
import type { Shell } from "../ports";
import { runDerive } from "./derive";

const shell = (fail?: string) => {
  const calls: string[] = [];
  const s: Shell = { run: async (_c, args) => { calls.push(args[1]!); return args[1] === fail ? { ok: false, out: "boom" } : { ok: true, out: "" }; } };
  return { s, calls };
};

describe("derive: apply 뒤 저장소가 사본에서 만드는 파일", () => {
  it("선언한 명령을 차례로 셸에서 돌린다", async () => {
    const { s, calls } = shell();
    expect(await runDerive(s, ["npm run policy", "npm run x"])).toEqual({ ok: true, ran: ["npm run policy", "npm run x"] });
    expect(calls).toEqual(["npm run policy", "npm run x"]);
  });
  it("하나가 실패하면 멈추고 그 명령과 출력을 돌려준다", async () => {
    const { s, calls } = shell("npm run policy");
    expect(await runDerive(s, ["npm run policy", "npm run x"])).toEqual({ ok: false, ran: [], failed: "npm run policy", out: "boom" });
    expect(calls).toEqual(["npm run policy"]);
  });
  it("없으면 아무것도 돌리지 않는다", async () => {
    expect(await runDerive(shell().s)).toEqual({ ok: true, ran: [] });
  });
  it("선언 검사: 빈 명령은 틀렸다", () => {
    expect(configProblems({ project: { name: "x" }, derive: [" "] })).toContain("derive는 빈 줄 없는 명령 글의 목록이에요");
    expect(configProblems({ project: { name: "x" }, derive: ["npm run policy"] })).toEqual([]);
  });
});
