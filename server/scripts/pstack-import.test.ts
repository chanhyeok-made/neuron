/** pstack 들이기 계획: 원본 파일마다 항목 하나 또는 뺀 까닭 하나, 실행되는 것은 꺼짐, 같은 id는 실패 */
import { describe, expect, it } from "vitest";
import { countByKind, plan } from "./pstack-import";

const C = "Copyright (c) 2026 Someone";
const f = (path: string, text: string | null = `---\nname: x\ndescription: ${path} 설명\n---\n본문`) => ({ path, text });

describe("pstack 들이기 계획", () => {
  it("원본 수 = 들임 + 뺌이고, 종류·꺼짐·출처가 경로에서 정해진다", () => {
    const p = plan([
      f("skills/principle-fix-root-causes/SKILL.md"),
      f("skills/poteto-mode/SKILL.md"),
      f("skills/poteto-mode/playbooks/bug-fix.md", "# Bug fix\n본문"),
      f("skills/poteto-mode/scripts/bootstrap.ts", "export {}"),
      f("skills/statechart/scripts/test/corpus/A/a.tla", "x"),
      f("agents/helper.md"),
      f("docs/guide/images/a.jpg", null),
    ], "abc", C);
    expect([p.total, p.items.length, p.excluded.length]).toEqual([7, 5, 2]);
    expect(countByKind(p.items)).toEqual({ principle: 1, skill: 1, playbook: 1, file: 1, agent: 1 });
    const by = Object.fromEntries(p.items.map((i) => [i.id, i]));
    expect(by["pstack:principle:fix-root-causes"]!.line).toBe("skills/principle-fix-root-causes/SKILL.md 설명");
    expect(by["pstack:principle:fix-root-causes"]!.body.state).toBeUndefined();
    expect(by["pstack:playbook:bug-fix"]!.line).toBe("Bug fix");
    expect(["pstack:skill:poteto-mode", "pstack:agent:helper", "pstack:file:skills:poteto-mode:scripts:bootstrap.ts"].map((id) => by[id]!.body.state)).toEqual(["off", "off", "off"]);
    expect(by["pstack:file:skills:poteto-mode:scripts:bootstrap.ts"]!.body.partOf).toBe("pstack:skill:poteto-mode");
    expect(by["pstack:agent:helper"]!.body.source).toEqual({ repo: "cursor/plugins", commit: "abc", path: "pstack/agents/helper.md", license: "MIT", copyright: C });
  });
  it("두 경로가 같은 id가 되면 짐작하지 않고 실패한다", () => {
    expect(() => plan([f("docs/x/A.md", "a"), f("docs/x/a.md", "b")], "abc", C)).toThrow(/같은 id/);
  });
});
