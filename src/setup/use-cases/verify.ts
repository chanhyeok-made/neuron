/** check에서 파일 맞추기 말고 더 보는 것(켜졌을 때만): 검사 목록 하나. 결과는 층과 상관없는 지적 한 모양이라 검사 문(gate)이 한 번 거른다 */
import type { NeuronConfig } from "../domain/config";
import type { Ports } from "../ports";
import type { Finding, FindingBody } from "../../contracts/layer";
import { type Channel, contextFindings, DEFAULT_CONTEXT_BUDGET, hookContextOf } from "../domain/context";
import { channelsOfAgents, harnessesOf, harnessGaps, hookShapesOfAgents } from "../compose";
import { existsIn, missingRefs, refsIn } from "../domain/refs";
import { runnerFindings } from "../modules/runner";
import { FLOOR_COMMAND, floorDeclared } from "../modules/floor";
import { SESSION_FILE, sessionMaxOf } from "../modules/session";
import { worklogStartHook } from "../modules/worklog";
import { checkIntents, INTENT_PROBLEM_RULE, intentGraph, intentRuleOf } from "./intent";
import { globHits } from "../domain/glob";
import { neuronCopies, leftCopyLists } from "../domain/copy";
import { guardProblem, guardRefs } from "../../intent/guard";
import { ALWAYS_RULES_MAX } from "../domain/context";
import { RECHECK_FILE, readRechecks, recheckFindings } from "../domain/recheck";
import { NEURON_CLI } from "../../contracts/cli";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { legacyShapes } from "../domain/legacy";
import { untilFindings, untilMarks } from "../domain/until";
import { handEdited } from "../../intent/format";
import type { Facts } from "../domain/facts";
import { PARTS_LAYER, type PartSeen } from "../domain/parts";
import type { ProjectParts } from "../domain/source-schema";
import { CONTEXT_LAYER, type ContextBundle, listedIds } from "../domain/context-bundle";
import { HOOKS_LAYER } from "../domain/judges";
import type { Hook } from "../domain/setup";
import { PRODUCT } from "../../contracts/neuron-package";

/** 검사가 보는 것 가운데 원천에서 미리 읽어 둔 것: 원천의 사실(2층), 세울 맥락 묶음(3층) */
/** found: 프로젝트 DB에서 읽은 부분(SourceStore.parts, 못 읽었으면 없다) */
export type CheckSeen = { /** 오늘(YYYY-MM-DD, 날짜를 보는 검사): 없으면 지금 */ today?: string; facts?: Facts; context?: ContextBundle; found?: ProjectParts; /** 모듈이 만든 가운데 설정에서 대조에 쓰는 것: 훅·경로 규칙 수(4층), 원천 허락이 있나(5층) */ made?: { hooks: readonly Hook[]; pathRules: number; permissions: boolean; workTool: boolean; phone: boolean } };
/** 지울 날(@until)만 보기: check의 검사 `until`과 선언 없이 도는 `neuron until`이 같이 쓴다. 파일만 읽어 원천도 선언도 필요 없다 */
export function untilReport(files: Pick<Ports["files"], "list" | "read">, today = new Date().toISOString().slice(0, 10)): { summary: string; findings: readonly FindingBody[] } {
  // neuron이 만든 사본의 지울 날은 neuron의 것이라 이 저장소에서 막지 않는다(domain/copy neuronCopies)
  const all = files.list("."), read = (path: string) => files.read(path);
  const copies = neuronCopies(all, read);
  const found = untilMarks(all.filter((f) => !copies.has(f)), read);
  return { summary: `지울 날 표시 ${found.marks.length}곳`, findings: untilFindings(found, today) };
}

/**
 * 검사 하나: 어느 층의 검사인지, 선언으로 켜는지, 보고 지적을 낸다. 모든 검사가 contracts/layer의 Finding 한 모양을 낸다(구성도 문서 14df4ee6 7절 4a)
 */
export type Check = { id: string; layer: string; enabled(c: NeuronConfig, seen: CheckSeen): boolean; run(c: NeuronConfig, p: Ports, seen: CheckSeen): { summary: string; findings: readonly FindingBody[] } };
/** 검사 하나의 결과: 검사 id(by)·층·요약·지적 */
export type Report = { by: string; layer: string; summary: string; findings: readonly Finding[] };

