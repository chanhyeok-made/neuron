import type { HookSuppliers } from "../../contracts/hook-suppliers";
/** plan·apply·check: 선언 검사 → 사실 모으기 → 합치기(순수) → 견주기(순수) → 쓰기(apply만, 포트로). 어느 모듈이 있는지 모른다 */
import type { ToolSpec } from "../../contracts/tool";
import { compose, instructionFilesFor, instructionFilesOf } from "../compose";
import type { Harness } from "../../contracts/harness";
import { gate } from "../domain/gate";
import { ORG } from "../../contracts/org";
import type { Finding } from "../../contracts/layer";
import { configProblems, type NeuronConfig } from "../domain/config";
import { type Change, type FileEdit, planEdits } from "../domain/edit";
import { loadedFrom } from "../domain/context";
import { outsidePlace } from "../domain/session-files";
import { manifestVersion } from "../domain/pin";
import { olderThan, stampedVersion } from "../domain/stamp";
import { type ExecutionBinding, type Facts, productSpaceOf, type ReadCause, unreadable } from "../domain/facts";
import { keyScopeSay } from "../domain/key-shape";
import { guideOf, type InstructionFile, instructionFile } from "../domain/origins";
import type { Section } from "../domain/setup";
import { type NeuronModule, type Need, needFindings } from "../domain/module";
import { MODULES, SESSION_MODULES } from "../modules";
import { workToolOf } from "../modules/worklog";
import type { Ports } from "../ports";
import { gatherFacts, warmFacts } from "./facts";
import { type GraphIntent, intentGraph, intentsIn } from "./intent";
import { nextRechecks, RECHECK_FILE, readRechecks, renderRechecks, type RecheckStep } from "../domain/recheck";
import type { ProjectParts } from "../domain/source-schema";
import { type CheckSeen, type Report, runChecks } from "./verify";
import { type ContextBundle, emptyBundle } from "../domain/context-bundle";
import { PLACE_DIR, PLACE_MARKER } from "../../contracts/place";

export type PlanResult = { problems: string[]; /** 원천을 읽지 못해 아무것도 하지 않았다(키 없음·막힘, unreadable): 문이 실패시킨다 */ unread?: string[]; changes: Change[]; needs: Need[]; /** CI가 읽는 저장소 비밀 이름(neuron secrets) */ secrets?: string[]; /** 커밋하지 않는 세션 자리(.gitignore에 둔 것): 예전에 커밋했으면 문이 git에서 뺀다 */ untrack?: string[] };

export function problemsOf(c: NeuronConfig, tools: readonly ToolSpec[], modules: readonly NeuronModule[] = MODULES): string[] {
  const base = configProblems(c, tools.map((t) => t.id));
  return base.length ? base : modules.filter((m) => m.enabled(c)).flatMap((m) => m.problems?.(c, tools) ?? []);
}

/**
 * 어느 때의 파일을 보나: all(apply: 커밋하는 파일과 세울 때 만드는 파일 모두), commit(check: 커밋하는 파일만),
 * session(prepare: 세울 때 만드는 파일만, 원천에서 지시 글을 세운다), package(copies: 꾸러미에 실어 내보내는 원천 사본만)
 */
export type EditScope = "all" | "commit" | "session" | "package";
const inScope = (scope: EditScope) => (e: FileEdit) => scope === "all" || (scope === "package" ? !!e.packaged : (scope === "session") === (e.at === "session"));
/** 돌고 있는 neuron 판(neuron 모듈이 꾸러미의 package.json을 받았을 때만): 만든 판 표시를 채우고 옛 판이 만든 파일을 가른다 */
const runningVersion = (f: Facts): string | null => manifestVersion(f.bundled?.["package.json"] ?? null);
const planOf = (c: NeuronConfig, p: Ports, f: Facts, scope: EditScope = "all", modules: readonly NeuronModule[] = MODULES) => { const { edits, needs, secrets, setup } = compose(c, f, modules); return { changes: planEdits(edits.filter(inScope(scope)), (path) => p.files.read(path), runningVersion(f)), untrack: [...new Set(edits.flatMap((e) => e.ignores ?? []))].sort(), needs, secrets, context: setup.context ?? emptyBundle(), made: { hooks: setup.hooks, pathRules: setup.pathRules.length, permissions: !!setup.permissions, workTool: !!workToolOf(c), phone: !!ORG.phone } }; };

