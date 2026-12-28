/**
 * 맥락 싣기: 실리는 때마다 자리(늘은 지시 글 전문, 경로는 경로 규칙 + 색인, 부를 때는 색인). 경로 규칙을 Claude 규칙 파일로 풀고 사라진 파일을 지우는 것은 Claude 어댑터, 늘 실리는 .claude/rules 세기
 * @intent rule:neuron.context-size@1
 */
import { describe, expect, it } from "vitest";
import { snapshotOf } from "../../intent/format";
import type { NeuronConfig } from "./config";
import { planEdits } from "./edit";
import type { Facts } from "./facts";
import { alwaysLoaded, contextSection, contextsOf, pathRuleOf, pathsOf } from "./context-load";
import { intentModule } from "../modules/intent";
import { claude, RULES_DIR, ruleFile } from "../agents/claude";
import { emptySetup } from "./setup";

/** 모듈이 낸 경로 규칙을 Claude 어댑터가 푼 규칙 파일 고치기(폴더 목록은 사실에서) */
const claudeRuleEdits = (out: ReturnType<typeof intentModule.contribute>, f: Facts) => claude.edits({ ...emptySetup(), ...out.setup }, { name: "t" }, ["agents-md"], f.listed ?? {}).filter((e) => e.path.startsWith(RULES_DIR));

const BODY = `acme에서 일하려면 알아야 할 것.

## 맥락

### 제품
\`context:acme.product\` · 판 1

acme는 캘린더 + 할 일 앱이에요.

### 자연어 읽기
\`context:acme.capture\` · 판 2

글은 전용 입구에서만 읽어요.
- 따르는 원칙: \`principle:code.read-apart@1\`
- 실리는 때: 경로
- 경로: \`apps/web/lib/calc/capture*\`, fixtures/capture/**
- 한 줄: 적기 읽기와 만들기

### 온톨로지
\`context:acme.ontology\` · 판 1

그래프를 만드는 법.
- 실리는 때: 부를 때
- 한 줄: 영향 범위 보기

### 옛 설명
\`context:acme.old\` · 판 1

이제 안 맞아요.
- 상태: 안 씀
`;

describe("맥락 고르기", () => {
  it("실리는 때가 없으면 늘, 안 씀은 빼고, 경로 칸을 나눈다", () => {
    const { contexts, problems } = contextsOf(BODY);
    expect(problems).toEqual([]);
    expect(contexts.map((x) => [x.id, x.load, x.paths])).toEqual([
      ["context:acme.product", "늘", []],
      ["context:acme.capture", "경로", ["apps/web/lib/calc/capture*", "fixtures/capture/**"]],
      ["context:acme.ontology", "부를 때", []],
    ]);
    expect(pathsOf(" a ,\n`b/**` ")).toEqual(["a", "b/**"]);
  });

  it("경로 없는 경로 맥락은 늘로 싣고 알린다", () => {
    const r = contextsOf("### x\n`context:a.b` · 판 1\n\n글\n- 실리는 때: 경로\n");
    expect(r.contexts[0]!.load).toBe("늘");
    expect(r.problems[0]).toContain("경로가 없어요");
  });

  it("글 안의 목록은 제 줄을 지키고 관계 줄은 글에 섞이지 않는다", () => {
    const x = contextsOf("### 층\n`context:a.layers` · 판 1\n\n폴더가 층이다.\n- 계산: core\n- 데이터: data\n이어지는 글.\n- 따르는 원칙: `principle:code.pure-largest`\n").contexts[0]!;
    expect(x.text).toBe("폴더가 층이다.\n- 계산: core\n- 데이터: data 이어지는 글.");
    expect(x.links.map((l) => l.to)).toEqual(["principle:code.pure-largest"]);
  });

  it("지시 글에는 늘의 전문과 그때 읽는 것의 색인만", () => {
    const s = contextSection(contextsOf(BODY).contexts);
    expect(s).toContain("### 제품\n`context:acme.product` · 판 1\n\nacme는 캘린더 + 할 일 앱이에요.");
    expect(s).not.toContain("글은 전용 입구에서만");
    // 경로는 그대로, 길면 몇 곳인지만(경로는 show 글에 있다). 하네스 이름·파일 자리는 적지 않는다
    expect(s).toContain("- **자연어 읽기** `context:acme.capture` 경로: `apps/web/lib/calc/capture*`, `fixtures/capture/**` — 적기 읽기와 만들기");
    const many = contextsOf(BODY.replace("- 경로: `apps/web/lib/calc/capture*`, fixtures/capture/**", "- 경로: apps/web/lib/calc/capture/a/**, apps/web/lib/calc/capture/b/**, apps/web/lib/calc/capture/c/**")).contexts;
    expect(contextSection(many)).toContain("`context:acme.capture` 경로: 3곳(show에 있어요)");
    expect(s).toContain("- **온톨로지** `context:acme.ontology` — 영향 범위 보기");
    expect(s).not.toContain(".claude");
    expect(s).not.toContain("Claude");
    expect(s).not.toContain("옛 설명");
  });

  it("Claude 규칙 파일은 paths 머리말과 전문(관계까지)", () => {
    const x = contextsOf(BODY).contexts[1]!;
    const t = ruleFile(pathRuleOf(x, "doc-1", 3, "경로 맥락"));
    expect(t.startsWith('---\npaths:\n  - "apps/web/lib/calc/capture*"\n  - "fixtures/capture/**"\n---\n')).toBe(true);
    expect(t).toContain("# 자연어 읽기\n`context:acme.capture` · 판 2\n\n글은 전용 입구에서만 읽어요.\n- 따르는 원칙: `principle:code.read-apart@1`");
    expect(alwaysLoaded(t)).toBe(false);
    expect(alwaysLoaded("# 늘 실리는 규칙\n")).toBe(true);
    expect(alwaysLoaded("---\ndescription: x\n---\n본문")).toBe(true);
  });
});