/** 하네스마다 세션을 열 때 읽는 통로: 무엇을 읽는지는 어댑터가 알고(channels), 여기선 모듈이 시작 훅으로 넣는 글만 모아 넘긴다 */
export function channelsOf(c: NeuronConfig, read: (path: string) => string | null, list: (dir: string) => readonly string[] = () => []): { agent: string; channels: Channel[]; maxBytes?: number }[] {
  const start = worklogStartHook(c);
  const hooks = [...(start ? [start] : []), ...(c.context?.sessionHooks ?? [])];
  const hookText = hooks.flatMap((path) => { const t = read(path); return t === null ? [] : [{ path, text: hookContextOf(t) }]; });
  // 세션 잇기 훅이 넣는 글은 세션마다 원천에서 받아 미리 읽을 수 없다: 상한만큼 센다(겹침은 볼 글이 없다)
  if (c.session) hookText.push({ path: `${SESSION_FILE}(세션마다 받는 글, 상한)`, text: " ".repeat(sessionMaxOf(c.session)) });
  return channelsOfAgents(c, read, list, hookText);
}

export const CHECKS: readonly Check[] = [
  {
    // 옛 모양(도식 7d): 제품 코드가 cli 꾸러미의 속 경로를 가져오는 곳을 막는다. 옛 내보내기는 v0.133.0에서 지워 그 가져오기는 더 풀리지 않는다
    id: "legacy",
    layer: "project",
    enabled: () => true,
    run(_c, p) {
      const found = legacyShapes(p.files.list("."), (path) => p.files.read(path));
      const lines = found.map((x) => ({ level: "error" as const, say: `옮길 것(옛 길은 v0.133.0에서 지웠어요): ${x.say}`, rule: "rule:neuron.source-copy" }));
      return { summary: `옛 모양 ${found.length}곳`, findings: lines };
    },
  },
  {
    // 사본 손 고침: neuron이 원천에서 만든 사본(머리 줄 "원천 문서 … · 지문 …")의 글이 지문과 다르면 손으로 고친 것이라 막는다.
    // 원천을 읽지 않고 가른다(키 없는 자리·원천이 앞선 때도 딱 갈린다). 지문 없는 옛 사본은 가를 수 없어 보지 않는다: 다음 세우기가 단다
    id: "copies",
    layer: "project",
    enabled: () => true,
    run(_c, p) {
      const edited = p.files.list(".").filter((path) => path.endsWith(".md")).filter((path) => { const t = p.files.read(path); return !!t?.startsWith("<!-- 원천 문서 ") && handEdited(t); });
      return { summary: `손으로 고친 사본 ${edited.length}개`, findings: edited.map((path) => ({ level: "error" as const, say: `${path}: ${PRODUCT}이 원천에서 만든 사본인데 글이 머리 줄의 지문과 달라요(손으로 고쳤어요)`, fix: `손 고침은 되돌리고(git checkout), 바꿀 것은 원천에서 고친 뒤 \`${NEURON_CLI} apply\`로 가져와요`, rule: "principle:meta.one-source", key: `copies:${path}` })) };
    },
  },
  {
    // 지울 날 표시(@until): 남겨 둔 옛 가지·임시 길에 단 날이 지나면 막는다. 날짜를 검사가 기억한다(domain/until.ts)
    id: "until",
    layer: "project",
    enabled: () => true,
    run(_c, p, seen) {
      return untilReport(p.files, seen.today);
    },
  },
  {
    // 남은 사본: copy.dir을 바꾸거나 copy를 걷으면 옛 사본 폴더는 맞추는 모듈이 없다. 남았다고 알리기만 한다(domain/copy leftCopyLists)
    id: "copy-left",
    layer: "project",
    enabled: () => true,
    run(c, p) {
      const left = leftCopyLists(p.files.list("."), c.copy?.dir ?? null);
      return {
        summary: `남은 사본 목록 ${left.length}개`,
        findings: left.map((path) => ({ level: "warn" as const, say: `${path}: 선언의 copy가 가리키지 않는 ${PRODUCT} 사본이 남았어요(${PRODUCT}이 더는 맞추지 않아요)`, fix: `그 목록에 적힌 파일과 목록 파일을 지워요(같은 폴더의 손으로 둔 파일은 남겨요). 다시 받으려면 ${DECLARATION_LABEL}의 copy.dir을 그 폴더로 둬요`, rule: "principle:meta.one-source", key: `copy-left:${path}` })),
      };
    },
  },
  {
    // 검사 바닥이 없는 저장소: 그 저장소에서 일하는 쪽이 check에서 보게 알리기만 한다(막지 않고 선언을 대신 넣지 않는다: 어느 검사를 둘지는 주인 몫).
    // 지시 글에는 싣지 않는다(늘 싣는 글을 늘리지 않는다, meta.lean-context). 저장소 없는 자리(bare)는 둘 곳이 없어 보지 않는다.
    // 여러 저장소를 한 번에 보는 쪽은 neuron repos(use-cases/repos). 부탁: 조정 전화 대화 baf58cc13ed2699fddc3 차례 1
    id: "floor",
    layer: "project",
    enabled: (c) => !c.bare && !floorDeclared(c),
    run: () => ({
      summary: "검사 바닥 없음",
      findings: [{ level: "note" as const, say: `${DECLARATION_LABEL}에 검사 바닥(floor 칸)이 없어요: 올리기 전·CI가 같은 한 문으로 검사를 돌리고, 세는 검사는 기준 판보다 늘 때만 막는 틀을 아직 쓰지 않아요`, fix: `${PRODUCT} 꾸러미의 docs/floor.md "들이는 차례"대로 지금 CI의 검사를 floor 칸에 옮기고 CI를 \`${FLOOR_COMMAND} --ci\`로 바꿔요(어느 검사를 둘지는 이 저장소가 골라요)`, rule: "principle:meta.check-over-memory", key: "floor:none" }],
    }),
  },
  {
    // 지시 글(세션마다 읽는 글과 경로로 실리는 규칙 파일)이 가리키는 경로·스크립트가 저장소에 있나. 원천의 행이 옛 자리를 가리키면 원천에서 고친다
    id: "refs",
    layer: "context",
    enabled: () => true,
    run(c, p) {
      const read = (path: string) => p.files.read(path);
      const docs = new Map<string, string>();
      for (const { channels } of channelsOf(c, read, (dir) => p.files.list(dir))) for (const ch of channels) if (!ch.path.includes("(")) docs.set(ch.path, ch.text);
      for (const path of p.files.list(".claude/rules").filter((x) => x.endsWith(".md"))) docs.set(path, read(path) ?? "");
      // 스크립트는 루트와 작업 공간(하위 package.json) 어디에 있어도 된다
      const all = p.files.list(".");
      const scripts = all.filter((x) => x === "package.json" || x.endsWith("/package.json")).flatMap((x) => { try { return Object.keys((JSON.parse(read(x) ?? "{}") as { scripts?: Record<string, string> }).scripts ?? {}); } catch { return []; } });
      const has = existsIn(all, scripts);
      const lines = [...docs].flatMap(([path, text]) => missingRefs(refsIn(text), has).map((r) => ({ level: "error" as const, say: `${path}가 가리키는 ${r.kind === "script" ? `npm run ${r.ref}` : r.ref}가 저장소에 없어요: 옮겼거나 지웠으면 그 글의 원천(의도 행·선언)에서 고쳐요`, rule: "rule:neuron.checks-guard", key: `refs:${path}:${r.ref}` })));
      return { summary: `지시 글 ${docs.size}개의 가리킴`, findings: lines };
    },
  },
  {
    id: "intent",
    layer: "parts",
    enabled: (c) => !!c.intent,
    run(c, p, seen) {
      // 원천을 읽은 층의 사실: 읽지 못한 문서가 있으면 의도 목록이 다 있지 않아 "없는 의도"는 가르지 않고 한 줄로 알린다(읽기 실패 자체는 1층 할 것이 알린다)
      const r = checkIntents(c.intent!, p.files, Object.keys(seen.facts?.docErrors ?? {}));
      // 요약은 이 검사가 낸 다시 볼 것도 센다: 요약의 "다시 볼 것"이 recheck(의도 사이)만 세어, 위에 판 어긋남 줄이 있는데 "다시 볼 것 0개"로 읽혔다(2026-11-22 한 소비 자리, 대화 ac7cf63f7ce93a3a9aab 차례 23)
      const notes = r.findings.filter((f) => f.level !== "error").length;
      return { summary: `의도 ${r.count}개${notes ? `(다시 볼 것 ${notes}개)` : ""}`,
        findings: [...r.problems.map((say) => ({ level: "error" as const, say: `의도 오류 ${say}`, rule: INTENT_PROBLEM_RULE })), ...(r.unread.length ? [{ level: "note" as const, say: `원천 문서 ${r.unread.length}개를 읽지 못해 의도가 다 있지 않아요: 코드 표시·관계가 없는 의도를 가리키는지는 보지 않았어요`, rule: "principle:data.fail-loudly" }] : []), ...r.findings.map((f) => ({ level: f.level === "error" ? ("error" as const) : ("note" as const), say: `${f.level === "error" ? "의도 오류" : "다시 볼 것"} ${f.intent}: ${f.message}`, rule: intentRuleOf(f.code) }))],
      };
    },
  },
  {
    // 의도의 경로(실리는 자리)·참조(기대는 자리) 글롭이 저장소 파일 어디에도 안 맞으면 낡은 것: 코드가 옮겨졌다. 막지 않고 다시 볼 것으로 알린다
    id: "paths",
    layer: "parts",
    enabled: (c) => !!c.intent,
    run(c, p) {
      const all = p.files.list(".");
      const gone = intentGraph(c.intent!, p.files).filter((x) => x.state !== "안 씀").flatMap((x) => [...(x.paths ?? []).map((g) => ({ x, g, what: "경로" })), ...(x.refs ?? []).map((g) => ({ x, g, what: "참조" }))]).filter(({ g }) => !globHits(g, all));
      const conds = Object.entries(c.intent!.whenPaths ?? {}).flatMap(([k, gs]) => gs.filter((g) => !globHits(g, all)).map((g) => ({ level: "note" as const, say: `다시 볼 것 intent.whenPaths.${k}: \`${g}\`에 맞는 파일이 없어요. 옮겼으면 선언을 고쳐요`, rule: "rule:neuron.checks-guard" })));
      const lines = [...conds, ...gone.map(({ x, g, what }) => ({ level: "note" as const, say: `다시 볼 것 ${x.id}: ${what} \`${g}\`에 맞는 파일이 없어요. 옮겼으면 원천 행의 ${what}를 고쳐요`, rule: "rule:neuron.checks-guard" }))];
      return { summary: `안 맞는 글롭 ${lines.length}개`, findings: lines };
    },
  },
  {
    // 지키는 것 칸이 가리키는 시험(`파일::시험`)이 있고 건너뛰지 않나. 가리킨 의도는 지시 글에 한 줄로만 실리니, 시험이 사라지면 그 규칙은 아무도 안 지킨다
    id: "guard",
    layer: "parts",
    enabled: (c) => !!c.intent,
    run(c, p) {
      const refs = intentGraph(c.intent!, p.files).filter((x) => x.state !== "안 씀").flatMap((x) => guardRefs(x.guard).map((r) => ({ id: x.id, ...r })));
      const lines = refs.flatMap((r) => {
        const text = p.files.read(r.file);
        const why = text === null ? `시험 파일 ${r.file}이 없어요` : guardProblem(text, r.name) === "missing" ? `${r.file}에 시험 "${r.name}"이 없어요` : guardProblem(text, r.name) === "skipped" ? `${r.file}의 시험 "${r.name}"을 건너뛰어요` : null;
        return why ? [{ level: "error" as const, say: `${r.id}를 지키는 시험: ${why}. 시험을 되살리거나 원천 행의 지키는 것을 고쳐요(지시 글엔 한 줄로만 실려요)`, rule: "rule:neuron.checks-guard", key: `guard:${r.id}:${r.file}::${r.name}` }] : [];
      });
      return { summary: `지키는 시험 ${refs.length}개`, findings: lines };
    },
  },
  {
    id: "recheck",
    layer: "parts",
    enabled: (c) => !!c.intent,
    run(_c, p) {
      const open = readRechecks(p.files.read(RECHECK_FILE));
      const lines = recheckFindings(open, new Date().toISOString().slice(0, 10));
      return { summary: `의도 사이 다시 볼 것 ${Object.keys(open).length}개`, findings: lines };
    },
  },
  {
    id: "runner",
    layer: "project",
    enabled: (c) => !!c.runner?.mac,
    run(c, p) {
      const files = p.files.list(".github/workflows").filter((f) => /\.ya?ml$/.test(f));
      const found = files.flatMap((f) => runnerFindings(f, p.files.read(f) ?? "", c.runner!.mac.label));
      return { summary: `워크플로 ${files.length}개`, findings: found.map((x) => ({ level: "error" as const, say: `러너 ${x.file} ${x.job}: ${x.say}`, rule: "rule:neuron.checks-guard", key: `runner:${x.file}:${x.job}` })) };
    },
  },
  {
    // 2층 원천의 부분: 요구·만들기는 층이(순수), 보기는 이미 원천에서 읽어 둔 사실에서. 요구한 부분이 빠졌거나 스펙이 비면 여기서 한 번만 알린다
    id: "parts",
    layer: PARTS_LAYER.id,
    enabled: (_c, seen) => !!seen.facts,
    run(c, _p, { facts: f, found }) {
      const need = PARTS_LAYER.requires(c);
      const bound = PARTS_LAYER.build(c);
      const at: PartSeen["at"] = Object.fromEntries(Object.values(bound).flat().map((ref) => { const d = f!.docs[ref]; return [ref, d ? { ...(d.fields ? { fields: d.fields } : {}), ...(d.rows ? { rows: d.rows.length, items: d.rows.map((r) => ({ id: String(r.values.id ?? ""), title: r.title, body: r.body })) } : {}) } : { error: f!.docErrors[ref] ?? "읽지 않음" }]; }));
      const seen: PartSeen = { at, ...(found ? { found } : {}) };
      return { summary: `원천 부분 ${Object.keys(bound).length}개(요구 ${need.needs.length}개${found ? `, 프로젝트 DB에서 찾은 ${found.parts.length}개` : ""})`, findings: PARTS_LAYER.compare(need, bound, seen) };
    },
  },
  {
    // 4층 훅 판정: 켜져야 할 판정(부분·기능이 있나)마다 그 때의 훅이 있나, 훅을 다는 하네스가 그 훅의 사실을 줄 수 있나
    id: "hooks",
    layer: HOOKS_LAYER.id,
    enabled: (_c, seen) => !!seen.made,
    run(c, _p, { made }) {
      const input = { config: c, made: { pathRules: made!.pathRules, workTool: made!.workTool, phone: made!.phone }, hooks: made!.hooks };
      const need = HOOKS_LAYER.requires(input);
      return { summary: `판정 ${need.length}개(훅 ${made!.hooks.filter((h) => h.judge).length}개)`, findings: HOOKS_LAYER.compare(need, HOOKS_LAYER.build(input), hookShapesOfAgents(c)) };
    },
  },
  {
    // 5층 하네스 어댑터: 어댑터가 못 하는 것을 분명히 알린다(지금은 허락 설치). 지시 글·훅이 다 실렸나는 3층·4층과 만든 파일 어긋남이 본다
    id: "harness",
    layer: "harness",
    enabled: (c, seen) => !!seen.made?.permissions,
    run(c) {
      const cannot = harnessGaps(c);
      return { summary: `하네스 ${harnessesOf(c).length}개`, findings: cannot.map((h) => ({ level: "warn" as const, say: `${h}는 원천의 허락 목록을 설치하지 못해요: 그 하네스에서는 허락한 명령도 물어요(규칙은 지시 글로 받아요)`, rule: "principle:code.ports-adapters", key: `harness:permissions:${h}` })) };
    },
  },
  {
    // 3층 맥락 조합: 세션마다 실리는 의도 수는 묶음에서(요구 상한), 묶음의 의도가 하네스마다 읽는 글에 다 있나(같나)는 층이 대조한다.
    // 글 크기·바이트·겹침은 하네스가 실제로 읽는 글(보기)에서만 잴 수 있어 여기서 함께 본다
    id: "context",
    layer: CONTEXT_LAYER.id,
    enabled: (c, seen) => !!seen.context,
    run(c, p, { context: bundle }) {
      const budget = c.context?.budget ?? DEFAULT_CONTEXT_BUDGET;
      const read = channelsOf(c, (path) => p.files.read(path), (dir) => p.files.list(dir));
      const each = read.map(({ agent, channels, maxBytes }) => ({ agent, ...contextFindings(agent, channels, budget, maxBytes) }));
      const maxListed = c.context?.maxListed ?? ALWAYS_RULES_MAX;
      const input = { bundle: bundle!, maxListed };
      const found = CONTEXT_LAYER.compare(CONTEXT_LAYER.requires(input), CONTEXT_LAYER.build(input), read.map(({ agent, channels }) => ({ agent, text: channels.map((ch) => ch.text).join("\n") })));
      return { summary: `지시 글 ${each.map((x) => `${x.agent} ${x.size}자`).join(", ")}(상한 ${budget}) · 세션마다 실리는 의도 ${listedIds(bundle!).length}개(상한 ${maxListed}: 늘 ${bundle!.always.length}·색인 ${bundle!.onCall.length}, 경로 규칙 ${bundle!.byPath.length})`, findings: [...each.flatMap((x) => x.findings), ...found] };
    },
  },
];

/**
 * 켠 검사를 모두 돌려 검사마다 지적을 낸다(층을 붙여). 막을지는 여기서 정하지 않는다: 검사 문(gate)이 기준선과 함께 한 번 정한다
 * @intent principle:code.one-implementation@1 rule:neuron.checks-guard@1
 */
export function runChecks(c: NeuronConfig, p: Ports, seen: CheckSeen): Report[] {
  return CHECKS.filter((x) => x.enabled(c, seen)).map((x) => {
    const r = x.run(c, p, seen);
    return { by: x.id, layer: x.layer, summary: r.summary, findings: r.findings.map((f) => ({ layer: x.layer, ...f })) };
  });
}
