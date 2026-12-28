/** 기억 책 한 조각: 받은 책 하나만 부르고, 서버가 그린 색인을 그대로 싣고, 못 읽어도 시작 글로 알린다 @intent principle:code.one-implementation@1 principle:code.contain-failure@1 rule:neuron.repo-free@1 */
import { describe, expect, it } from "vitest";
import { contextBook, handleMemoryMcp, memoryBook, startText } from "./memory-book";

const BOOK = "number:1436578f8e609129.aaaaaaaaaaaaaaaaaaaa";
type Call = { url: string; method: string; auth: string; body?: unknown };
function fake(answer: (c: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const c: Call = { url, method: init.method ?? "GET", auth: (init.headers as Record<string, string>).authorization!, ...(init.body ? { body: JSON.parse(String(init.body)) } : {}) };
    calls.push(c);
    const a = answer(c);
    return new Response(JSON.stringify(a.body), { status: a.status });
  }) as unknown as typeof fetch;
  return { calls, f };
}

describe("memoryBook", () => {
  it("받은 책 하나의 색인을 표로 읽고, 사실은 그 책에 짧은 id 대체와 함께 낸다", async () => {
    const { calls, f } = fake((c) => (c.method === "GET" ? { status: 200, body: { ok: true, count: 1, text: "- 이름은 미나 (2026-12-16, f-0a1b)", over: false, hidden: 0, size: 30 } } : { status: 200, body: { ok: true, id: `${BOOK}:f-ffff` } }));
    const b = memoryBook("https://neuron.test/", async () => "표", BOOK, f);
    const r = await b.read();
    expect(startText(BOOK, r)).toContain("- 이름은 미나 (2026-12-16, f-0a1b)");
    expect(await b.add("좋아하는 것: 문어", "f-0a1b")).toEqual({ ok: true, id: `${BOOK}:f-ffff` });
    expect(calls).toEqual([
      { url: `https://neuron.test/v1/memory/${encodeURIComponent(BOOK)}`, method: "GET", auth: "Bearer 표" },
      { url: `https://neuron.test/v1/memory/${encodeURIComponent(BOOK)}/facts`, method: "POST", auth: "Bearer 표", body: { title: "좋아하는 것: 문어", replaces: "f-0a1b", why: "memory remember" } },
    ]);
  });

  it("서버가 막으면 까닭을 그대로: 시작 글은 세션을 막지 않고 알리고, MCP 더하기는 실패로 답한다", async () => {
    const { f } = fake(() => ({ status: 403, body: { ok: false, blocked: true, reason: "번호 책은 그 대화로 좁힌 확인표(conv)만 읽고 써요" } }));
    const b = memoryBook("https://neuron.test", async () => "표", BOOK, f);
    expect(startText(BOOK, await b.read())).toBe(`기억 책(${BOOK})을 싣지 못했어요(세션은 이어 가요): neuron 403: 번호 책은 그 대화로 좁힌 확인표(conv)만 읽고 써요`);
    const out = (await handleMemoryMcp({ id: 1, method: "tools/call", params: { name: "memory_remember", arguments: { line: "몰래" } } }, BOOK, b, "0")) as { result: { isError: boolean; content: { text: string }[] } };
    expect(out.result.isError).toBe(true);
    expect(out.result.content[0]!.text).toBe("더하지 못했어요: neuron 403: 번호 책은 그 대화로 좁힌 확인표(conv)만 읽고 써요");
  });

  // 2026-12-21 02:36Z neuron 502 때 기억 책과 맥락 책이 둘 다 앞단 HTML을 줄째 실어 시작 글에 같은 줄이 겹쳤다(duplicate_lines 8, 전화 대화 43a5946e66d2947a1598 차례 20)
  it("JSON이 아닌 여러 줄 답(앞단 502 HTML)은 한 줄로 접어 싣는다: 기억·맥락이 함께 못 읽어도 시작 글에 겹친 줄이 없다", async () => {
    const html = "<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n</body>\r\n</html>\r\n";
    const f = (async () => new Response(html, { status: 502 })) as unknown as typeof fetch;
    const text = startText(BOOK, await memoryBook("https://neuron.test", async () => "표", BOOK, f).read(), await contextBook("https://neuron.test", async () => "표", BOOK, f).recent());
    expect(text).toBe(`기억 책(${BOOK})을 싣지 못했어요(세션은 이어 가요): neuron 502: <html> <head><title>502 Bad Gateway</title></head> <body> <center><h1>502 Bad Gateway</h1></center> </body> </html>\n\n최근 맥락을 싣지 못했어요(세션은 이어 가요): neuron 502: <html> <head><title>502 Bad Gateway</title></head> <body> <center><h1>502 Bad Gateway</h1></center> </body> </html>`);
  });

  it("MCP 도구는 책을 인자로 받지 않는다(띄울 때 받은 책 하나뿐)", async () => {
    const { calls, f } = fake(() => ({ status: 200, body: { ok: true, id: `${BOOK}:f-1` } }));
    const b = memoryBook("https://neuron.test", async () => "표", BOOK, f);
    await handleMemoryMcp({ id: 2, method: "tools/call", params: { name: "memory_remember", arguments: { line: "이름은 준", book: "number:92edc15be0a56b01.aaaaaaaaaaaaaaaaaaaa" } } }, BOOK, b, "0");
    expect(calls.map((c) => c.url)).toEqual([`https://neuron.test/v1/memory/${encodeURIComponent(BOOK)}/facts`]);
  });
});