/** 바뀔 파일을 얹어 본 파일 읽기(쓰지 않는다): check가 세울 때 만드는 지시 글까지 읽고 재게 */
export function overlaid(files: Ports["files"], changes: readonly Change[]): Ports["files"] {
  const by = new Map(changes.map((ch) => [ch.path, ch]));
  const under = (dir: string, path: string) => dir === "." || path.startsWith(`${dir.replace(/\/$/, "")}/`);
  return {
    ...files,
    read: (path) => { const ch = by.get(path); return ch ? (ch.kind === "delete" ? null : ch.text) : files.read(path); },
    list: (dir) => [...new Set([...files.list(dir).filter((x) => by.get(x)?.kind !== "delete"), ...changes.filter((ch) => ch.kind !== "delete" && under(dir, ch.path)).map((ch) => ch.path)])].sort(),
  };
}

/**
 * 쓰기를 붙잡는 파일(자리에 쓰지 않는다): 읽기는 붙잡은 글이 먼저, 없으면 밑 파일. neuron 자리가 제 코드로 돈 prepare가 지을 글을 자리 밖 미리 보기로만 내려고 쓴다
 * (소스로 지은 입구가 세션에서 돌면 commit unknown을 낸다, 2026-11-21 monitor deploy/dna-copies-stale 대화 954825ce2c0e625807ed)
 */
export function captured(files: Ports["files"]): { files: Ports["files"]; written: ReadonlyMap<string, string | null> } {
  const written = new Map<string, string | null>();
  const under = (dir: string, path: string) => dir === "." || path.startsWith(`${dir.replace(/\/$/, "")}/`);
  return {
    written,
    files: {
      read: (path) => (written.has(path) ? written.get(path)! : files.read(path)),
      write: (path, text) => void written.set(path, text),
      remove: (path) => void written.set(path, null),
      list: (dir) => [...new Set([...files.list(dir).filter((x) => written.get(x) !== null), ...[...written].filter(([x, t]) => t !== null && under(dir, x)).map(([x]) => x)])].sort(),
    },
  };
}

/** scope: 문이 정한다. neuron 자리가 제 코드로 돌면 commit(세울 때 만드는 파일은 받은 꾸러미로 짓는 prepare 몫, cli.ts) */
export async function planProject(c: NeuronConfig, p: Ports, tools: readonly ToolSpec[] = [], scope: EditScope = "all"): Promise<PlanResult & { facts?: Facts; context?: ContextBundle; made?: CheckSeen["made"] }> {
  const problems = problemsOf(c, tools);
  if (problems.length) return { problems, changes: [], needs: [] };
  const facts = await gatherFacts(c, p, MODULES, tools);
  const unread = unreadable(facts);
  if (unread.length) return { problems, unread, changes: [], needs: [] };
  return { problems, ...planOf(c, p, facts, scope), facts };
}

export async function applyProject(c: NeuronConfig, p: Ports, tools: readonly ToolSpec[] = [], today = new Date().toISOString().slice(0, 10), scope: EditScope = "all"): Promise<PlanResult & { rechecks?: Omit<RecheckStep, "next"> }> {
  const r = await planProject(c, p, tools, scope);
  if (r.problems.length || r.unread) return r;
  const before = intentsIn(c.intent, p.files);
  for (const ch of r.changes) if (ch.kind === "delete") p.files.remove(ch.path); else p.files.write(ch.path, ch.text, { executable: ch.executable });
  // 사본만 만들 때는 의도 사본이 그대로라 다시 볼 것도 건드리지 않는다
  const re = scope === "package" ? null : rechecksAfter(c, p, before, today);
  const changes = [...r.changes, ...(re ? [re.change] : [])];
  const { facts: _facts, context: _context, made: _made, ...out } = r;
  return { ...out, changes, ...(re ? { rechecks: { added: re.added, closed: re.closed } } : {}) };
}

/** apply 뒤 다시 볼 것 맞추기: 사본에서 판이 오른 의도를 가리키는 의도마다 하나씩 쌓고, 확인된 것은 닫는다(intent/recheck.ts) */
function rechecksAfter(c: NeuronConfig, p: Ports, before: ReturnType<typeof intentsIn>, today: string): (Omit<RecheckStep, "next"> & { change: Change }) | null {
  if (!c.intent) return null;
  const was = p.files.read(RECHECK_FILE);
  const step = nextRechecks(readRechecks(was), before, intentsIn(c.intent, p.files), today);
  const text = renderRechecks(step.next);
  if (was === null ? !Object.keys(step.next).length : was === text) return null;
  p.files.write(RECHECK_FILE, text);
  const what = [step.added.length ? `판이 바뀐 의도를 가리키는 ${step.added.length}곳을 다시 볼 것으로` : "", step.closed.length ? `확인된 ${step.closed.length}곳을 닫음` : ""].filter(Boolean);
  return { added: step.added, closed: step.closed, change: { path: RECHECK_FILE, by: ["intent"], what: what.length ? what : ["다시 볼 것을 맞춤"], kind: was === null ? "create" : "update", drift: "warn", executable: false, text } };
}

