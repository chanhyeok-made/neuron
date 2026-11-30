import { describe, expect, it } from "vitest";
import { workflowNameOf } from "./workflow";

describe("워크플로 이름", () => {
  it("맨 위 name:을 읽고 따옴표를 벗긴다. 없으면 파일 경로", () => {
    expect(workflowNameOf(".github/workflows/ci.yml", "name: ci\non: push\njobs:\n  a:\n    name: 안쪽\n")).toBe("ci");
    expect(workflowNameOf(".github/workflows/t.yml", 'name: "Test web"\n')).toBe("Test web");
    expect(workflowNameOf(".github/workflows/x.yml", "on: push\n")).toBe(".github/workflows/x.yml");
  });
});
