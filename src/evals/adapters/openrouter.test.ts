/** OpenRouter 어댑터: 보내는 글의 모양과 답 읽기(돈은 받은 그대로, 없으면 null). 네트워크 없이 가짜 fetch로 */
import { describe, expect, it } from "vitest";
import { appHeaders, openRouterModel, turnOf } from "./openrouter";

describe("turnOf", () => {
  it("말·도구 부름·쓴 양을 읽는다", () => {
    const t = turnOf(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "shell", arguments: "{\"command\":\"ls\"}" } }] } }], usage: { prompt_tokens: 12, completion_tokens: 3, cost: 0.00002 } }));
    expect(t).toEqual({ text: "", calls: [{ id: "t1", tool: "shell", input: { command: "ls" } }], usage: { inputTokens: 12, outputTokens: 3, costUsd: 0.00002 } });
  });
  it("돈이 없으면 null, 토큰이 없으면 던진다", () => {
    expect(turnOf(JSON.stringify({ choices: [{ message: { content: "네" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })).usage.costUsd).toBeNull();
    expect(() => turnOf(JSON.stringify({ choices: [{ message: { content: "네" } }] }))).toThrow("usage.prompt_tokens");
    expect(() => turnOf(JSON.stringify({ error: { message: "no credits" } }))).toThrow("공급자 오류: no credits");
  });
});

describe("openRouterModel", () => {
  it("지시 글·주고받은 말·도구를 OpenAI 모양으로 보내고 5xx는 한 번 다시 부른다", async () => {
    const sent: unknown[] = [];
    let n = 0;
    const fetchFn = async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      n++;
      return n === 1 ? { ok: false, status: 503, text: async () => "busy" } : { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "끝" } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0 } }) };
    };
    const m = openRouterModel("a/b", "k", "neuron-eval-x", undefined, fetchFn);
    const t = await m.turn({ system: "S", tools: [{ name: "shell", description: "d", input: { type: "object" } }], messages: [{ role: "user", text: "U" }, { role: "assistant", text: "", calls: [{ id: "c", tool: "shell", input: { command: "x" } }] }, { role: "tool", id: "c", text: "ok" }] });
    expect(t.text).toBe("끝");
    expect(n).toBe(2);
    expect(sent[1]).toEqual({
      model: "a/b",
      messages: [{ role: "system", content: "S" }, { role: "user", content: "U" }, { role: "assistant", content: null, tool_calls: [{ id: "c", type: "function", function: { name: "shell", arguments: "{\"command\":\"x\"}" } }] }, { role: "tool", tool_call_id: "c", content: "ok" }],
      tools: [{ type: "function", function: { name: "shell", description: "d", parameters: { type: "object" } } }],
      usage: { include: true },
    });
  });
  it("4xx는 다시 부르지 않고 까닭을 담아 던진다", async () => {
    let n = 0;
    const m = openRouterModel("a/b", "k", "neuron-eval-x", undefined, async () => { n++; return { ok: false, status: 401, text: async () => "bad key" }; });
    await expect(m.turn({ system: "", messages: [], tools: [] })).rejects.toThrow("HTTP 401: bad key");
    expect(n).toBe(1);
  });
  it("OPENROUTER_BASE_URL을 주면 그 뿌리의 /v1/chat/completions로, 없으면 OpenRouter로 부른다", async () => {
    const urls: string[] = [];
    const ok = async (url: string) => { urls.push(url); return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "끝" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) }; };
    await openRouterModel("a/b", "k", "neuron-eval-x", "http://127.0.0.1:9/o/openrouter-base-url/", ok).turn({ system: "", messages: [], tools: [] });
    await openRouterModel("a/b", "k", "neuron-eval-x", undefined, ok).turn({ system: "", messages: [], tools: [] });
    expect(urls).toEqual(["http://127.0.0.1:9/o/openrouter-base-url/v1/chat/completions", "https://openrouter.ai/api/v1/chat/completions"]);
  });
  it("앱 이름을 HTTP-Referer 호스트와 이름 머리로 달고 숨김으로 보낸다", async () => {
    let headers: Record<string, string> = {};
    await openRouterModel("a/b", "k", "neuron-eval-My_App", undefined, async (_url, init) => { headers = init.headers; return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "끝" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) }; }).turn({ system: "", messages: [], tools: [] });
    expect(headers).toEqual({ authorization: "Bearer k", "content-type": "application/json", "HTTP-Referer": "https://neuron-eval-my-app.invalid", "X-OpenRouter-Title": "neuron-eval-my-app", "X-OpenRouter-App-Visibility": "hidden" });
    expect(() => appHeaders("한글")).toThrow("영문·숫자가 없어요");
  });
});
