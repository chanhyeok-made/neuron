/**
 * 보기 문의 조립(틀만 받은 트리가 도는 조립): 공개 트리에 있는 구현 예를 틀의 조립 모양으로 잇는다. 우리 층이 있는 꾸러미는 이 조립으로 돌지 않는다(문 고르기 contracts/door.ts).
 * 바깥에 닿는 것은 준 자리뿐이다:
 * - 원천: 기본 종류는 파일(file, 준 폴더만). 믿는 원천(trusted)은 없다: 다른 종류(sql·notion)도 선언·조직 값이 준 자리에만 닿는다. 원천 이름(조직이 고른 종류)은 이 조립에 없다(source-names.test.ts)
 * - 재기: 싱크 주소와 키를 조직 값(metrics)이나 환경 변수로 주지 않으면 아무것도 보내지 않는다(틀의 metricsFor)
 * - 전화기·키 받는 곳: 그 환경 변수를 준 자리(자리가 띄운 세션)에서만 연다
 * 시험 조립(src/__fixtures__/example-assembly.ts)이 이 조각을 그대로 쓰고 원천 표(구현 예 원천 종류를 모두 끼운 것)만 바꾼다(같은 구현 하나, principle:code.one-implementation)
 * @intent principle:meta.layers@4 rule:dna.abstract-first@1 principle:code.one-implementation@1
 */
import { type Assembly, FILE_SOURCE, type InstalledMetrics, type InstalledPhone, type InstalledSources, SQL_SOURCE } from "../frame";
import type { AgentAdapter, AgentId, HarnessProbe, HarnessScript, OpenWork } from "../frame";
import { TRACER_WIRE } from "../metrics/adapters/tracer";
import { tracerQuery } from "../metrics/adapters/tracer-query";
import { agentsMd } from "../setup/agents/agents-md";
import { claude } from "../setup/agents/claude";
import { gemini } from "../setup/agents/gemini";
import { grok } from "../setup/agents/grok";
import { pi } from "../setup/agents/pi";
import { NOTION_SOURCE } from "../setup/adapters/notion-source";
import { PHONE_ENV, phoneAccessOf, phoneApprovals, phoneRoutine, phoneSaid } from "../setup/adapters/phone-approvals";
import { SEAT_KEY_SINK } from "../setup/adapters/seat-key-sink";
import { CLAUDE_CODE_PROBE, CLAUDE_CODE_SCRIPT } from "../setup/domain/harness/claude-code";
import { CODEX_PROBE, CODEX_SCRIPT } from "../setup/domain/harness/codex";
import { GEMINI_PROBE, GEMINI_SCRIPT } from "../setup/domain/harness/gemini";
import { GROK_PROBE, GROK_SCRIPT } from "../setup/domain/harness/grok";
import { PI_PROBE, PI_SCRIPT } from "../setup/domain/harness/pi";

export const PUBLIC_SOURCES: InstalledSources = { default: "file", trusted: [], kinds: { file: FILE_SOURCE, sql: SQL_SOURCE, notion: NOTION_SOURCE } };

export const METRICS: InstalledMetrics = { wire: TRACER_WIRE, query: (host, key) => tracerQuery(host, key), queryKeySay: "재기 싱크의 읽기 키" };

export const PHONE: InstalledPhone = {
  env: PHONE_ENV,
  open: (env) => {
    const a = phoneAccessOf(env);
    return a.ok ? { ok: true, line: { approvals: phoneApprovals(a.access), said: phoneSaid(a.access), routine: phoneRoutine(a.access) } } : a;
  },
};

export const HARNESS_PROBES: readonly HarnessProbe[] = [CLAUDE_CODE_PROBE, CODEX_PROBE, PI_PROBE, GROK_PROBE, GEMINI_PROBE];
export const HARNESS_SCRIPTS: readonly HarnessScript[] = [CLAUDE_CODE_SCRIPT, CODEX_SCRIPT, PI_SCRIPT, GROK_SCRIPT, GEMINI_SCRIPT];
export const AGENTS: Record<AgentId, AgentAdapter> = { claude, "agents-md": agentsMd, pi, grok, gemini };

/** 열린 일을 맡는 도구는 고르지 않았다: 지어낸 글을 싣지 않는다(글 null이면 지시 글에 싣지 않고 할 것으로 알린다) */
export const PUBLIC_OPEN_WORK: OpenWork = { tool: "open-work", guide: null };

export const PUBLIC_ASSEMBLY: Assembly = {
  sources: PUBLIC_SOURCES,
  metrics: METRICS,
  phone: PHONE,
  harnesses: { probes: HARNESS_PROBES, scripts: HARNESS_SCRIPTS, agents: AGENTS },
  openWork: PUBLIC_OPEN_WORK,
  keySink: SEAT_KEY_SINK,
};
