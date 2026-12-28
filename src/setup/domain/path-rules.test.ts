import { describe, expect, it } from "vitest";
import { changedOfStatus, pathsOfRuleFile, unreadPathRules } from "./glob";

// @intent rule:neuron.checks-guard@1
describe("안 읽고 고친 경로 규칙", () => {
  it("규칙 파일의 paths 머리말을 읽고, 없으면 빈 목록이다", () => {
    expect(pathsOfRuleFile('---\npaths:\n  - "db/**"\n  - src/*.ts\ntitle: x\n---\n본문')).toEqual(["db/**", "src/*.ts"]);
    expect(pathsOfRuleFile("머리말 없음")).toEqual([]);
    expect(pathsOfRuleFile("---\ntitle: x\n---\n")).toEqual([]);
  });

  it("git status에서 바뀐 파일을 읽고, 이름 바꿈은 새 이름이다", () => {
    expect(changedOfStatus(" M db/001.sql\n?? new.ts\nR  old.ts -> moved.ts\n")).toEqual(["db/001.sql", "new.ts", "moved.ts"]);
  });

  it("세션 전에 바뀐 파일과 이미 읽은·막은 규칙은 빼고 막는다", () => {
    const rules = [{ id: "rule:a", paths: ["db/**"] }, { id: "rule:b", paths: ["src/**"] }, { id: "rule:c", paths: ["docs/**"] }];
    expect(unreadPathRules(["db/001.sql", "src/x.ts", "README.md"], ["src/x.ts"], rules, new Set())).toEqual([{ id: "rule:a", file: "db/001.sql" }]);
    expect(unreadPathRules(["db/001.sql"], [], rules, new Set(["rule:a"]))).toEqual([]);
  });
});