/** 검사 목록과 모듈 할 것을 한 모양(검사마다 지적)으로 */
const verify = (c: NeuronConfig, p: Ports, seen: CheckSeen, needs: readonly Need[]): Report[] => [...runChecks(c, p, seen), ...(needs.length ? [{ by: "needs", layer: "project", summary: `할 것 ${needs.length}개`, findings: needFindings(needs).map((f) => ({ layer: "project", ...f })) }] : [])];

/** 검사 하나가 검사 문을 지난 결과: 지적은 유예로 거른 것, ok는 그 가운데 오류가 없나 */
export type GatedReport = Report & { ok: boolean };
/** findings: 검사 문을 지난 지적 전부. 문(cli)·재기는 이것 하나만 본다 */
/** graph: 검사가 본 것(세울 글을 얹은 저장소)에서 지은 의도 그래프. 정적 0이라 사본은 세울 때만 있어, 디스크만 읽으면 CI에서 비어요(2026-11-09) */
export type CheckResult = PlanResult & { errors: Change[]; warnings: Change[]; reports: GatedReport[]; findings: Finding[]; ok: boolean; graph: GraphIntent[] };

/**
 * CI 검사: 저장소가 선언과 제가 받아 둔 원천 판에 맞는지 본다. 어긋난 파일(error)과 모듈 검사 오류가 있으면 실패.
 * 막는 할 일(blocks)도 실패다. 원천의 새 판(모듈 pin이 되돌린 것)과 바깥 새 판(warn)·나머지 할 일은 알리기만 한다: 원천을 고친 순간 모든 저장소의 PR이 막히지 않게,
 * 새 판은 새 판 받기 PR이 들여온다(2026-11-01 원칙 문서를 행으로 옮기자 이식한 저장소 PR이 모두 막힌 일)
 */
/** found: 프로젝트 DB에서 읽은 부분(문이 SourceStore.parts로 읽어 준다, 못 읽었으면 없다) */
export async function checkProject(c: NeuronConfig, p: Ports, tools: readonly ToolSpec[] = [], today = new Date().toISOString().slice(0, 10), found?: ProjectParts): Promise<CheckResult> {
  const problems = problemsOf(c, tools);
  if (problems.length) return { problems, changes: [], needs: [], errors: [], warnings: [], reports: [], findings: [], ok: false, graph: [] };
  const facts = await gatherFacts(c, p, MODULES, tools);
  const unread = unreadable(facts);
  if (unread.length) return { problems, unread, changes: [], needs: [], errors: [], warnings: [], reports: [], findings: [], ok: false, graph: [] };
  const { context: _context, made: _made, ...planned } = planOf(c, p, facts, "commit");
  const r = { problems, ...planned };
  const pinned = MODULES.filter((m) => m.enabled(c) && m.pin).reduce((f, m) => m.pin!(c, f), facts);
  const own = planOf(c, p, pinned, "commit").changes;
  // 옛 판이 만든 파일(만든 판 표시가 지금 판보다 낮다)이 다르면 새 판이 바꾼 것이라 막지 않는다(맞추기 PR이 고친다). 같은 판인데 다르면 손으로 고친 것.
  // 판 표시가 없는 파일(없는 파일·JSON 사본)은 저장소가 만든 판(자리 표시인 실행기의 판, 옛 자리 폴더의 것도)으로 가른다: 새 판이 처음 만드는 파일이
  // 아직 새 판을 받지 않은 저장소에 없다고 막으면, 늘 최신 판으로 도는 CI가 맞추기 PR이 오기 전까지 그 저장소의 모든 PR을 막는다(2026-11-22 0.436.0이 .neuron/을 더한 뒤 한 소비 저장소 main, 대화 8a0aa00b5255bb017a77)
  const now = runningVersion(facts);
  const repoVersion = stampedVersion(p.files.read(PLACE_MARKER));
  const byOlder = (ch: Change) => { const v = stampedVersion(p.files.read(ch.path)) ?? repoVersion; return !!now && !!v && olderThan(v, now); };
  const errors = own.filter((ch) => ch.drift === "error" && !byOlder(ch));
  const warnings = r.changes.filter((ch) => !errors.some((e) => e.path === ch.path));
  // 지시 글은 커밋하지 않고 세울 때 만든다: 재기는 받아 둔 원천 판으로 세울 글을 얹어 본다
  const session = planOf(c, p, pinned, "session");
  const seenFiles = overlaid(p.files, session.changes);
  const raw = verify(c, { ...p, files: seenFiles }, { today, facts, context: session.context, made: session.made, ...(found ? { found } : {}) }, r.needs);
  const g = gate(raw.flatMap((x) => x.findings), today);
  // 검사마다 결과는 문을 지난 지적을 같은 차례로 다시 나눈 것(문은 받은 차례를 지킨다)
  let at = 0;
  const reports: GatedReport[] = raw.map((x) => { const findings = g.findings.slice(at, (at += x.findings.length)); return { ...x, findings, ok: findings.every((l) => l.level !== "error") }; });
  return { ...r, errors, warnings, reports, findings: g.findings, ok: !errors.length && !g.blocks, graph: c.intent ? intentGraph(c.intent, seenFiles) : [] };
}

