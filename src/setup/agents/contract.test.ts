/**
 * 5층 하네스 어댑터 계약: 같은 가운데 설정을 모든 어댑터에 똑같이 넣고, 지시 글·훅·허락이 어댑터가 밝힌 만큼 실리나 본다.
 * 깐 조립의 어댑터를 모두 본다: 새 하네스 어댑터는 조립(우리 것은 src/our/harnesses.ts)에 더하기만 하면 이 시험을 받는다(구성도 문서 14df4ee6 7절 4b). 다른 조립도 그 조립의 어댑터로 같은 시험을 받는다
 * @intent principle:code.ports-adapters@1 principle:code.declared-implemented@1
 */
import { describe, expect, it } from "vitest";
import { planEdits } from "../domain/edit";
import type { AgentSetup } from "../domain/setup";
import type { AgentAdapter } from "../domain/agent";
import { assembly, harnessIds } from "../../assembly";

const AGENTS = assembly().harnesses.agents;

const setup: AgentSetup = {
  sections: [{ id: "rules", title: "프로젝트 규칙", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "- **원천에서 고친다** `rule:x.fix-at-source`\n- **기억보다 검사** `rule:x.check`" }],
  context: { always: [{ id: "rule:x.fix-at-source", from: "rules", how: "full" }], byPath: [], onCall: [{ id: "rule:x.check", from: "rules", how: "index" }] },
  pathRules: [],
  hooks: [
    { by: "m", judge: "memory", event: "session-start", run: ".dna/m.mjs start" },
    { by: "m", judge: "one-project", event: "before-edit", run: ".dna/a.mjs place", needs: ["edits"] },
    { by: "m", judge: "memory", event: "after-edit", run: ".dna/m.mjs mirror", needs: ["edits", "memory"] },
    { by: "m", judge: "path-rules", event: "stop", run: ".dna/a.mjs paths" },
  ],
  allow: ["node .dna/a.mjs show"],
  permissions: { allow: ["Bash(npm test)"], deny: [], ask: [] },
};

const filesOf = (adapters: readonly AgentAdapter[]) => Object.fromEntries(planEdits(adapters.flatMap((a) => a.edits(setup, { name: "p" }, [])), () => null).map((c) => [c.path, c.text]));

// 하네스는 저를 섬기는 어댑터를 모두 받는다(compose harnessesOf): 지시 글은 다른 어댑터가 세운 파일에서 읽을 수도 있다(구현 예 pi는 agents-md의 글을 읽는다)
describe.each(harnessIds())("하네스 계약: %s", (harness) => {
  const adapters = Object.values(AGENTS).filter((a) => a.serves.includes(harness));
  const files = filesOf(adapters);

  it("묶음의 의도가 그 하네스가 세션마다 읽는 글에 다 실린다", () => {
    const read = adapters.flatMap((a) => a.channels((path) => files[path] ?? null, () => [], [])).map((ch) => ch.text).join("\n");
    for (const { id } of [...setup.context!.always, ...setup.context!.onCall]) expect(read).toContain(id);
  });
});

describe.each(Object.values(AGENTS))("어댑터 계약: $id", (adapter) => {
  const files = filesOf([adapter]);
  const all = Object.values(files).join("\n");

  it("훅을 다는 어댑터는 제가 줄 수 있는 사실의 훅을 모두 달고, 못 주는 사실의 훅은 달지 않는다", () => {
    if (!adapter.hookShape) return;
    for (const h of setup.hooks) {
      const can = (h.needs ?? []).every((n) => adapter.hookShape!.provides.includes(n));
      expect(all.includes(h.run), `${adapter.id} ${h.run}`).toBe(can);
    }
  });

  it("허락은 설치한다고 밝힌 어댑터만 쓴다", () => {
    expect(all.includes("Bash(npm test)")).toBe(adapter.permissions);
  });
});