describe("intent 모듈의 맥락", () => {
  const c: NeuronConfig = {
    project: { name: "t" },
    agents: ["claude", "agents-md"],
    intent: { source: { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" }, dir: "intents", docs: [{ topic: "ctx", doc: "doc-1" }], code: { roots: ["src"], test: "\\.test\\.ts$" }, contexts: ["ctx"] },
  };
  const facts = (files: Record<string, string>): Facts => ({ docs: {}, docErrors: {}, files: { "intents/ctx.md": snapshotOf("doc-1", 4, BODY), ...files }, listed: { [RULES_DIR]: Object.keys(files).filter((p) => p.startsWith(`${RULES_DIR}/`)) }, bundled: {}, remote: {}, secrets: { K: true }, tools: [] });

  it("맥락 칸을 지시에 싣고, 경로 맥락 파일을 만들고, 사라진 것은 지운다", () => {
    const stale = `${RULES_DIR}/acme.gone.md`;
    const f = facts({ [stale]: "옛 파일" });
    const out = intentModule.contribute(c, f);
    const section = out.setup!.sections!.find((s) => s.id === "context-ctx")!;
    expect(section.title).toBe("맥락: ctx (판 4)");
    expect(out.edits!.some((e) => e.path.startsWith(".claude"))).toBe(false);
    expect(out.setup!.pathRules!.map((r) => [r.name, r.paths])).toEqual([["acme.capture", ["apps/web/lib/calc/capture*", "fixtures/capture/**"]]]);
    const changes = planEdits(claudeRuleEdits(out, f), (p) => (f.files[p] as string | undefined) ?? null);
    expect(changes.map((x) => [x.path, x.kind])).toEqual([[`${RULES_DIR}/acme.capture.md`, "create"], [stale, "delete"]]);
  });

  it("하네스가 무엇이든 모듈은 같은 경로 규칙을 내고 파일은 만들지 않는다(파일은 경로로 싣는 하네스 어댑터 몫)", () => {
    const out = intentModule.contribute({ ...c }, facts({}));
    expect(out.setup!.pathRules).toEqual(intentModule.contribute(c, facts({})).setup!.pathRules);
    expect(out.edits!.some((e) => e.path.startsWith(".claude"))).toBe(false);
  });

  it("선언 검사: 맥락 topic은 docs에 있고 규칙 층과 겹치지 않는다", () => {
    const i = c.intent!;
    expect(intentModule.problems!({ ...c, intent: { ...i, contexts: ["nope"] } }, [])).toContain("intent.contexts nope가 intent.docs에 없어요");
    expect(intentModule.problems!({ ...c, intent: { ...i, agentRules: ["ctx"] } }, []).some((p) => p.includes("다른 층"))).toBe(true);
  });
});

describe("스펙·안내도 실리는 때로 싣는다", () => {
  const SPEC = `화면 스펙.

## 규칙

### 기다리지 않는다
\`rule:draw.no-wait\` · 판 1

기기가 그릴 수 있는 것은 데이터를 기다리지 않아요.
- 실리는 때: 경로
- 경로: apps/web/app/**/*.tsx
- 한 줄: 틀은 바로

### 문구는 해요체로 짧게
\`rule:copy.tone\` · 판 1

화면 문구는 해요체로 짧게 써요.
- 실리는 때: 늘

### 시험으로만
\`rule:draw.quiet\` · 판 1

실리는 때가 없어 지시에 싣지 않아요.
`;
  const c: NeuronConfig = {
    project: { name: "t" },
    agents: ["claude", "agents-md"],
    intent: { source: { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" }, dir: "intents", docs: [{ topic: "screens", doc: "doc-s", layer: "spec" }], code: { roots: ["src"], test: "\\.test\\.ts$" } },
  };
  const f: Facts = { docs: {}, docErrors: {}, files: { "intents/screens.md": snapshotOf("doc-s", 2, SPEC) }, listed: { [RULES_DIR]: [] }, bundled: {}, remote: {}, secrets: { K: true }, tools: [] };

  it("실리는 때를 적은 의도만 스펙 칸에, 경로면 규칙 파일", () => {
    const out = intentModule.contribute(c, f);
    const s = out.setup!.sections!.find((x) => x.id === "spec-screens")!;
    expect(s.title).toBe("스펙: screens (판 2)");
    expect(s.body).toContain("### 문구는 해요체로 짧게");
    expect(s.body).toContain("### 그때 읽는 스펙");
    expect(s.body).toContain("**기다리지 않는다** `rule:draw.no-wait` 경로: `apps/web/app/**/*.tsx` — 틀은 바로");
    expect(s.body).not.toContain("rule:draw.quiet");
    expect(claudeRuleEdits(out, f).map((e) => e.path)).toEqual([`${RULES_DIR}/draw.no-wait.md`]);
  });

  it("실리는 때를 적은 의도가 없으면 칸도 없다", () => {
    const g: Facts = { ...f, files: { "intents/screens.md": snapshotOf("doc-s", 2, "글만\n\n### 조용히\n`rule:a.b` · 판 1\n\n글") } };
    expect(intentModule.contribute(c, g).setup!.sections!.some((x) => x.id === "spec-screens")).toBe(false);
  });
});

describe("프로젝트 규칙도 실리는 때를 적은 행은 색인으로", () => {
  const RULES = `저장소 규칙.

## 규칙

### 시뮬레이터는 나눠 쓴다
\`rule:t.sim\` · 판 1

시뮬레이터는 sim.sh claim으로 잡아요. 길게 적은 절차예요.
- 실리는 때: 경로
- 경로: apps/ios/**
- 한 줄: claim·release

### 오래 남는 결정
\`rule:t.vault\` · 판 1

비밀은 금고 한 곳에.
- 실리는 때: 부를 때

### 늘 지킬 것
\`rule:t.checks\` · 판 2

올리기 전에 검사를 돌려요.
`;
  const c: NeuronConfig = {
    project: { name: "t" },
    agents: ["claude", "agents-md"],
    intent: { source: { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" }, dir: "intents", docs: [{ topic: "rules", doc: "doc-r" }], agentRules: ["rules"], code: { roots: ["src"], test: "\\.test\\.ts$" } },
  };
  const f: Facts = { docs: {}, docErrors: {}, files: { "intents/rules.md": snapshotOf("doc-r", 3, RULES) }, listed: { [RULES_DIR]: [`${RULES_DIR}/t.sim.md`, `${RULES_DIR}/gone.md`] }, bundled: {}, remote: {}, secrets: { K: true }, tools: [] };

  it("적지 않은 행은 그대로 전문, 경로·부를 때인 행은 빼고 색인 한 줄, 경로면 규칙 파일(이미 있는 파일은 지우지 않는다)", () => {
    const out = intentModule.contribute(c, f);
    const s = out.setup!.sections!.find((x) => x.id === "rules-rules")!;
    expect(s.body).toContain("올리기 전에 검사를 돌려요.");
    expect(s.body).not.toContain("길게 적은 절차");
    expect(s.body).not.toContain("비밀은 금고 한 곳에.");
    expect(s.body).toContain("### 그때 읽는 규칙");
    expect(s.body).toContain("**시뮬레이터는 나눠 쓴다** `rule:t.sim` 경로: `apps/ios/**` — claim·release");
    expect(s.body).toContain("**오래 남는 결정** `rule:t.vault`");
    const rules = claudeRuleEdits(out, f);
    expect(rules.map((e) => [e.path, !!e.remove])).toEqual([[`${RULES_DIR}/t.sim.md`, false], [`${RULES_DIR}/gone.md`, true]]);
  });

  it("실리는 때를 적은 행이 없으면 예전 그대로(전문만)", () => {
    const g: Facts = { ...f, files: { "intents/rules.md": snapshotOf("doc-r", 3, RULES.replace(/- 실리는 때: .*\n/g, "").replace(/- 경로: .*\n/g, "")) } };
    const s = intentModule.contribute(c, g).setup!.sections!.find((x) => x.id === "rules-rules")!;
    expect(s.body).toContain("길게 적은 절차");
    expect(s.body).not.toContain("그때 읽는");
  });
});