export type PrepareResult = {
  problems: string[];
  /** 같은 사실에서 직접 지은 실행 파일. worktree 사본에서 읽지 않는다. */
  executionFiles?: Change[];
  /** 세운(또는 걷은) 세션 파일 */
  changes: Change[];
  /** 이 자리가 세션 프로젝트가 아니어서 세우지 않았다(남은 맥락은 걷고 지킴 장치는 두었다) */
  skipped?: string;
  /** 원천을 읽지 못해 있는 파일은 두고 없는 파일만 세웠다 */
  partial?: string[];
  /** 시작 훅이 실을 지시 글: 세션 설정의 하네스가 읽는 지시 파일 가운데 하네스가 읽지 못한 것(이번에 처음 세운 것, 읽지 않은 세션이면 모두) */
  late?: { path: string; text: string }[];
  /** 원천을 못 읽었을 때 그 까닭(어댑터가 가른 것 가운데 첫째). 모르면 없다 */
  cause?: ReadCause;
  /** 세운 맥락(3층 묶음)과 세션 하네스가 읽는 지시 글의 글자 수 */
  context?: { bundle: ContextBundle; chars: number };
  /** 지시 파일마다의 출처 표(지금 파일이 만든 글과 같은 것만). 세우기의 결과를 바꾸지 않게 부를 때 낸다 */
  origins?: (sha256: (text: string) => string) => InstructionFile[];
  /** 봉인된 지시 글(sealedInstructions) 가운데 원천과 달라졌지만 세션 안이라 다시 쓰지 않은 것: 다음 준비가 세운다 */
  held?: string[];
  /** 선언 없는 자리(bare)가 세우는 파일의 자리: 커밋할 .gitignore가 없어 문이 git의 exclude에 적는다(use-cases/exclude) */
  exclude?: string[];
};

/**
 * 세우기(prepare): 세션 자리를 열 때 지시 글처럼 커밋하지 않는 파일을 원천에서 세운다(at: "session"인 고치기만).
 * 이 자리가 세션 프로젝트(세션 설정 project)가 아니면 세우지 않고, 전에 세운 맥락이 남았으면 걷는다(rule:neuron.session-project, 지킴 장치는 둔다):
 * 저장소 여럿이 붙은 세션에 두 저장소 지시 글이 모두 실리지 않게(2026-11-07).
 * 원천을 네트워크로 잠깐 못 읽으면 이미 세운 파일은 덜 된 글로 덮지 않고 그대로 두며, 없는 파일만 세운다(분명히 알린다).
 * 키·인증 실패나 모르는 까닭이면(지난 글도 없으면 네트워크도) 그 문서를 원한 모듈만 빼고 다시 세우고, 빠진 몫을 지시 글 맨 앞에 적고 실패한다
 * @intent rule:neuron.source-copy@1 rule:neuron.session-project@1 principle:data.fail-loudly@1 principle:code.contain-failure@1
 */
/**
 * 못 읽은 문서(ids)를 wants.docs로 원한 켠 모듈(순수, 설계 문서 a620e34a): prepare는 이 모듈만 빼고 세운다.
 * 판정은 문 한 곳이고 모듈은 이미 선언한 wants만 낸다(모듈마다 실패를 따로 다루지 않는다, 9c9ab32c)
 * @intent principle:code.contain-failure@1
 */
