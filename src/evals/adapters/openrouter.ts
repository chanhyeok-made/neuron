/**
 * 모델 포트(EvalModel)의 구현 하나: OpenRouter의 OpenAI 모양 채팅 API(/chat/completions, 도구 부름). 돈은 공급자가 답에 실어 준 usage.cost를 그대로 쓴다(짐작하지 않는다).
 * 열쇠는 환경 변수(OPENROUTER_API_KEY)에서 받고, 답의 모양은 여기서 한 번 확인한다. 429·5xx·연결 실패는 한 번만 다시 부른다.
 * 받는 곳 뿌리는 OPENROUTER_BASE_URL(없으면 https://openrouter.ai/api)이고 부르는 길은 <뿌리>/v1/chat/completions다: 자리 세션의 열쇠는 진짜 열쇠가 아니라 그 대리로만 닿는다(대화 165e17cb0c8d66e09a3f 차례 1)
 * 부름마다 앱 이름을 단다(appHeaders): 나눠 쓰는 열쇠의 돈을 어느 일이 썼는지 대시보드에서 가른다(대화 386de42f1c0788316f0e 차례 1)
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { EvalCall } from "../domain/eval";
import type { EvalModel, ModelMessage, ModelTurn } from "../ports";

export const OPENROUTER_KEY_ENV = "OPENROUTER_API_KEY";
export const OPENROUTER_BASE_ENV = "OPENROUTER_BASE_URL";
const DEFAULT_BASE = "https://openrouter.ai/api";
/** 받는 곳 뿌리(끝 / 는 뗀다)에서 부르는 길 */
const urlOf = (base: string | undefined) => `${(base || DEFAULT_BASE).replace(/\/+$/, "")}/v1/chat/completions`;

/**
 * 누가 부르나의 머리(https://openrouter.ai/docs/app-attribution): 앱은 HTTP-Referer의 호스트로 갈리고 이름 머리만으로는 잡히지 않는다. 그래서 앱마다 호스트를 다르게 짓는다(.invalid: 누구의 것도 아닌 이름).
 * 새 앱은 저절로 공개 순위에 오르므로 숨김(hidden)을 늘 함께 보낸다(앱을 처음 만드는 부름에서만 듣는다)
 */
export function appHeaders(app: string): Record<string, string> {
  const label = app.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 63).replace(/^-+|-+$/g, "");
  if (!label) throw new Error(`앱 이름에 영문·숫자가 없어요: ${JSON.stringify(app)}`);
  return { "HTTP-Referer": `https://${label}.invalid`, "X-OpenRouter-Title": label, "X-OpenRouter-App-Visibility": "hidden" };
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const wire = (m: ModelMessage): Record<string, unknown> =>
  m.role === "user" ? { role: "user", content: m.text }
  : m.role === "tool" ? { role: "tool", tool_call_id: m.id, content: m.text }
  : { role: "assistant", content: m.text || null, ...(m.calls.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.tool, arguments: JSON.stringify(c.input) } })) } : {}) };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** 답 글을 모델 한 번의 답으로(모양이 다르면 까닭을 담아 던진다) */
export function turnOf(body: string): ModelTurn {
  let j: unknown;
  try { j = JSON.parse(body); } catch { throw new Error(`답이 JSON이 아니에요: ${body.slice(0, 200)}`); }
  if (!isObj(j)) throw new Error("답이 객체가 아니에요");
  if (isObj(j.error)) throw new Error(`공급자 오류: ${String(j.error.message ?? JSON.stringify(j.error)).slice(0, 300)}`);
  const choice = Array.isArray(j.choices) ? j.choices[0] : undefined;
  const msg = isObj(choice) ? choice.message : undefined;
  if (!isObj(msg)) throw new Error(`답에 choices[0].message가 없어요: ${body.slice(0, 200)}`);
  const u = isObj(j.usage) ? j.usage : {};
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const calls = (Array.isArray(msg.tool_calls) ? msg.tool_calls : []).map((c, i): EvalCall & { id: string } => {
    const fn = isObj(c) && isObj(c.function) ? c.function : null;
    if (!fn || typeof fn.name !== "string") throw new Error(`도구 부름 ${i}의 모양이 달라요`);
    let input: unknown = {};
    if (typeof fn.arguments === "string" && fn.arguments.trim()) {
      try { input = JSON.parse(fn.arguments); } catch { input = { _unparsed: fn.arguments }; }
    }
    return { id: isObj(c) && typeof c.id === "string" ? c.id : `call_${i}`, tool: fn.name, input: isObj(input) ? input : { _value: input } };
  });
  // 토큰 수는 0으로 메우지 않는다: 없으면 쓴 양을 모르는 것이라 그 부름을 인프라 실패로 둔다
  const inputTokens = num(u.prompt_tokens);
  const outputTokens = num(u.completion_tokens);
  if (inputTokens === null || outputTokens === null) throw new Error(`답에 usage.prompt_tokens·completion_tokens가 없어요: ${JSON.stringify(j.usage ?? null).slice(0, 200)}`);
  return { text: typeof msg.content === "string" ? msg.content : "", calls, usage: { inputTokens, outputTokens, costUsd: num(u.cost) } };
}

/** app: 대시보드에 보일 앱 이름 · base: 받는 곳 뿌리(OPENROUTER_BASE_URL, 없으면 OpenRouter) */
export function openRouterModel(model: string, key: string, app: string, base?: string, fetchFn: Fetch = fetch as unknown as Fetch): EvalModel {
  const url = urlOf(base);
  const from = appHeaders(app);
  return {
    name: model,
    async turn({ system, messages, tools }) {
      const body = JSON.stringify({
        model,
        messages: [{ role: "system", content: system }, ...messages.map(wire)],
        ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input } })) } : {}),
        usage: { include: true },
      });
      const init = { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...from }, body };
      let last = "";
      for (let attempt = 1; attempt <= 2; attempt++) {
        let res;
        try { res = await fetchFn(url, init); } catch (e) { last = `연결 실패: ${e instanceof Error ? e.message : String(e)}`; await new Promise((r) => setTimeout(r, 1500)); continue; }
        const text = await res.text();
        if (res.ok) return turnOf(text);
        last = `HTTP ${res.status}: ${text.slice(0, 300)}`;
        if (res.status !== 429 && res.status < 500) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      throw new Error(last);
    },
  };
}
