/**
 * 에이전트 훅이 내는 재기(순수): 세션 시작의 노출, 색인에서 본문을 연 때, 턴 끝의 호출·도구·토큰을 이름과 숫자로만 뽑는다.
 * 훅 스크립트는 의존성 없이 돌아야 해서(새 세션엔 node_modules가 없다) 이 함수들을 글로 옮겨 싣는다(SIGNAL_FUNCTIONS):
 * 그래서 함수마다 스스로 완결되어 있다(인자와 내장, 이 목록의 다른 함수만 부른다). 시험은 이 함수와 만든 스크립트를 함께 돌린다
 * @intent rule:dna.measure-events@1 rule:dna.checks-guard@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import type { TurnLog } from "../../contracts/harness";
import type { Shape } from "./event";

/** 사본(intents/*.md)과 지시 글에서 의도 id → 판(`id` · 판 N) */
export function revsIn(texts: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const re = /`((?:rule|principle|context|concept|command|spec|guide):[a-z0-9][a-z0-9.-]*)`\s*·\s*판\s*(\d+)/g;
  for (const t of texts) for (const m of t.matchAll(re)) out[m[1]!] = Number(m[2]);
  return out;
}

/**
 * 늘 실리는 글(지시 글)의 노출: 전문으로 실린 규칙(제목 아래 `id` · 판 N)과 색인으로만 실린 규칙(id만, 판은 사본에서), 글자 수.
 * 판을 모르는 id는 노출에 넣지 않는다(짐작하지 않는다). 관계 줄(`id@판`)로만 나온 id는 노출이 아니다(가리키기만 한다)
 */
export function exposureOf(texts: readonly string[], copies: readonly string[]): { rules: string[]; index: string[]; chars: number } {
  const full = revsIn(texts);
  const known = revsIn(copies);
  const mentioned = new Set<string>();
  const re = /`((?:rule|principle|context|concept|command|spec|guide):[a-z0-9][a-z0-9.-]*)`/g;
  for (const t of texts) for (const m of t.matchAll(re)) mentioned.add(m[1]!);
  const rules = Object.keys(full).sort().map((id) => `${id}@${full[id]}`);
  const index = [...mentioned].filter((id) => full[id] === undefined && known[id] !== undefined).sort().map((id) => `${id}@${known[id]}`);
  return { rules, index, chars: texts.reduce((n, t) => n + t.length, 0) };
}

/**
 * 셸 명령에서 색인의 본문을 연 의도 id(`dna intent show <id>`, 에이전트 입구 `node .neuron/agent.mjs show <id>`, 옛 자리 폴더 .dna/도). 명령 글은 바깥으로 나가지 않고 id만 남는다.
 * 입구는 어느 자리에서 불러도 같다(`node /home/user/repo/.dna/agent.mjs`, `node repo/.dna/…`: 저장소 위에서 뜬 클라우드 세션이 흔히 이렇게 부른다. 2026-11-08 시험표: 절대 경로로 연 것이 opened에 빠짐).
 * 명령으로 부른 때만 센다: 줄 처음이나 `;`·`&&`·`|`·`(` 뒤에서(앞에 `npx`·`VAR=값` 허용). 다른 명령의 글(echo 안의 따옴표 등)에 든 것은 세지 않는다(2026-11-03 시험 명령의 echo 글이 열림 1건으로 들어간 일)
 */