export function modulesWanting(c: NeuronConfig, ids: readonly string[], modules: readonly NeuronModule[] = MODULES): NeuronModule[] {
  const gone = new Set(ids);
  return modules.filter((m) => m.enabled(c) && (m.wants?.(c).docs ?? []).some((d) => d.ids.some((id) => gone.has(id) && !d.checkOnly?.includes(id))));
}
/** 빠진 몫을 알리는 지시 글 한 묶음(모듈이 아니라 문이 낸다): 맨 앞에 두어 세션이 규칙 일부가 없다는 것을 먼저 본다 */
const droppedSection = (dropped: readonly NeuronModule[], why: string): Section => ({ id: "neuron-dropped", title: "빠진 몫(원천을 못 읽음)", from: guideOf("dropped", "빠진 몫"), body: `${dropped.length ? `원천을 못 읽어 이 몫을 빼고 세웠어요: ${dropped.map((m) => m.id).join(", ")}.` : "원천을 못 읽었어요(빠진 몫은 없어요)."} ${why}` });
const noteModule = (section: Section): NeuronModule => ({ id: "neuron-dropped", enabled: () => true, contribute: () => ({ setup: { sections: [section] } }) });
/** above: 세션 폴더가 이 자리 위에 있으면 자리에서 세션 폴더까지의 상대 경로(세션 설정 6층이 준다, facts.above) */
/**
 * 세울 때 만드는 파일 하나의 지금 글(쓰지 않는다): prepare와 같은 사실·같은 조립에서. 그 파일을 세우지 않는 선언이면 null.
 * neuron install-hooks가 일터의 입구 파일을 실행하지 않고 같은 글을 일터 밖에서 돌리려고 쓴다
 */
export async function sessionFileTexts(c: NeuronConfig, p: Ports, paths: readonly string[], harness?: Harness, tools: readonly ToolSpec[] = [], hookSuppliers?: HookSuppliers): Promise<Record<string, string | null>> {
  const facts = { ...(await gatherFacts(c, p, SESSION_MODULES, tools, "session")), ...(harness ? { harness } : {}), hookSuppliers };
  const edits = compose(c, facts, SESSION_MODULES).edits;
  return Object.fromEntries(paths.map((path) => {
    const e = edits.find((x) => x.path === path && !x.remove);
    return [path, e ? e.next(p.files.read(path)) : null];
  }));
}

export async function sessionFileText(c: NeuronConfig, p: Ports, path: string, harness?: Harness, tools: readonly ToolSpec[] = [], hookSuppliers?: HookSuppliers): Promise<string | null> {
  return (await sessionFileTexts(c, p, [path], harness, tools, hookSuppliers))[path] ?? null;
}

/**
 * 지시 파일의 출처 표: 지금 파일을 다시 지어도 바뀔 것이 없을 때만 낸다(옛 글을 두었거나 손으로 고친 파일은 뺀다).
 * @intent principle:data.fail-loudly@1
 */
function originsOf(edits: readonly FileEdit[], files: Ports["files"], version: string | null, sha256: (text: string) => string): InstructionFile[] {
  return edits.flatMap((e) => {
    const text = e.parts && inScope("session")(e) ? files.read(e.path) : null;
    if (text === null || planEdits(edits.filter((x) => x.path === e.path), () => text, version).length) return [];
    return instructionFile(e.path, text, e.parts!, sha256) ?? [];
  });
}

/** 세우기 전에 원천 문서에 기대지 않는 바깥 받기를 미리 띄운다(prepare와 같은 모듈·같은 몫, facts warmFacts) */
export const warmPrepare = (c: NeuronConfig, p: Ports): void => warmFacts(c, p, SESSION_MODULES, "session");

/**
 * sealedInstructions: 세운 지시 글을 자리(가두기 밖의 준비)가 세우고 세션 안에서는 쓰기를 막는다(install-hooks --json의 sealed, 전화 대화 0c15825ed44c7c5593cc 차례 1).
 * 그러면 시작 훅은 지시 글을 쓰지도 걷지도 않는다: 없으면 지을 글을 시작 글(late)로만 싣고, 달라졌으면 held로 알린다(다음 준비가 받는다)
 * hide: 선언 없는 자리(bare)가 세우는 파일을 git에서 가리는 문의 일. 쓰기 전에 부른다: 쓰다 막혀도(가둔 세션의 EPERM) 먼저 쓴 파일이 추적 안 된 것으로 남아 커밋에 딸려 가지 않게
 * keepPlace: 지시 글만이 아니라 일터 아래의 모든 파일을 같은 법으로 둔다(판정은 그대로 하고 쓰기만 뺀다, 전화 대화 7005a23f83fbdd1f6637 차례 1)
 */
