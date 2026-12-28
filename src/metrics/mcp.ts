/**
 * 재기 MCP(`npx neuron mcp`, stdio): 에이전트가 재기를 쌓는 곳(재기 싱크)을 모르고도 같은 질문을 묻고 샌 것을 적게 한다. 쌓는 곳의 MCP를 바로 쓰면 물음이 그곳에 묶여 갈아끼울 때 다시 가르쳐야 한다(0.301.0에 PostHog에서 지금 싱크로 갈아끼웠다).
 * 여기는 JSON-RPC 한 줄을 받아 한 줄을 돌려주는 판단만 하고(바깥 꾸러미 없이), 입출력은 문(cli)이, 묻기·적기는 받은 함수가 한다
 * @intent principle:code.ports-adapters@1 principle:code.one-api@1
 */
import { LEAK_CAUSES } from "./domain/event";
import { DEFAULT_DAYS, QUESTIONS } from "./domain/questions";
import type { LeakAsk } from "./domain/work";

export type McpDeps = {
  ask(question: string, days: number, rule?: string): Promise<{ ok: boolean; text: string }>;
  leak(x: LeakAsk): Promise<{ ok: boolean; text: string }>;
};
type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } };

export const MCP_PROTOCOL = "2025-06-18";
export const MCP_TOOLS = [
  {
    name: "metrics_ask",
    description: `neuron 규칙 효과 묻기: 규칙이 막은 횟수(rule.blocked)·샌 횟수(rule.leaked)와 훅이 쌓은 세션·턴·연 때(session.started·turn.ended·rule.opened). 질문: ${QUESTIONS.map((q) => `${q.id}(${q.title})`).join(", ")}`,
    inputSchema: { type: "object", properties: { question: { type: "string", enum: QUESTIONS.map((q) => q.id) }, days: { type: "integer", minimum: 1, description: `기간(일), 기본 ${DEFAULT_DAYS}` }, rule: { type: "string", description: "규칙 id(by-rev에 꼭)" } }, required: ["question"] },
  },
  {
    name: "record_leak",
    description: "사람이 고쳐 준 자리에서 어느 규칙이 왜 샜는지 적기(대화 내용은 싣지 않는다). 규칙이 없었으면 rule unknown, cause missing",
    inputSchema: { type: "object", properties: { rule: { type: "string", description: "의도 id, 예: rule:neuron.merge-own" }, cause: { type: "string", enum: [...LEAK_CAUSES] }, at: { type: "string", description: "샌 때(UTC ISO 시각, 고쳐 준 일·고장이 일어난 때). 알면 주고, 모르면 비워요" }, ref: { type: "string", description: "고장·실수를 본 곳(전화 대화 id, 대화#차례, monitor 점검 id, PR 주소). 같은 규칙·같은 ref는 고장 하나로 세요" }, fixed: { type: "string", description: "반영한 곳(고침 PR·바뀐 기록·검사 주소). 나중에 반영했으면 같은 ref로 다시 적어요" }, fixedAt: { type: "string", description: "반영한 때(UTC ISO 시각, 고친 PR이 합쳐진 때). fixed와 함께, 없으면 적은 때예요" } }, required: ["rule", "cause"] },
  },
] as const;

const reply = (id: Msg["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const error = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
const text = (r: { ok: boolean; text: string }) => ({ content: [{ type: "text", text: r.text }], isError: !r.ok });

/** 받은 메시지 하나에 돌려줄 것(알림이면 null) */
export async function handleMcp(msg: Msg, deps: McpDeps, version: string): Promise<object | null> {
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case "initialize": return reply(msg.id, { protocolVersion: msg.params?.protocolVersion ?? MCP_PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "neuron", version } });
    case "ping": return reply(msg.id, {});
    case "tools/list": return reply(msg.id, { tools: MCP_TOOLS });
    case "tools/call": {
      const a = msg.params?.arguments ?? {};
      const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : undefined);
      if (msg.params?.name === "metrics_ask") return reply(msg.id, text(await deps.ask(str("question") ?? "", typeof a.days === "number" ? a.days : DEFAULT_DAYS, str("rule"))));
      if (msg.params?.name === "record_leak") return reply(msg.id, text(await deps.leak({ rule: str("rule") ?? "", cause: str("cause") ?? "", at: str("at"), ref: str("ref"), fixed: str("fixed"), fixedAt: str("fixedAt") })));
      return error(msg.id, -32602, `모르는 도구 ${msg.params?.name}`);
    }
    default: return error(msg.id, -32601, `모르는 메서드 ${msg.method}`);
  }
}
