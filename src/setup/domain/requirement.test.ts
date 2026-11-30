/** @intent rule:dna.one-click@3 rule:dna.source-copy@1 principle:code.same-check@1 */
import { describe, expect, it } from "vitest";
import { EXAMPLE_CONFIG as config } from "../../__fixtures__/example-config";
import { ORG } from "../../contracts/org";
import { repoSecretsOf } from "../ci/github";
import { requirementsOf } from "../compose";
import { workToolOf } from "../modules/worklog";
import type { DnaConfig } from "./config";
import { mergeRequirements, type Requirement, requirementsAt, requirementsText, toolsMissing } from "./requirement";

const ci = (r: Requirement[]) => requirementsAt(r, "ci").flatMap((x) => (x.kind === "secret" ? [x.env] : [])).sort();

describe("기능이 장소에 바라는 것", () => {
  it("같은 비밀은 하나로, 장소는 합치고 앞선 기능 이름을 쓴다", () => {
    const m = mergeRequirements([
      { feature: "a", kind: "secret", env: "K", places: ["cloud"] },
      { feature: "b", kind: "secret", env: "K", places: ["ci"] },
      { feature: "b", kind: "host", host: "h", places: ["cloud"] },
    ]);
    expect(m).toEqual([{ feature: "a", kind: "secret", env: "K", places: ["cloud", "ci"] }, { feature: "b", kind: "host", host: "h", places: ["cloud"] }]);
  });

  it("보기 선언: CI 저장소 비밀은 requires에서 나오고 예전 목록과 같다(원천 키·꾸러미 토큰, 새 판 받기는 dna 자신이라 끔)", () => {
    const rs = requirementsOf(config);
    expect(ci(rs)).toEqual(["DNA_NPM_TOKEN", config.intent!.source.keyEnv!].sort());
    expect([...repoSecretsOf(config.ci!, [config.intent!.source.keyEnv!])].sort()).toEqual(ci(rs));
  });

  it("켜지 않은 기능은 아무것도 바라지 않는다(새 판 받기를 끄면 App 비밀도 없다, CI가 없으면 CI 장소가 없다)", () => {
    const base = { project: { name: "x" } } as unknown as DnaConfig;
    expect(ci(requirementsOf(base))).toEqual([]);
    expect(ci(requirementsOf({ ...base, ci: { provider: "github", update: false } } as DnaConfig))).toEqual(["DNA_NPM_TOKEN"]);
    expect(requirementsOf({ ...base, ci: { provider: "github", check: false, update: false } } as DnaConfig).some((r) => r.places.includes("ci"))).toBe(false);
    expect(requirementsOf(base).map((r) => r.feature)).toEqual(["꾸러미 받기", "꾸러미 받기"]);
  });

  it("글은 기능마다 어느 장소에 무엇이 필요한지 적는다(금고 이름만, 값은 없다)", () => {
    const t = requirementsText(requirementsOf({ ...config, ci: { provider: "github" } }));
    expect(t).toContain(`  꾸러미 받기\n    클라우드 환경·기기·CI: 비밀 DNA_NPM_TOKEN = {{vault:dna-npm-read}} → ${new URL(ORG.registry!.url).host}`);
    expect(t).toContain("  새 판 받기(dna GitHub App)\n    CI: 비밀 DNA_APP_ID");
    expect(t).toContain("비밀 DNA_APP_KEY = {{vault:dna-app-key}}");
    expect(t).toContain("세션 프로젝트 주입");
  });

  it("저장소 없는 자리(bare)는 클라우드 환경에 세션 설정의 프로젝트 id를 바란다(선택 아님), 저장소 자리는 여럿일 때만 이름", () => {
    const of = (c: DnaConfig) => requirementsOf(c).find((r) => r.feature === "세션 프로젝트 주입");
    expect(of({ ...config, bare: true, project: { name: "x", id: "P1" } })).toEqual({ feature: "세션 프로젝트 주입", kind: "value", env: "DNA_SESSION_CONFIG", say: expect.stringMatching(/^\{"projectId":"P1"\}/), places: ["cloud"] });
    expect(of(config)).toMatchObject({ env: "DNA_PROJECT", optional: true });
  });

  it("작업 기록을 켜면 그 도구(MCP)가 클라우드와 기기에 붙어 있어야 한다고 적는다(전화망이 깨우는 기기 자리도)", () => {
    const rs = requirementsOf(config);
    expect(rs).toContainEqual(expect.objectContaining({ feature: "작업 기록", kind: "tool", role: workToolOf(config)!, places: ["device"] }));
    expect(requirementsText(rs)).toContain(`  작업 기록\n    기기: 도구 역할 ${workToolOf(config)}`);
    const base = { project: { name: "x" } } as unknown as DnaConfig;
    expect(requirementsOf(base).some((r) => r.kind === "tool")).toBe(false);
  });
  it("할 일 줄을 쓰지 않으면(worklog.tasks false) 작업 기록 도구 연결에 할 일 줄을 끄는 머리글을 바라고, 쓰면 머리글이 없다", () => {
    const tool = (c: DnaConfig) => requirementsOf(c).find((r) => r.kind === "tool" && r.role === workToolOf(c));
    expect(tool({ ...config, worklog: { ...config.worklog, tasks: false } })).toMatchObject({ headers: { "x-worklog-tasks": "off" } });
    expect(tool({ ...config, worklog: { ...config.worklog, tasks: true } })).not.toHaveProperty("headers");
  });
  it("같은 도구 역할의 머리글은 합치고, 같은 이름에 다른 값이면 멈춘다", () => {
    const t = (headers?: Record<string, string>) => ({ feature: "f", kind: "tool" as const, role: "docs", say: "s", ...(headers ? { headers } : {}), places: ["device" as const] });
    expect(mergeRequirements([t({ a: "1" }), t({ b: "2" })])).toEqual([{ ...t({ a: "1", b: "2" }) }]);
    expect(mergeRequirements([t(), t()])).toEqual([t()]);
    expect(() => mergeRequirements([t({ a: "1" }), t({ a: "2" })])).toThrow("다르게");
  });

  it("선언에 vault를 두면 금고 역할(이름들)을 바란다, 없으면 바라지 않는다", () => {
    const rs = requirementsOf({ ...config, vault: { names: ["a-key", "b-key"] } });
    expect(rs).toContainEqual(expect.objectContaining({ kind: "tool", role: "vault", vaults: ["a-key", "b-key"] }));
    expect(requirementsOf(config).some((r) => r.kind === "tool" && r.role === "vault")).toBe(false);
  });
});

describe("의존 도구 대조", () => {
  it("꽂은 목록에 없으면 빠진 것을 낸다", () => {
    expect(toolsMissing(["docs"], ["phone"])).toEqual({ known: true, missing: ["docs"] });
    expect(toolsMissing(["docs"], ["phone", "docs"])).toEqual({ known: true, missing: [] });
  });
  it("목록을 모르면 판정하지 않는다(통과시키지도 막지도 않는다)", () => {
    expect(toolsMissing(["docs"], undefined)).toEqual({ known: false });
  });
});
