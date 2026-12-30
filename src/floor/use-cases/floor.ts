/**
 * 검사 바닥 한 문: 선언을 보고, 바뀐 경로로 검사를 고르고, 같은 입력으로 통과한 검사는 건너뛰고, 나머지를 돌려 막을지 정한다.
 * 통과 기록은 검사마다 끝나는 대로 적고(판이 끊겨도 끝난 검사는 남는다), 돌린 명령이 막힌 입력도 기억해 고침 없이 다시 부르면 지난 실패를 바로 보인다(again이면 다시 돈다, 대화 7f19288439d52b76b4f6 차례 1).
 * ci면 통과 기록을 읽지도 쓰지도 않고(CI에는 기록이 없고, 같은 문을 부른다) 모든 검사를 돌린다. ci에 changed를 함께 주면 바뀐 경로로 고른다:
 * 시험을 묶음으로 나눠 PR은 닿은 묶음만 돌리는 저장소가 시험까지 이 문 하나에 넣게(대화 31e27099cb0f41227508 차례 1). 고르는 법은 일터에서와 같다.
 * 다만 기준 판이 지금 커밋 자신이면 견줄 것이 없어 모두 고른다(조용히 초록이 되는 길을 막는다)
 * 판정은 floor/domain, 바깥(git·셸·기록)은 포트
 * @intent principle:meta.check-over-memory@2 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { type FloorCheck, type FloorDecl, type FloorPlan, type FloorReport, type FloorScope, FLOOR_UNSURE, floorPaths, floorProblems } from "../contract";
import { blocks, type CheckResult, type Hit, hitsIn, inputOf, judgeCount, judgeRun, matching, missingNeeds, narrowCommand, narrowInputOf, renderFloor, reportOf, runOrder, scopeOf, selectChecks, selectors } from "../domain/floor";
import type { FloorMemo, FloorPasses, FloorRepo, FloorRunner, FloorTree } from "../ports";

/** 일터의 파일이 아직 이 지문 그대로인가 */
const same = (was: ReadonlyMap<string, string>, work: FloorRepo["work"]): boolean => { const now = work.digest([...was.keys()]); return [...was].every(([p, d]) => now.get(p) === d); };

/** report는 선언이 틀려 돌지 않았으면 없다(검사별 결과가 없다) */
export type FloorRun = { ok: boolean; text: string; results: readonly CheckResult[]; report?: FloorReport };

/** 세는 검사의 수를 한 판에서 센다 */
function countIn(tree: FloorTree, c: NonNullable<FloorCheck["count"]>): Hit[] {
  const files = matching(c.files, tree.files());
  const texts = tree.read(files);
  return files.flatMap((f) => { const t = texts.get(f); return t === undefined ? [] : hitsIn(f, t, c); });
}

/** 고르기의 판정: 무엇을 견줘(기준 판) 무엇을 골랐나(chosen)와 이 판이 맡은 검사(held, 나누지 않았으면 null). 돌리기 전에 정해지고, 돌리기·미리 보기(planFloor)가 같은 것을 쓴다 */
type Selection = { base: ReturnType<FloorRepo["base"]>; baseSha: string | null; selfBase: boolean; changed: readonly string[] | null; chosen: ReadonlySet<string>; held: ReadonlySet<string> | null; scope: readonly string[] | null };

/** 선언을 보고 고른다(돌리지 않는다): 선언이 틀렸거나 맡을 검사를 못 고르면 까닭 글 */
function select(decl: FloorDecl | undefined, repo: FloorRepo, o: { ci?: boolean; all?: boolean; changed?: boolean; scope?: FloorScope; always?: readonly string[] }): Selection | { error: string } {
  const bad = decl === undefined ? [`선언에 floor 칸이 없어요: floor.checks에 검사를 적어요(들이는 법은 neuron 꾸러미의 docs/floor.md)`] : floorProblems(decl);
  if (bad.length) return { error: ["검사 바닥 선언이 틀려 돌지 않았어요:", ...bad.map((b) => `- ${b}`)].join("\n") };
  const checks = decl!.checks;
  // 나눈 일(--only·--except): 고르기(바뀐 경로·with)는 모든 검사로 한 뒤 맡은 검사만 남긴다. 다른 판의 검사가 끄는 검사도 같은 답이 나오게
  const scoped = o.scope ? scopeOf(checks, o.scope) : null;
  if (scoped && "error" in scoped) return { error: `맡을 검사를 고르지 못해 돌지 않았어요: ${scoped.error}` };
  const base = repo.base();
  const baseSha = "sha" in base ? base.sha : null;
  // CI에서 바뀐 경로로 고르는데 기준 판이 지금 커밋 자신이면(main에 민 커밋, 원격 가지가 없음) 견줄 것이 없다:
  // 바뀐 경로 0개로 아무것도 돌지 않고 초록이 되지 않게, 모르면 모두 고르고 그렇다고 적는다(대화 56b67d4025c5ced44396 차례 2)
  const selfBase = !!o.ci && !!o.changed && baseSha !== null && baseSha === repo.head();
  const all = !!o.all || (!!o.ci && !o.changed) || selfBase;
  const changed = all ? null : repo.changed(baseSha);
  const chosen = new Set(changed === null ? Object.keys(checks) : selectChecks(checks, changed, { always: o.always, declared: decl!.always, unclaimed: decl!.unclaimed }));
  return { base, baseSha, selfBase, changed, chosen, held: scoped ? new Set(scoped.ids) : null, scope: scoped ? scoped.ids : null };
}