export function openedOf(command: unknown): string[] {
  if (typeof command !== "string") return [];
  const re = /(?:^|[;&|(]|\n)\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:(?:npx\s+(?:--no-install\s+|-y\s+)?)?dna\s+intent|(?:node\s+)?(?:[^\s;&|()]*\/)?\.(?:dna\/dna|neuron\/neuron)\.mjs['"]?\s+intent|(?:node\s+)?(?:[^\s;&|()]*\/)?\.(?:dna|neuron)\/agent\.mjs['"]?)\s+show\s+['"]?((?:rule|principle|context|concept|command|spec|guide):[a-z0-9][a-z0-9.-]*?)(?:@\d+)?['"]?(?=\s|$|[;&|)])/g;
  return [...new Set([...command.matchAll(re)].map((m) => m[1]!))];
}

/**
 * 턴 요약(turn.ended의 칸): 하네스 기록(TurnLog, 하네스 어댑터가 읽은 것)에서 호출 수·도구 종류마다 수·토큰·컨텍스트 크기·컨텍스트를 늘린 도구.
 * context는 호출마다 받은 입력(캐시 아닌 것 + 캐시 읽기 + 캐시 쓰기)의 처음·끝·가장 큰 값, grew는 앞 호출보다 는 입력을 앞 호출이 부른 도구 이름마다 나눠 더한 것(도구가 없으면 사람 말 몫 prompt, 가장 많이 늘린 다섯).
 * 는 몫에는 앞 응답의 글도 섞인다(도구 결과만 따로 셀 수 없다). 이름 모양이 아닌 도구 이름은 other(내용이 섞여 나가지 않게)
 */
export function turnOf(log: TurnLog, S: Shape): { calls: number; tools: Record<string, number>; tokens: Record<string, number>; context: Record<string, number>; grew: Record<string, number>; model?: string; version?: string } {
  const NAME = new RegExp(S.toolName);
  const tools: Record<string, number> = {};
  for (const t of log.tools) tools[t.kind] = (tools[t.kind] ?? 0) + 1;
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const sizes: number[] = [];
  const grown: Record<string, number> = {};
  log.calls.forEach((c, i) => {
    tokens.input += c.input;
    tokens.output += c.output;
    tokens.cacheRead += c.cacheRead;
    tokens.cacheWrite += c.cacheWrite;
    const size = c.input + c.cacheRead + c.cacheWrite;
    const prev = sizes[i - 1];
    if (prev !== undefined && size > prev) {
      const before = log.tools.filter((t) => t.call === i - 1).map((t) => (NAME.test(t.name) ? t.name : "other"));
      const names = before.length ? before : ["prompt"];
      const share = Math.round((size - prev) / names.length);
      for (const name of names) grown[name] = (grown[name] ?? 0) + share;
    }
    sizes.push(size);
  });
  const context: Record<string, number> = sizes.length ? { start: sizes[0]!, end: sizes[sizes.length - 1]!, peak: Math.max(...sizes) } : {};
  const grew = Object.fromEntries(Object.entries(grown).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, S.maxGrew));
  return { calls: log.calls.length, tools, tokens, context, grew, ...(log.model ? { model: log.model } : {}), ...(log.version ? { version: log.version } : {}) };
}

/**
 * 턴 안 호출마다의 이벤트 초안(llm.called·tool.called, 순수): 턴(trace) 아래 모델 호출이 span이고, 도구 호출은 그것을 부른 모델 호출을 parent로 둔다.
 * 싣는 것은 id·종류·이름 모양·수뿐이다(모양은 계약 SHAPE에서 받는다: 훅 스크립트에 실려 스스로 완결). size: 모델 호출은 받은 입력 토큰, 도구는 결과 글자 수의 토큰 어림(4자에 1). 멈춘 까닭은 아는 것만, 모르면 other
 */
export function turnDraftsOf(log: TurnLog, trace: string, S: Shape): Record<string, unknown>[] {
  const ID = new RegExp(S.token), NAME = new RegExp(S.toolName);
  const STOPS: readonly string[] = S.types.stop.of;
  const spanOf = (id: string, prefix: string, i: number) => (ID.test(id) ? id : prefix + i);
  const calls = log.calls.map((c, i) => ({
    kind: "llm.called", source: "hook", trace, span: spanOf(c.id, "c", i), parent: trace,
    ...(c.model && c.model !== "<synthetic>" ? { model: c.model } : {}),
    tokens: { input: c.input, output: c.output, cacheRead: c.cacheRead, cacheWrite: c.cacheWrite },
    size: c.input + c.cacheRead + c.cacheWrite,
    ...(c.stop ? { stop: STOPS.includes(c.stop) ? c.stop : "other" } : {}),
    ...(c.ms !== undefined ? { ms: Math.round(c.ms) } : {}),
  }));
  const tools = log.tools.map((t, i) => ({
    kind: "tool.called", source: "hook", trace, span: spanOf(t.id, "t", i), parent: calls[t.call]?.span ?? trace,
    tool: t.kind, ...(NAME.test(t.name) ? { name: t.name } : {}),
    ...(t.result !== undefined ? { size: Math.ceil(t.result / 4) } : {}),
    ...(t.error ? { error: true } : {}),
    ...(t.ms !== undefined ? { ms: Math.round(t.ms) } : {}),
  }));
  return [...calls, ...tools];
}

/** git origin 주소 → owner/name(GitHub 주소나 세션 프록시의 /git/owner/name). 못 읽으면 undefined */
export function repoOfUrl(url: string | null | undefined): string | undefined {
  const u = String(url ?? "").trim();
  return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(u)?.[1] ?? /\/git\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(u)?.[1];
}

/** 훅 스크립트에 글로 옮겨 싣는 함수들(차례대로 싣는다) */
export const SIGNAL_FUNCTIONS = [revsIn, exposureOf, openedOf, turnOf, turnDraftsOf, repoOfUrl] as const;
