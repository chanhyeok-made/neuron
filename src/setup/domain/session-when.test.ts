/** 세션의 적용 조건: 같은 저장소의 세션마다 실리는 의도가 다르다(세션 설정 when + 선언 intent.when) @intent principle:code.api-compat@3 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { sessionConfigOf } from "../../contracts/session-config";
import { agentLoads } from "../../intent/format";
import { type NeuronConfig, withSessionWhen } from "./config";
import { contextsOf } from "./context-load";

const base = { project: { name: "x" }, intent: { source: { origin: "https://o", docPath: "/d/{id}", header: "h", keyEnv: "K" }, dir: "intents", docs: [] } } as unknown as NeuronConfig;
// 공통 하나, 역할 A·B 하나씩, 저장소 조건(서버) 하나
const BODY = [
  "### 공통",
  "`rule:x.common` · 판 1",
  "",
  "늘 지킨다.",
  "",
  "### A의 것",
  "`rule:x.a` · 판 1",
  "",
  "A만.",
  "- 적용 조건: role-a",
  "",
  "### B의 것",
  "`rule:x.b` · 판 1",
  "",
  "B만.",
  "- 적용 조건: role-b",
  "",
  "### 서버",
  "`rule:x.server` · 판 1",
  "",
  "서버면.",
  "- 적용 조건: 서버",
].join("\n");
const loads = (c: NeuronConfig) => agentLoads(BODY, c.intent?.when ? { when: new Set(c.intent.when) } : {});
const how = (c: NeuronConfig) => Object.fromEntries(loads(c).loads.map((l) => [l.id, l.how]));

describe("세션 설정 when", () => {
  it("모양: 조건 이름 목록만 받고, 틀리면 분명히 실패한다", () => {
    const ok = sessionConfigOf(JSON.stringify({ projectId: "p", when: ["role-a", " role-a ", "서버"] }));
    expect(ok.kind === "ok" && ok.config.when).toEqual(["role-a", "서버"]);
    for (const when of ["role-a", [""], ["a,b"], ["a·b"], [3]]) expect(sessionConfigOf(JSON.stringify({ projectId: "p", when })).kind).toBe("bad");
    const none = sessionConfigOf(JSON.stringify({ projectId: "p" }));
    expect(none.kind === "ok" && "when" in none.config).toBe(false);
  });
  it("when이 없는 세션은 지금과 똑같다(옛 자리와 새 dna가 같이 도는 동안)", () => {
    expect(withSessionWhen(base, undefined)).toBe(base);
    expect(withSessionWhen(base, [])).toBe(base);
    expect(how(base)).toEqual({ "rule:x.common": "full", "rule:x.a": "full", "rule:x.b": "full", "rule:x.server": "full" });
  });
  it("when이 있으면 공통과 자기 조건만 전문, 나머지는 id 한 줄이고 걸린 조건이 그 줄에 적힌다", () => {
    const declared = { ...base, intent: { ...base.intent!, when: ["서버"] } } as NeuronConfig;
    const a = withSessionWhen(declared, ["role-a"]);
    expect(a.intent!.when).toEqual(["서버", "role-a"]);
    expect(how(a)).toEqual({ "rule:x.common": "full", "rule:x.a": "full", "rule:x.b": "skipped", "rule:x.server": "full" });
    expect(loads(a).text).toContain("이 세션의 적용 조건(서버·role-a)에 맞지 않아 싣지 않은 것: `rule:x.b`");
    expect(how(withSessionWhen(declared, ["role-b"]))).toMatchObject({ "rule:x.a": "skipped", "rule:x.b": "full" });
  });
  it("선언에 when이 없으면 세션 조건만으로 거른다(조건이 붙은 다른 행도 id만)", () => {
    expect(how(withSessionWhen(base, ["role-a"]))).toEqual({ "rule:x.common": "full", "rule:x.a": "full", "rule:x.b": "skipped", "rule:x.server": "skipped" });
  });
});

describe("맥락·스펙·나중에 싣는 규칙도 같은 적용 조건을 본다", () => {
  // 실리는 때를 적은 행(스펙·부를 때 규칙)과 맥락 행: agentLoads가 아니라 contextsOf로 실린다
  const LATER = [
    "### 공통 스펙", "`concept:x.common` · 판 1", "", "모두.", "- 실리는 때: 부를 때", "",
    "### A의 스펙", "`concept:x.a` · 판 1", "", "A만.", "- 실리는 때: 경로", "- 경로: src/a/**", "- 적용 조건: role-a", "",
    "### B의 스펙", "`concept:x.b` · 판 1", "", "B만.", "- 실리는 때: 늘", "- 적용 조건: role-b",
  ].join("\n");
  const ids = (when?: string[]) => contextsOf(LATER, { explicit: true, ...(when ? { when: new Set(when) } : {}) }).contexts.map((x) => x.id);
  it("조건이 없으면 모두, 있으면 공통과 자기 조건의 행만(경로 규칙·색인에도 남의 것이 실리지 않는다)", () => {
    expect(ids()).toEqual(["concept:x.common", "concept:x.a", "concept:x.b"]);
    expect(ids(["role-a"])).toEqual(["concept:x.common", "concept:x.a"]);
    expect(ids(["서버", "role-b"])).toEqual(["concept:x.common", "concept:x.b"]);
  });
});