/**
 * 돌리지 않고 고를 검사만 본다(--plan): 같은 인자로 runFloor가 돌릴 검사(맡은 것 가운데 고른 것, 도는 차례). 통과 기록·needs는 보지 않는다(준비 없이 묻게).
 * 나눈 일을 준비 앞에서 끝낼지 정하는 데 쓴다(대화 a07fbe2ba4fc5cc19175 차례 1): 판정은 runFloor와 같은 select 하나라 두 답이 어긋나지 않는다
 */
export function planFloor(decl: FloorDecl | undefined, repo: FloorRepo, o: { ci?: boolean; all?: boolean; changed?: boolean; scope?: FloorScope; always?: readonly string[] } = {}): { ok: true; plan: FloorPlan } | { ok: false; text: string } {
  const s = select(decl, repo, o);
  if ("error" in s) return { ok: false, text: s.error };
  const run = runOrder(decl!.checks).filter((id) => s.chosen.has(id) && (!s.held || s.held.has(id)));
  return { ok: true, plan: { v: 1, base: s.baseSha, select: s.changed === null ? "all" : "changed", why: s.selfBase ? "self-base" : null, changed: s.changed === null ? null : s.changed.length, scope: s.scope, run } };
}

export async function runFloor(decl: FloorDecl | undefined, ports: { repo: FloorRepo; runner: FloorRunner; passes: FloorPasses }, o: { ci?: boolean; all?: boolean; changed?: boolean; again?: boolean; scope?: FloorScope; always?: readonly string[]; say?: (line: string) => void } = {}): Promise<FloorRun> {
  const s = select(decl, ports.repo, o);
  if ("error" in s) return { ok: false, text: s.error, results: [] };
  const checks = decl!.checks;
  const { base, baseSha, selfBase, changed, chosen, held } = s;
  const passes = o.ci ? {} : ports.passes.read();
  // 통과 기록은 버려도 되는 캐시라 못 적어도 막지 않는다. 다만 조용히 넘기지 않고 다음에 다시 돈다고 적는다(처음 까닭 하나만)
  let unsaved: string | null = null;
  const put = (id: string, memo: FloorMemo | null) => {
    if (o.ci || (memo === null && passes[id] === undefined)) return;
    try { ports.passes.put(id, memo); } catch (e) { unsaved ??= e instanceof Error ? e.message : String(e); }
  };
  // 통과를 일터끼리 나누지 못해도 막지 않는다(그 일터의 기록은 put이 따로 적는다)
  const pass = (id: string, key: string) => { put(id, { key }); if (!o.ci) try { ports.passes.share(key); } catch (e) { unsaved ??= e instanceof Error ? e.message : String(e); } };
  const known = (id: string, key: string) => !o.ci && ((passes[id]?.key === key && !passes[id]!.fail) || ports.passes.shared(key));
  // 선언 파일이 바뀌었으면 무엇이 달라졌는지 몰라 좁히지 않는다
  const declChanged = changed !== null && matching(o.always ?? [], changed).length > 0;
  const workFiles = ports.repo.work.files();
  let whole: ReadonlyMap<string, string> | undefined;
  const tree = () => (whole ??= ports.repo.work.digest(workFiles));
  const picks = selectors(checks, { declared: decl!.always, unclaimed: decl!.unclaimed });
  const results: CheckResult[] = [];
  // 막혔거나 앞 검사 때문에 돌지 않은 검사: 그 뒤(after)에 도는 검사는 돌지 않는다
  const stopped = new Set<string>();
  for (const id of runOrder(checks)) {
    const c = checks[id]!;
    if (held && !held.has(id)) { results.push({ id, kind: "elsewhere" }); continue; }
    if (!chosen.has(id)) { results.push({ id, kind: "untouched" }); continue; }
    const before = (c.after ?? []).filter((a) => stopped.has(a));
    if (before.length) { results.push({ id, kind: "skipped", after: before }); stopped.add(id); put(id, null); continue; }
    // 입력은 이 검사를 고르게 하는 파일 모두(공용·끄는 검사·모르는 경로까지). 선언 파일은 넣지 않는다: 이 검사의 선언이 이미 입력에 있다.
    // 고르는 경로와 세는 파일은 따로 판정한다(한쪽의 빼기가 다른 쪽을 빼지 않게)
    const touched = [...new Set([...workFiles.filter(picks.get(id)!), ...(c.count ? matching(c.count.files, workFiles) : [])])];
    const digests = ports.repo.work.digest(touched);
    const input = inputOf(id, c, touched.map((p) => [p, digests.get(p) ?? ""] as const), baseSha, ports.runner.env);
    const full = ports.passes.hash(input);
    if (known(id, full)) { results.push({ id, kind: "cached" }); continue; }
    // 좁게 돌기: 일터에서 바뀐 경로로 골랐을 때만(--ci·--all은 전체). 좁은 통과의 지문은 전체 통과와 다르다
    const narrow = c.run === undefined || !c.narrow || o.ci || changed === null ? null : c.narrow;
    let wide = !narrow ? undefined : declChanged ? "선언 파일이 바뀌었어요" : baseSha === null ? "견줄 기준 판이 없어요" : undefined;
    const from = narrow && !wide ? baseSha : null;
    const key = from === null ? full : ports.passes.hash(narrowInputOf(input, from, tree()));
    if (from !== null && known(id, key)) { results.push({ id, kind: "cached", narrow: true }); continue; }
    const memo = passes[id];
    // 좁은 명령이 못 정해 전체를 돌다 막힌 것은 전체 지문으로 남는다: 두 지문을 모두 본다
    if (!o.ci && !o.again && memo?.fail && (memo.key === key || memo.key === full)) { results.push({ id, kind: "run", ok: false, ...memo.fail, remembered: true }); stopped.add(id); continue; }
    o.say?.(`${id} 도는 중`);
    let r: CheckResult, ranKey = key;
    if (c.count) {
      const hits = countIn(ports.repo.work, c.count);
      const was = "tree" in base ? countIn(base.tree, c.count).length : null;
      r = { id, kind: "count", verdict: judgeCount(hits.length, was), hits };
    } else {
      const missing = missingNeeds(c, ports.repo.work.present);
      if (missing.length) r = { id, kind: "unready", missing };
      else {
        const got = from === null ? null : judgeRun(id, await ports.runner.run(narrowCommand(narrow!, from)));
        if (got?.kind === "run" && got.code === FLOOR_UNSURE) { wide = "좁은 명령이 닿는 시험을 정하지 못했어요"; ranKey = full; }
        if (got && !wide) r = got.kind === "run" ? { ...got, narrow: true } : got;
        else { const all = judgeRun(id, await ports.runner.run(c.run)); r = all.kind === "run" && wide ? { ...all, wide } : all; }
      }
    }
    results.push(r);
    // 돌린 명령이 막힌 것만 실패로 기억한다: 준비 안 됨은 깔면 풀리고 세기는 싸서 늘 다시 본다
    if (blocks(r)) { stopped.add(id); put(id, r.kind === "run" ? { key: ranKey, fail: { code: r.code, tail: r.tail, ms: r.ms } } : null); }
    // 도는 동안 파일이 바뀌었으면 무엇을 보고 통과했는지 모른다: 옛 내용의 통과로 적어 다른 일터까지 이어받게 하지 않는다
    else if (!o.ci && c.run !== undefined && !same(ranKey === full ? digests : tree(), ports.repo.work)) { unsaved ??= `${id}가 도는 동안 파일이 바뀌었어요`; put(id, null); }
    else pass(id, ranKey);
  }
  // 글과 결과는 선언 차례로(도는 차례는 after가 정한다)
  const at = new Map(Object.keys(checks).map((id, i) => [id, i] as const));
  results.sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  const note = unsaved === null ? "" : `\n통과 기록을 적지 못했어요(다음에 같은 입력도 다시 돌아요): ${unsaved}`;
  const where = "sha" in base ? `${base.sha.slice(0, 12)}(${base.how})` : `없음(${base.none})`;
  const ok = !results.some(blocks);
  const n = changed === null ? null : changed.length;
  const self = selfBase ? "\n기준 판이 지금 커밋 자신이라 견줄 바뀐 경로가 없어 모든 검사를 골랐어요(민 커밋만 보려면 NEURON_FLOOR_BASE에 앞 커밋을 줘요)" : "";
  const scope = s.scope;
  return { ok, text: `${renderFloor(checks, results, { base: where, changed: n, scope })}${self}${note}`, results, report: reportOf(checks, results, { base: baseSha, changed: n, scope }) };
}