export async function prepareProject(c: NeuronConfig, p: Ports, session: { project?: string; bad?: string; harness?: Harness; unread?: boolean; above?: string; hookSuppliers?: HookSuppliers; hookExecution?: ExecutionBinding; contextOnly?: boolean; toolHookItems?: Facts["toolHookItems"]; sealedInstructions?: boolean; confined?: boolean; keepPlace?: boolean; hide?: (paths: readonly string[]) => Promise<void> }, tools: readonly ToolSpec[] = []): Promise<PrepareResult> {
  if (session.bad) return { problems: [session.bad], changes: [] };
  const problems = problemsOf(c, tools, SESSION_MODULES);
  if (problems.length) return { problems, changes: [] };
  // 세션이 고른 하네스의 자리만 세운다(하네스는 작업 환경이 고른다, 저장소·선언은 모른다)
  const facts = { ...(await gatherFacts(c, p, SESSION_MODULES, tools, "session")), ...(session.harness ? { harness: session.harness } : {}), ...(session.above ? { above: session.above } : {}), hookSuppliers: session.hookSuppliers, hookExecution: session.hookExecution, ...(session.toolHookItems ? { toolHookItems: session.toolHookItems } : {}) };
  if (session.project && session.project !== c.project.name) {
    // 맥락(지시 글·경로 규칙·의도 사본)만 걷는다. 지킴 장치(입구·훅)는 둔다: 이 자리 입구가 남의 세션의 고치기를 막는다(걷으면 자리가 지킴 없이 열린다, 2026-11-09 Mac Codex 시험)
    // 세션 폴더에 둔 칸(자리 밖)은 걷지 않는다: 세션 프로젝트의 자리도 같은 글이면 같은 파일을 부른다
    const sealed = new Set(session.sealedInstructions ? instructionFilesOf(c, undefined, facts.harness) : []);
    const paths = [...new Set(compose(c, facts, SESSION_MODULES).edits.filter((e) => e.at === "session" && e.serves === "context" && !outsidePlace(e.path) && !sealed.has(e.path)).map((e) => e.path))].filter((path) => p.files.read(path) !== null);
    // keepPlace: 걷지 않고 걷을 것을 held로만 알린다
    if (session.keepPlace) return { problems: [], changes: [], ...(paths.length ? { held: paths } : {}), skipped: `이 세션의 프로젝트는 ${session.project}예요(이 자리는 ${c.project.name})` };
    for (const path of paths) p.files.remove(path);
    return { problems: [], changes: paths.map((path) => ({ path, by: ["prepare"], what: ["세션 프로젝트가 아닌 자리의 맥락 걷기"], kind: "delete" as const, drift: "warn" as const, executable: false, text: "" })), skipped: `이 세션의 프로젝트는 ${session.project}예요(이 자리는 ${c.project.name})` };
  }
  const failed = Object.entries(facts.docErrors ?? {}).map(([id, e]) => `원천 ${id}: ${e}`);
  const unread = unreadable(facts);
  const cause = Object.values(facts.docCauses ?? {})[0];
  const causeOf = cause ? { cause } : {};
  // 원천을 못 읽을 때(설계 문서 9c9ab32c 결정, 넓이는 a620e34a): 키·인증 실패나 모르는 까닭이면 지난 글도 쓰지 않고 실패한다(rule:neuron.key-no-fallback).
  // 걷는 것은 그 문서를 원한 모듈의 몫뿐이다(principle:code.contain-failure): 허락 문서 하나가 404라고 규칙 전부가 꺼지지 않게.
  // 네트워크 실패만 지난번 세운 지시 글을 두고 그렇다고 알린다. 지난 글이 없으면 키 실패와 같다
  // 세울 때 만드는 지시 파일만(사람이 커밋한 CLAUDE.md·AGENTS.md는 건드리지 않는다)
  const sessionPaths = new Set(compose(c, facts, SESSION_MODULES).edits.filter(inScope("session")).map((e) => e.path));
  const instructions = instructionFilesOf(c, undefined, facts.harness).filter((path) => sessionPaths.has(path));
  const noOld = failed.length > 0 && instructions.some((path) => p.files.read(path) === null);
  // 다시 지을 때는 지난 글을 쓰지 않으니, 네트워크로 못 읽은 문서도 그 모듈째 뺀다(꾸러미 사본이 대신하는 spare는 빼지 않는다)
  const rebuild = unread.length > 0 || noOld;
  const dropped = rebuild ? modulesWanting(c, Object.keys(facts.docErrors ?? {}).filter((id) => !facts.spare?.includes(id)), SESSION_MODULES) : [];
  // 키 없이 도는 원천(keyEnv 없음)은 고칠 키가 없다: 원천 자리가 이 기기에서 읽히나를 본다
  const keyless = !!c.intent && !c.intent.source.keyEnv;
  const fix = unread.length ? (keyless ? `원천 자리(${c.intent!.source.origin})가 이 기기에 있고 읽히나 봐요(다른 권한으로 읽지 않아요).` : "원천 키를 고쳐요(다른 권한으로 읽지 않아요).") : "원천이 다시 닿으면 다시 세워요(지난번 세운 지시 글이 없어 지난 글로 견디지 못해요).";
  const lost = dropped.length ? `그 원천에 기댄 몫(${dropped.map((m) => m.id).join(", ")}) 없이 ` : "";
  // 키가 막았으면 그 키가 받은 것을 같이 싣는다: 키를 쥔 자리는 세션이 안 떠 자기 키를 읽을 길이 없다(domain keyScopeSay)
  const keyEnv = c.intent?.source.keyEnv;
  const scope = unread.length && keyEnv && facts.keyViews?.[keyEnv] ? keyScopeSay(keyEnv, facts.keyViews[keyEnv], productSpaceOf(c.intent, facts)) : undefined;
  const why = !rebuild ? "" : unread.length ? (keyless ? `원천 자리(${c.intent!.source.origin})를 읽지 못해 ${lost}열렸어요: ${fix} ${unread.join("; ")}` : `원천 키가 없거나 막혀 ${lost}열렸어요: ${scope ? `${scope.lead} ` : ""}${fix} ${unread.join("; ")}.${scope?.tail ? ` ${scope.tail}` : ""}`) : `원천을 못 읽었고 지난번 세운 지시 글도 없어 ${lost}열렸어요: ${failed.join("; ")}`;
  const modules = rebuild ? [noteModule(droppedSection(dropped, `${fix} ${(unread.length ? unread : failed).join("; ")}`)), ...SESSION_MODULES.filter((m) => !dropped.includes(m))] : SESSION_MODULES;
  const plan = planOf(c, p, facts, "session", modules);
  const edits = session.hookExecution || session.contextOnly ? compose(c, facts, modules).edits : [];
  const contexts = new Set(edits.filter((e) => e.at === "session" && e.serves === "context").map((e) => e.path));
  const planned = session.hookExecution || session.contextOnly ? plan.changes.filter((ch) => contexts.has(ch.path)) : plan.changes;
  const executionFiles = session.hookExecution && !session.contextOnly ? planEdits(edits.filter((e) => e.at === "session" && e.serves === "guard"), () => null, runningVersion(facts)) : undefined;
  if (executionFiles) {
    const paths = new Set(executionFiles.filter((f) => f.kind !== "delete").map((f) => f.path));
    const missing = plan.made.hooks.filter((h) => !paths.has(h.run.split(" ")[0]!));
    if (missing.length) return { problems: ["불변 묶음에 없는 훅 입구: " + missing.map((h) => h.run).join(", ")], changes: [] };
  }
  // 뺀 모듈이 전에 세운 세션 파일 가운데 모두로 지을 때만 나오는 것(꾸러미 사본으로 짓는 의도 사본·경로 규칙 등)도 지난 글로 두지 않고 걷는다.
  // 못 읽은 문서 자신의 사본은 모듈이 고치기를 내지 않아 여기서 보이지 않는다(전과 같이 남는다, 작업 문서 64f8ef4b 11-21). 세션 폴더에 둔 칸(자리 밖)은 남의 자리도 부르니 둔다
  const kept = rebuild ? new Set(compose(c, facts, modules).edits.filter(inScope("session")).map((e) => e.path)) : sessionPaths;
  const stale = [...sessionPaths].filter((path) => !kept.has(path) && !outsidePlace(path) && p.files.read(path) !== null).map((path) => ({ path, by: ["prepare"], what: ["원천을 못 읽어 뺀 몫의 지난 글 걷기"], kind: "delete" as const, drift: "warn" as const, executable: false, text: "" }));
  const all = (!rebuild && failed.length ? planned.filter((ch) => ch.kind === "create" && !instructions.includes(ch.path)) : [...planned, ...stale]).filter((ch) => !(session.hookExecution || session.contextOnly) || contexts.has(ch.path));
  // 봉인된 지시 글은 쓰지 않는다(쓰면 가두기가 EPERM으로 막는다). 처음 짓는 것은 시작 글로만 싣게 글을 쥐고, 고치거나 걷을 것은 held로 알린다
  // keepPlace면 일터 아래의 모든 바꿈을 같은 법으로 둔다(일터 밖, 세션 폴더의 칸은 쓴다)
  const sealedOut = session.keepPlace ? all.filter((ch) => !outsidePlace(ch.path)) : session.sealedInstructions ? all.filter((ch) => instructions.includes(ch.path)) : [];
  const changes = all.filter((ch) => !sealedOut.includes(ch));
  const unwritten = new Map(sealedOut.filter((ch) => ch.kind === "create").map((ch) => [ch.path, ch.text]));
  const held = sealedOut.filter((ch) => ch.kind !== "create").map((ch) => ch.path);
  const exclude = c.bare ? [...new Set([`${PLACE_DIR}/`, ...plan.untrack])] : undefined;
  if (exclude) await session.hide?.(exclude);
  // 가둔 세션 안에서 손으로 부른 준비는 훅이 아니라 봉인을 미리 모른다: 있는 지시 글의 쓰기를 가두기가 막으면(EPERM) 거기서 멈추지 않고 held로 알리고 나머지를 마저 쓴다.
  // 가둠을 말하지 않은 자리, 지시 글이 아닌 파일, 다른 까닭의 실패는 그대로 멈춘다(2026-12-27 대화 74130db9e12bca7221cd 차례 8)
  const written = changes.filter((ch) => {
    try {
      if (ch.kind === "delete") p.files.remove(ch.path); else p.files.write(ch.path, ch.text, { executable: ch.executable });
      return true;
    } catch (e) {
      if (!session.confined || ch.kind === "create" || !instructions.includes(ch.path) || (e as NodeJS.ErrnoException).code !== "EPERM") throw e;
      held.push(ch.path);
      return false;
    }
  });
  const reads = new Set(session.harness ? instructionFilesFor(c, session.harness) : []);
  // 하네스는 세션을 열 때 지시 파일을 읽는다: 이번에 처음 세운 것은 못 읽었다. 저장소 위에서 뜬 세션(unread, boot가 밝힌다)은 이 자리 지시 파일을 하나도 읽지 않았으니
  // 바뀌었든 아니든 지금 글을 모두 싣는다(Codex 클라우드는 캐시에 남은 옛 지시 파일을 두고 이 길로 지금 판을 받는다, 2026-11-08)
  const created = new Set([...written.filter((ch) => ch.kind === "create").map((ch) => ch.path), ...unwritten.keys()]);
  // 지시 파일이 부르는 파일(세션 폴더의 칸)까지 펼친다: 시작 글은 하네스가 @줄을 풀지 않고, 잰 크기도 실리는 글 전체다
  const readNow = (path: string) => unwritten.get(path) ?? p.files.read(path);
  const loaded = (path: string) => loadedFrom(path, readNow).map((x) => x.text).join("\n\n");
  const late = [...reads].filter((path) => session.unread || created.has(path)).flatMap((path) => (readNow(path) === null ? [] : [{ path, text: loaded(path) }]));
  const chars = [...(reads.size ? reads : instructions)].reduce((n, path) => n + (readNow(path) === null ? 0 : loaded(path).length), 0);
  return { problems: why ? [why] : [], changes: written, ...(held.length ? { held } : {}), ...(executionFiles ? { executionFiles } : {}), ...(rebuild ? causeOf : failed.length ? { partial: failed, ...causeOf } : {}), ...(late.length ? { late } : {}), ...(exclude ? { exclude } : {}), context: { bundle: plan.context, chars }, origins: (sha256) => originsOf(compose(c, facts, modules).edits, p.files, runningVersion(facts), sha256) };
}

/** 이 선언의 하네스가 읽는 지시 글 가운데 자리에 생긴 것(init 끝 말이 만들지 않은 파일을 읽으라 하지 않게) */
export const instructionFilesMade = (c: NeuronConfig, exists: (path: string) => boolean): string[] => instructionFilesOf(c).filter(exists);