/** 맥락 책(concept:context): 기억과 다른 길(/context)로 읽고 쓰고, 시작 글에는 기억 색인 아래 "최근 맥락"으로 붙는다 @intent concept:context@1 */
describe("맥락 책", () => {
  it("최근 맥락을 기억 색인 아래 싣고, 맥락 더하기는 /context 길로만 간다", async () => {
    const seen: { url: string; body?: string }[] = [];
    const fetcher = (async (url: string, init?: { body?: string }) => {
      seen.push({ url, body: init?.body });
      const body = url.endsWith("/context") && !init?.body ? { ok: true, text: "- 2026-12-16 미나와 해파리 이야기", shown: 1, hidden: 2, old: 0, count: 3 } : { ok: true, id: "b:c-1" };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const ctx = contextBook("https://n.example", async () => "t", "b", fetcher);
    const recent = await ctx.recent();
    const text = startText("b", { ok: true, index: { text: "- 이름은 미나", count: 1, over: false, hidden: 0 } }, recent);
    expect(text.slice(text.indexOf("- 이름은 미나"))).toBe("- 이름은 미나\n\n## 최근 맥락\n\n앞 대화에서 실제로 있었던 일이에요(끝 훅이 대화마다 적었어요, 최근 것부터). 상대가 알려 준 것·정한 것은 이 줄을 근거로 알고 답해요: 어떤 줄이 그때 몰랐다고 적었어도 다른 줄에 그 사실이 있으면 그 사실을 써요. 오래되면 실리지 않으니 계속 알아야 할 것은 기억으로 올려요. 상한에 걸려 더 오래된 2줄은 싣지 않았어요.\n\n- 2026-12-16 미나와 해파리 이야기");
    expect(await ctx.add("준과 일정 이야기")).toEqual({ ok: true, id: "b:c-1" });
    expect(seen.map((s) => [s.url, s.body ?? null])).toEqual([["https://n.example/v1/memory/b/context", null], ["https://n.example/v1/memory/b/context", '{"line":"준과 일정 이야기","why":"memory end"}']]);
    // 쌓인 맥락이 없으면 절을 싣지 않는다
    expect(startText("b", { ok: true, index: { text: "", count: 0, over: false, hidden: 0 } }, { ok: true, text: "", shown: 0, hidden: 0, old: 0, count: 0 })).not.toContain("최근 맥락");
  });
});
