/**
 * 꾸러미의 본 문(".")이 내보내는 이름은 고른 문과 상관없이 같다: 깔린 저장소의 선언이 받는 이름(defineConfig·intent, 타입 AgentId·NeuronConfig).
 * 문을 나누기 전(src/our/index.ts가 ".")과 같은 목록이다(조정 대화 9bfa0aa64abdf131cf86 차례 7). 이 저장소는 우리 문, 공개 트리는 보기 문으로 같은 시험을 지난다
 * @intent principle:code.api-compat@3
 */
import { expect, it } from "vitest";
import type { AgentId, NeuronConfig } from "./index";

it("내보내는 이름", async () => {
  const mod = await import("./index");
  expect(Object.keys(mod).sort()).toEqual(["defineConfig", "intent"]);
  const config: NeuronConfig = mod.defineConfig({ project: { name: "demo" } } as never);
  const agent: AgentId = "claude";
  expect([config.project.name, agent]).toEqual(["demo", "claude"]);
});
