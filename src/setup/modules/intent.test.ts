/** 전역 문서의 예전 id(글 문서) → 지금 id(데이터베이스): 선언에 예전 id를 적은 저장소도 새 원천을 읽는다(옮기는 동안만 쓰는 임시 길). @intent principle:meta.one-source@3 */
import { describe, expect, it } from "vitest";
import type { DnaConfig } from "../domain/config";
import { readFileSync } from "node:fs";
import { CHANGE_HOW, currentDoc, dnaPlacesOf, docsOf, GLOBAL_DOCS, HOME_MISSING, homeProblems, intentModule, keyNeeds, META_DOC, repoKeyGaps, sameSource, spaceNeeds } from "./intent";
import { DNA_FEEDBACK_INBOX, ORG } from "../../contracts/org";
import { DNA_PROJECT_LIST } from "../../contracts/org";
import { declaredWants } from "../domain/doc-grants";

type I = NonNullable<DnaConfig["intent"]>;
const cfg = (docs: I["docs"]): I => ({ source: { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" }, dir: "intents", docs, code: { roots: ["src"], test: "\\.test\\.ts$" } });

describe("전역 문서 옮김", () => {
  it("예전 id는 지금 id로, 다른 문서는 그대로", () => {
    for (const g of GLOBAL_DOCS) for (const old of g.was) expect(currentDoc(old)).toBe(g.doc);
    expect(currentDoc("11111111-1111-4111-8111-111111111111")).toBe("11111111-1111-4111-8111-111111111111");
    expect(sameSource(META_DOC.was[0]!, META_DOC.doc)).toBe(true);
    expect(sameSource(META_DOC.doc, GLOBAL_DOCS[1]!.doc)).toBe(false);
  });

  it("예전 id를 적은 선언도 읽는 원천은 새 데이터베이스다", () => {
    const docs = docsOf(cfg([{ topic: "principles-data", doc: GLOBAL_DOCS[1]!.was[0]! }, { topic: "rules", doc: "11111111-1111-4111-8111-111111111111" }]));
    expect(docs).toEqual([
      { topic: "meta", doc: META_DOC.doc },
      { topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc },
      { topic: "rules", doc: "11111111-1111-4111-8111-111111111111" },
    ]);
  });
});

describe("선언 옮기기", () => {
  it("선언에 예전 id가 있으면 apply가 이 자리의 선언 파일(.ts·.mts)을 지금 id로 고치고, 없으면 고치지 않으며 선언 파일이 없으면 만들지 않는다", async () => {
    const { intentModule } = await import("./intent");
    const old = GLOBAL_DOCS[1]!.was[0]!;
    const text = `docs: [{ topic: "principles-data", doc: "${old}" }]`;
    const facts = (files: Record<string, string | null>) => ({ secrets: {}, docs: {}, docErrors: {}, bundled: {}, files }) as never;
    const edits = (files: Record<string, string | null>, doc: string = old) => intentModule.contribute({ project: { name: "x" }, intent: cfg([{ topic: "principles-data", doc }]) } as DnaConfig, facts(files)).edits!.filter((x) => x.path.startsWith("dna.config."));
    expect(intentModule.wants!({ project: { name: "x" }, intent: cfg([]) } as DnaConfig).files).toEqual(expect.arrayContaining(["dna.config.ts", "dna.config.mts"]));
    const [ts] = edits({ "dna.config.ts": text, "dna.config.mts": null });
    expect([ts!.path, ts!.next(text)]).toEqual(["dna.config.ts", `docs: [{ topic: "principles-data", doc: "${GLOBAL_DOCS[1]!.doc}" }]`]);
    // .mts 저장소(이식 저장소 PR #60, 2026-11-16): 빈 .ts를 만들지 않고 .mts를 고친다
    expect(edits({ "dna.config.ts": null, "dna.config.mts": text }).map((e) => e.path)).toEqual(["dna.config.mts"]);
    expect([edits({}), edits({ "dna.config.ts": text }, GLOBAL_DOCS[1]!.doc)]).toEqual([[], []]);
  });
});

describe("적용 조건(intent.when)", () => {
  it("원천 어디에도 없는 조건을 적으면 알린다(오타면 맞는 원칙까지 빠진다)", async () => {
    const { intentModule } = await import("./intent");
    const body = "- **서버가 판단한다.** 글 `principle:code.server-judges` · 판 1\n  - 적용 조건: 서버, 클라이언트 앱";
    const f = { secrets: {}, docs: { [GLOBAL_DOCS[2]!.doc]: { revision: 1, body } }, docErrors: {}, bundled: {}, files: {} } as never;
    const says = (when: string[]) => intentModule.contribute({ project: { name: "x" }, intent: { ...cfg([{ topic: GLOBAL_DOCS[2]!.topic, doc: GLOBAL_DOCS[2]!.doc }]), when } } as DnaConfig, f).needs!.map((n) => n.say).filter((s) => s.includes("intent.when"));
    expect(says(["서버"])).toEqual([]);
    expect(says(["섭"])).toEqual([expect.stringContaining('"섭"는 어느 원천의 적용 조건에도 없어요(있는 것: 서버, 클라이언트 앱)')]);
    // 지시 글에도 한 줄(세션 설정 when의 오타가 조용히 지나가지 않게, 이식 저장소 2026-11-14)
    const body2 = (when: string[]) => intentModule.contribute({ project: { name: "x" }, intent: { ...cfg([{ topic: GLOBAL_DOCS[2]!.topic, doc: GLOBAL_DOCS[2]!.doc }]), when } } as DnaConfig, f).setup!.sections!.find((x) => x.id === "intent")!.body;
    expect(body2(["섭"])).toContain('적용 조건 "섭"는 어느 원천 행에도 없어요');
    expect(body2(["서버"])).not.toContain("어느 원천 행에도 없어요");
  });
});

describe("꾸러미 사본 자리", () => {
  it("주인 저장소의 intent.dir가 꾸러미 사본 자리와 같으면 사본마다가 아니라 한 번 막고, 다르면 꾸러미 사본을 세운다", () => {
    const owned = GLOBAL_DOCS.slice(0, 2);
    const f = { secrets: {}, docs: Object.fromEntries(owned.map((g) => [g.doc, { revision: 1, body: "" }])), docErrors: {}, bundled: {}, files: {} } as never;
    const run = (dir: string) => intentModule.contribute({ project: { name: "x" }, intent: { ...cfg(owned.map((g) => ({ topic: g.topic, doc: g.doc }))), dir, owns: owned.map((g) => g.topic) } } as DnaConfig, f);
    const clash = run("intents");
    expect(clash.needs!.filter((n) => n.say.includes("꾸러미 사본 자리"))).toEqual([expect.objectContaining({ blocks: true })]);
    expect(clash.edits!.filter((e) => e.what.startsWith("꾸러미 사본"))).toEqual([]);
    const apart = run(".dna/intents");
    expect(apart.needs!.filter((n) => n.say.includes("꾸러미 사본 자리"))).toEqual([]);
    expect(apart.edits!.filter((e) => e.what.startsWith("꾸러미 사본")).map((e) => e.path)).toEqual(owned.map((g) => `intents/${g.topic}.md`));
  });
});

describe("intent show", () => {
  it("사본에서 의도 하나의 전문·속성을 읽고, 없으면 null", async () => {
    const { intentShow } = await import("../use-cases/intent");
    const { readFileSync } = await import("node:fs");
    const all: Record<string, string> = { "intents/principles-data.md": readFileSync(new URL("./__fixtures__/principles-data.md", import.meta.url), "utf8") };
    const files = { read: (p: string) => all[p] ?? null, write() {}, remove() {}, list: (d: string) => Object.keys(all).filter((p) => p.startsWith(`${d}/`)) };
    const c = cfg([{ topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc }]);
    const t = intentShow(c, files, "principle:data.three-way")!;
    expect(t.split("\n").slice(0, 2)).toEqual(["외부와 맞출 때는 원본 응답과 마지막으로 맞춘 값을 두고 칸마다 3방향으로 합친다", "`principle:data.three-way` · 판 1"]);
    expect(t).toContain("- 적용 조건: 외부 연동");
    expect(intentShow(c, files, "principle:nope")).toBeNull();
  });
  it("아래 마디는 이름과 한 줄만 싣는다(한 번에 한 단계)", async () => {
    const { intentShow } = await import("../use-cases/intent");
    const ctx = "## 맥락\n\n### 웹 층\n`context:x.web` · 판 1\n\n층 요약.\n\n### 웹 층: 파사드\n`context:x.web.facade` · 판 1\n\n문은 파사드 하나만 불러요. 자세한 글이 길게 이어져요.\n- 속한 맥락: `context:x.web`\n";
    const all: Record<string, string> = { "intents/context.md": ctx };
    const files = { read: (p: string) => all[p] ?? null, write() {}, remove() {}, list: (d: string) => Object.keys(all).filter((p) => p.startsWith(`${d}/`)) };
    const t = intentShow(cfg([{ topic: "context", doc: "d1" }]), files, "context:x.web")!;
    expect(t).toContain("- **웹 층: 파사드** `context:x.web.facade` — 문은 파사드 하나만 불러요.");
    expect(t).not.toContain("자세한 글");
  });
});

describe("intent graph", () => {
  it("의도마다 코드 표시의 자리(파일·줄·판·시험)를 싣는다: 그래프를 짓는 도구가 사본 없이 표시를 이름에 붙인다", async () => {
    const { intentGraph } = await import("../use-cases/intent");
    const all: Record<string, string> = {
      "intents/rules.md": "## 규칙\n\n### 하나\n`rule:x.one` · 판 2\n\n글.\n- 구체화하는 원칙: `principle:meta.layers`\n",
      "src/a.ts": "// @intent rule:x.one@2\nexport const a = 1;\n",
      "src/a.test.ts": "\n// @intent rule:x.one@2\n",
    };
    const files = { read: (p: string) => all[p] ?? null, write() {}, remove() {}, list: (d: string) => Object.keys(all).filter((p) => p.startsWith(`${d}/`)) };
    const [g] = intentGraph(cfg([{ topic: "rules", doc: "r", layer: "rule" }]), files);
    expect(g).toMatchObject({ id: "rule:x.one", impl: 1, test: 1, text: "글.", source: { file: "intents/rules.md", line: 3 }, links: [{ relation: "구체화하는 원칙", to: "principle:meta.layers", rev: null }] });
    expect(g!.marks).toEqual([{ file: "src/a.ts", line: 1, rev: 2, test: false }, { file: "src/a.test.ts", line: 2, rev: 2, test: true }]);
  });
});

describe("층과 초안(meta.layers 판 3)", () => {
  it("층은 메타·전역 원칙은 dna가, 역할이, 나머지는 선언이 정한다", async () => {
    const { layerOfTopic } = await import("./intent");
    const i: I = { ...cfg([{ topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc }, { topic: "rules", doc: "r" }, { topic: "ctx", doc: "c" }, { topic: "series", doc: "s", layer: "spec" }, { topic: "loose", doc: "l" }]), agentRules: ["rules"], contexts: ["ctx"] };
    expect(["meta", "principles-data", "rules", "ctx", "series", "loose"].map((t) => layerOfTopic(i, t))).toEqual(["meta", "principle", "rule", "context", "spec", undefined]);
  });

  it("싣는 법은 층 하나로 정한다(INJECT): 안내는 싣지 않고, 역할 목록에 없어도 층이 있으면 싣는다", async () => {
    const { INJECT } = await import("./intent");
    expect(Object.keys(INJECT).sort()).toEqual(["context", "meta", "org-rule", "principle", "product-principle", "rule", "spec"]);
    expect("guide" in INJECT).toBe(false);
  });

  it("제품 원칙: layer product-principle이면 역할 목록 없이도 제품 원칙", async () => {
    const { layerOfTopic, intentModule } = await import("./intent");
    const i: I = { ...cfg([{ topic: "product", doc: "pp", layer: "product-principle" }, { topic: "stray", doc: "st", layer: "product-principle" }, { topic: "wrong", doc: "w", layer: "spec" }]), principles: ["product", "wrong"] };
    expect(["product", "stray"].map((t) => layerOfTopic(i, t))).toEqual(["product-principle", "product-principle"]);
    expect(intentModule.problems!({ project: { name: "x" }, intent: i } as DnaConfig, {} as never)).toEqual(["intent.docs wrong: layer spec가 역할(principles에는 product-principle만)과 달라요"]);
  });

  it("선언한 층이 틀리거나 역할과 다르면 선언 문제", async () => {
    const { intentModule } = await import("./intent");
    const c = { project: { name: "x" }, intent: { ...cfg([{ topic: "rules", doc: "r", layer: "spec" }, { topic: "a", doc: "a", layer: "meta" }]), agentRules: ["rules"] } } as DnaConfig;
    expect(intentModule.problems!(c, {} as never)).toEqual(["intent.docs rules: layer spec가 역할(rule)과 달라요", "intent.docs a: layer는 product-principle·spec·guide·rule·context 가운데 하나예요(메타·전역 원칙은 dna가 정해요)"]);
  });

  it("초안인 행은 싣지 않고, 사본에 있던 의도면 지난 것을 둔다", async () => {
    const { sourceText } = await import("./intent");
    const row = (id: string, rev: number, body: string, state?: string) => ({ title: id, body, values: { id, 종류: "규칙", 판: rev, ...(state ? { 상태: state } : {}) } });
    const fields = [{ name: "id", type: "text", required: true, unique: true }, { name: "종류", type: "select", required: true }, { name: "판", type: "number", required: true, noDecrease: true }];
    const d = { revision: 9, body: "머리말", fields, rows: [row("rule:a", 2, "새 뜻", "초안"), row("rule:b", 1, "새 규칙", "초안"), row("rule:c", 1, "그대로")] };
    const previous = "머리말\n\n## 규칙\n\n### rule:a\n`rule:a` · 판 1\n\n옛 뜻";
    const body = sourceText(d as never, previous).body;
    expect(body).toContain("옛 뜻");
    expect(body).not.toContain("새 뜻");
    expect(body).not.toContain("rule:b");
    expect(body).toContain("그대로");
    expect(sourceText(d as never).body).not.toContain("rule:a");
  });

  it("관계가 가리킨 행을 읽지 못하면 관계를 지우지 않고 사본의 것을 둔다", async () => {
    const { sourceText } = await import("./intent");
    const fields = [{ name: "id", type: "text", required: true, unique: true }, { name: "종류", type: "select", required: true }, { name: "판", type: "number", required: true, noDecrease: true }];
    const row = (to: unknown[]) => ({ title: "a", body: "뜻", values: { id: "rule:a", 종류: "규칙", 판: 1, "구체화하는 원칙": to } });
    const read = sourceText({ revision: 1, body: "", fields, rows: [row([{ id: "p", title: "", values: { id: "principle:meta.one-source" } }])] } as never);
    expect(read.body).toContain("`principle:meta.one-source`");
    // 키가 전역 문서를 못 보면(404) 가리킨 행의 값이 비어 온다
    const blind = { revision: 1, body: "", fields, rows: [row([{ id: "p", title: "", values: {} }])] };
    const kept = sourceText(blind as never, read.body);
    expect(kept.body).toContain("`principle:meta.one-source`");
    expect(kept.problems.join()).toContain("가리킨 행(p)을 읽지 못했어요");
  });

  it("글 문서 원천은 글 그대로 읽되 데이터베이스로 옮기라고 알린다(데이터베이스는 알리지 않는다)", async () => {
    const { sourceText, TEXT_SOURCE } = await import("./intent");
    const text = sourceText({ revision: 1, body: "## 규칙\n\n### a\n`rule:a` · 판 1" } as never);
    expect(text).toEqual({ body: "## 규칙\n\n### a\n`rule:a` · 판 1", problems: [TEXT_SOURCE] });
    const fields = [{ name: "id", type: "text", required: true, unique: true }, { name: "종류", type: "select", required: true }, { name: "판", type: "number", required: true, noDecrease: true }];
    expect(sourceText({ revision: 1, body: "", fields, rows: [] } as never).problems).toEqual([]);
  });
});

describe("제품 공간(intent.space)", () => {
  const config = (space?: string): DnaConfig => ({ project: { name: "x" }, intent: { ...cfg([{ topic: "rules", doc: "rules-db" }]), owns: ["rules"], ...(space ? { space } : {}) } }) as DnaConfig;
  const facts = (spaces?: Record<string, string>) => ({ secrets: {}, docErrors: {}, files: {}, remote: {}, tools: [], docs: {}, ...(spaces ? { spaces } : {}) }) as never;

  it("주인인 원천이 제품 공간에 있거나 원천이 공간을 알려 주지 않으면 조용하다", () => {
    expect(spaceNeeds(config("prod"), facts({ "rules-db": "prod", inbox: "prod" }))).toEqual([]);
    expect(spaceNeeds(config("prod"), facts())).toEqual([]);
  });

  it("제품 공간 밖(개인 공간 등)에 있는 원천을 사람 할 일로 알린다", () => {
    const n = spaceNeeds(config("prod"), facts({ "rules-db": "prod", inbox: "personal" }));
    expect(n).toEqual([{ by: "intent", who: "human", say: expect.stringContaining("원천 inbox: 제품 공간(prod) 밖, 공간 personal에 있어요") }]);
  });

  it("intent.space도 키의 공간도 없으면 지금 원천이 있는 공간을 보여 주고 적으라고 한다", () => {
    const n = spaceNeeds(config(), facts({ "rules-db": "a", inbox: "a" }));
    expect(n).toEqual([{ by: "intent", who: "agent", say: expect.stringContaining("공간 a에 있어요") }]);
  });

  it("intent.space가 없으면 키가 묶인 공간을 제품 공간으로 쓴다(원천이 놓인 곳에서 짐작하지 않는다)", () => {
    const keyed = (spaces: Record<string, string>) => ({ ...(facts(spaces) as object), keySpaces: { [cfg([]).source.keyEnv!]: "prod" } }) as never;
    // 선언이 공간을 가리키지 않으면 키의 공간을 적으라고 알린다(프로젝트는 원천 공간: 키만 준 세션 설정이 이 자리를 고르려면 선언이 가리켜야 한다)
    const unnamed = { by: "intent", who: "agent", say: expect.stringContaining('space: "prod"') };
    expect(spaceNeeds(config(), keyed({ "rules-db": "prod", inbox: "prod" }))).toEqual([unnamed]);
    expect(spaceNeeds(config(), keyed({ "rules-db": "prod", inbox: "personal" }))).toEqual([
      unnamed,
      { by: "intent", who: "human", say: expect.stringContaining("원천 inbox: 제품 공간(prod, 키가 묶인 공간) 밖, 공간 personal") },
    ]);
    // 선언 없는 자리는 적을 선언 파일이 없어 알리지 않는다(공간 밖 원천은 그대로 알린다)
    expect(spaceNeeds({ ...config(), bare: true } as never, keyed({ "rules-db": "prod", inbox: "prod" }))).toEqual([]);
  });

  it("선언의 공간과 원천 키의 공간이 다르면 막는다(한 프로젝트는 원천 공간 하나)", () => {
    const keyed = { ...(facts({ "rules-db": "prod" }) as object), keySpaces: { [cfg([]).source.keyEnv!]: "other" } } as never;
    expect(spaceNeeds(config("prod"), keyed)).toEqual([{ by: "intent", who: "human", blocks: true, say: expect.stringContaining("가리키는 공간(other)이 달라요") }]);
  });

  it("원천 키가 저장소 키 모양과 다르면 키 이름과 빠진 것·넘치는 것을 사람 할 일로 알린다", () => {
    const k = cfg([]).source.keyEnv!;
    const f = { ...(facts({}) as object), keyViews: { [k]: { name: "남의 키", home: { id: "other", name: "other" }, grants: [{ ref: "other", name: "other", can: ["write"] }] } } } as never;
    expect(keyNeeds(config("prod"), f)).toEqual([{ by: "intent", who: "human", blocks: true, say: expect.stringMatching(/\(남의 키\)가 저장소 키 모양과 달라요\. 빠진 것: 제품 공간\(prod\).*넘치는 것: other 쓰기.*아무 권한이 없어요/) }]);
  });

  it("빠진 권한만 check를 막고, 넘치는 권한은 알리기만 한다(쓸 때가 돼서야 알게 되지 않게, 2026-11-08 dna 제보함 넣기가 빠진 키)", () => {
    const k = cfg([]).source.keyEnv!;
    const calendar = dnaPlacesOf(cfg([]).source.kind).proposals;
    const key = (docs: object[]) => ({ ...(facts({}) as object), keyViews: { [k]: { name: "키", grants: [{ ref: calendar, name: "DNA", can: ["read", "add"] }, { ref: "prod", name: "prod", can: ["write"] }, { ref: "other", name: "other", can: ["write"] }, ...docs] } } }) as never;
    const globals = (dnaPlacesOf(cfg([]).source.kind).globals ?? []).map((ref) => ({ ref, can: ["read"], doc: true }));
    const extraOnly = keyNeeds(config("prod"), key([{ ref: DNA_FEEDBACK_INBOX, can: ["add"], doc: true }, { ref: DNA_PROJECT_LIST, can: ["read"], doc: true }, ...globals]));
    expect(extraOnly).toEqual([{ by: "intent", who: "human", say: expect.stringContaining("넘치는 것: other 쓰기") }]);
    expect(keyNeeds(config("prod"), key([]))).toEqual([{ by: "intent", who: "human", blocks: true, say: expect.stringContaining("빠진 것: 제보함(") }]);
  });

  it("선언 없는 자리는 .dna가 놓인 공간으로 모양을 재고, 목록 칸 \"받는 문서\"의 선언은 넘침으로 세지 않는다(전화 대화 962b7670eada60672068 차례 37)", () => {
    const k = cfg([]).source.keyEnv!;
    const places = dnaPlacesOf(cfg([]).source.kind);
    const grants = [{ ref: places.proposals, name: "DNA", can: ["add"] }, { ref: "prod", name: "prod", can: ["write"] }, { ref: "lab", name: "lab", can: ["read", "write"] }, { ref: DNA_FEEDBACK_INBOX, can: ["add"], doc: true }, { ref: DNA_PROJECT_LIST, can: ["read"], doc: true }, ...(places.globals ?? []).map((ref) => ({ ref, can: ["read"], doc: true }))];
    // 키의 공간(keySpaces)을 모른다(선언한 권한으로 문서 쓰는 공간이 둘이 된 키): .dna가 놓인 공간(placed)이 제품 공간이다
    const f = { ...(facts({}) as object), placed: { home: "prod" }, keyViews: { [k]: { name: "키", grants } } } as never;
    const bare = (more: object) => ({ project: { name: "x", ...more }, bare: true, intent: { ...cfg([]), home: "home" } }) as unknown as DnaConfig;
    expect(keyNeeds(bare({}), f)).toEqual([{ by: "intent", who: "human", say: expect.stringContaining("넘치는 것: lab 쓰기") }]);
    expect(keyNeeds(bare({ grants: [{ id: "lab", access: "write", at: "space", why: "실험", approval: "00000000000000000000#1" }] }), f)).toEqual([]);
  });

  it("전역 문서(메타·전역 원칙)는 문서 하나씩 읽어야 하고, 옛 키의 dna 공간 읽기로도 빠진 것은 아니다(0.424.0이 공간 읽기를 닫아 좁힌 키가 404로 못 읽음, 전화 대화 ac7cf63f7ce93a3a9aab 차례 16)", () => {
    const k = cfg([]).source.keyEnv!;
    const places = dnaPlacesOf(cfg([]).source.kind);
    expect(places.globals).toEqual([META_DOC.doc, ...ORG.home.principles.map((p) => p.doc)]);
    const base = [{ ref: places.proposals, name: "DNA", can: ["add"] }, { ref: "prod", name: "prod", can: ["write"] }, { ref: DNA_FEEDBACK_INBOX, can: ["add"], doc: true }, { ref: DNA_PROJECT_LIST, can: ["read"], doc: true }];
    const key = (more: object[]) => ({ ...(facts({}) as object), keyViews: { [k]: { name: "키", grants: [...base, ...more] } } }) as never;
    expect(keyNeeds(config("prod"), key([]))).toEqual([{ by: "intent", who: "human", blocks: true, say: expect.stringContaining(`빠진 것: 전역 문서(${META_DOC.doc}) 읽기`) }]);
    expect(keyNeeds(config("prod"), key(places.globals!.map((ref) => ({ ref, can: ["read"], doc: true }))))).toEqual([]);
    const old = keyNeeds(config("prod"), key([{ ref: places.space, name: "DNA", can: ["read"] }]));
    expect(old.some((n) => n.say.includes("빠진 것"))).toBe(false);
  });

  it("선언한 권한(목록 칸 \"받는 문서\"의 자리 줄)은 모양 밖이어도 넘침으로 세지 않고, 키에 없으면 빠진 것이며, 선언하지 않은 넘침은 그대로 알린다(전화 대화 962b7670eada60672068 차례 24)", () => {
    const kind = cfg([]).source.kind;
    const places = dnaPlacesOf(kind);
    const base = [{ ref: places.proposals, name: "DNA", can: ["add"] }, { ref: "prod", name: "prod", can: ["read", "write"] }, { ref: DNA_FEEDBACK_INBOX, can: ["add"], doc: true }, { ref: DNA_PROJECT_LIST, can: ["read"], doc: true }, ...(places.globals ?? []).map((ref) => ({ ref, can: ["read"], doc: true }))];
    const view = (more: object[]) => ({ name: "키", grants: [...base, ...more] }) as never;
    const line = (id: string, access: string, at: "calendar" | "space") => ({ id, access, at, why: "사람이 남김", approval: "751d164e83e37c0be961#22" }) as never;
    const shared = { ref: "lab", name: "실험실", can: ["read", "write"], part: true };
    const team = { ref: "team", name: "팀", can: ["read"] };
    const cal = { ref: "cal", name: "일 캘린더", can: ["read", "write"], part: true };
    const declared = declaredWants([line("lab", "docs", "space"), line("team", "read", "space"), line("cal", "items", "calendar")]);
    // 선언 없으면 지금과 같다: 일부 쓰기도 넘침
    expect(repoKeyGaps("prod", undefined, kind, view([shared, team, cal]))).toEqual({ missing: [], extra: ["실험실 쓰기", "일 캘린더 쓰기"] });
    expect(repoKeyGaps("prod", undefined, kind, view([shared, team, cal]), declared)).toEqual({ missing: [], extra: [] });
    // 선언하지 않은 넘침은 그대로
    expect(repoKeyGaps("prod", undefined, kind, view([shared, team, cal, { ref: "x", name: "남의 것", can: ["write"] }]), declared).extra).toEqual(["남의 것 쓰기"]);
    // 선언했는데 키에 없으면 빠진 것
    expect(repoKeyGaps("prod", undefined, kind, view([shared, cal]), declared).missing).toEqual(["선언한 권한(team) 읽기"]);
    // 다 쓰기로 선언했는데 키가 일부만 쓰면 빠진 것
    expect(repoKeyGaps("prod", undefined, kind, view([shared, team, cal]), declaredWants([line("lab", "write", "space"), line("team", "read", "space"), line("cal", "items", "calendar")])).missing).toEqual(["선언한 권한(실험실) 쓰기"]);
  });

  it("원천이 키 자신을 답했는데 어댑터가 모르는 값이 있으면 짐작하지 않고 그 까닭으로 check를 막는다", () => {
    const k = cfg([]).source.keyEnv!;
    const f = { ...(facts({}) as object), keyErrors: { [k]: "원천 키 답에 dna가 모르는 권한 값이 있어요(picked[0].items = \"admin\")" } } as never;
    expect(keyNeeds(config("prod"), f)).toEqual([{ by: "intent", who: "agent", blocks: true, say: expect.stringContaining("picked[0].items = \"admin\"") }]);
  });

  it("선언 없이 키의 공간을 쓰는데 원천이 하나도 거기 없으면 원천이 아니라 키를 먼저 의심하고 키 이름을 댄다(2026-11-06 다른 저장소 키)", () => {
    const k = cfg([]).source.keyEnv!;
    const f = { ...(facts({ "rules-db": "shared", inbox: "shared" }) as object), keySpaces: { [k]: "dna" }, keyViews: { [k]: { name: "acme-dna 쓰기", grants: [] } } } as never;
    expect(spaceNeeds(config(), f)).toEqual([{ by: "intent", who: "human", say: expect.stringContaining("(acme-dna 쓰기)가 묶인 공간 dna에 이 저장소 원천이 하나도 없어요(원천은 공간 shared)") }]);
  });
});

describe(".dna 자리(intent.home)", () => {
  const rules = { topic: "rules", doc: "rules-db" };
  const principles = { topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc };
  const config = (home?: string): DnaConfig => ({ project: { name: "x" }, intent: { ...cfg([principles, rules]), ...(home ? { home } : {}) }, feedback: { inbox: "inbox" } }) as DnaConfig;
  const facts = (children: string[], extra: object = {}) => ({ secrets: {}, docErrors: {}, files: {}, remote: {}, tools: [], docs: { home: { revision: 1, body: "", children }, ...extra } }) as never;

  it("선언한 원천·제보함이 .dna 바로 아래에 있고 다른 것이 없으면 조용하다(전역 문서는 DNA 공간에 있어 보지 않는다)", () => {
    expect(homeProblems(config("home"), facts(["rules-db", "inbox"]))).toEqual([]);
  });

  it("원천이 .dna 밖에 있으면 알린다(.dna 안의 모르는 자리는 프로젝트 DB 대조 몫이라 여기서 말하지 않는다)", () => {
    const p = homeProblems(config("home"), facts(["inbox", "notes"]));
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("rules(rules-db)가 .dna 밖에");
  });

  it(".dna가 공간 맨 위가 아니라 다른 문서 아래에 있으면 알린다(원천이 위 문서를 알려 주지 않으면 조용하다)", () => {
    const under = { secrets: {}, docErrors: {}, files: {}, remote: {}, tools: [], docs: { home: { revision: 1, body: "", children: ["rules-db", "inbox"], parent: "root-doc" } } } as never;
    expect(homeProblems(config("home"), under)).toEqual([expect.stringContaining("문서(root-doc) 아래에 있어요")]);
    const top = { secrets: {}, docErrors: {}, files: {}, remote: {}, tools: [], docs: { home: { revision: 1, body: "", children: ["rules-db", "inbox"], parent: null } } } as never;
    expect(homeProblems(config("home"), top)).toEqual([]);
  });

  it(".dna를 적지 않았으면 적으라고 알리고, .dna가 프로젝트 DB면 그 행으로 자리를 본다(v0.215.0)", () => {
    expect(homeProblems(config(), facts([]))).toEqual([HOME_MISSING]);
    const db = { secrets: {}, docErrors: {}, files: {}, remote: {}, tools: [], docs: { home: { revision: 1, body: "", fields: [], rows: [], children: ["rules-db", "inbox"] } } } as never;
    expect(homeProblems(config("home"), db)).toEqual([]);
  });

  it("전역 문서만 읽는 저장소는 .dna가 없어도 된다", () => {
    const only = { project: { name: "x" }, intent: cfg([principles]) } as DnaConfig;
    expect(homeProblems(only, facts([]))).toEqual([]);
  });
});

describe("적용 조건이 있는 원칙의 경로 규칙(whenPaths)", () => {
  const principles = { topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc };
  const snapshot = readFileSync(new URL("./__fixtures__/principles-data.md", import.meta.url), "utf8");
  const run = (whenPaths?: Record<string, string[]>) => intentModule.contribute({ project: { name: "x" }, intent: { ...cfg([principles]), principles: ["principles-data"], ...(whenPaths ? { whenPaths } : {}) } } as DnaConfig, { secrets: {}, docErrors: {}, files: { "intents/principles-data.md": snapshot }, remote: {}, tools: [], docs: {} } as never);
  it("저장소가 조건의 자리를 적으면 그 원칙 전문이 그 경로로 싣는 경로 규칙이 된다", () => {
    const r = run({ "DB 마이그레이션": ["db/**"] }).setup!.pathRules!.find((x) => x.name === "data.safe-migrations");
    expect(r?.paths).toEqual(["db/**"]);
    expect(r?.body).toContain("빈 DB에 두 번 돌리는 시험");
  });
  it("적지 않으면 경로 규칙이 없다", () => {
    expect(run().setup!.pathRules!.some((x) => x.name.startsWith("data."))).toBe(false);
  });
  it("자리는 글롭 목록이어야 한다", () => {
    expect(intentModule.problems!({ project: { name: "x" }, intent: { ...cfg([principles]), principles: ["principles-data"], whenPaths: { "DB 마이그레이션": [] } } } as DnaConfig, [])).toContain('intent.whenPaths.DB 마이그레이션는 글롭 목록이에요(예: ["db/**"])');
  });
});

describe("원천 의도를 바꾸는 길(CHANGE_HOW)", () => {
  it("전역 문서의 허락은 전화망이 있는 조직만 전화 허락 글로 받고, 없는 조직엔 그 길을 말하지 않고 사람에게 넘기라고 한다(조정 대화 6480ba3499862d705631 차례 7)", () => {
    const people = { approver: "Kim", coordinator: "kim" };
    expect(CHANGE_HOW(true, { people, phone: ORG.phone! })).toContain("ask_approval로 Kim에게");
    const none = CHANGE_HOW(true, { people });
    for (const w of ["ask_approval", "--approval", "대화 id", "전화"]) expect(none).not.toContain(w);
    expect(none).toContain("Kim에게 넘겨요");
    expect(CHANGE_HOW(false, { people })).not.toContain("Kim");
  });
});
