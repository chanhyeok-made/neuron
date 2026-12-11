/**
 * 검사 바닥 한 문: 선언을 보고, 바뀐 경로로 검사를 고르고, 같은 입력으로 통과한 검사는 건너뛰고, 나머지를 돌려 막을지 정한다.
 * ci면 통과 기록을 읽지도 쓰지도 않고(CI에는 기록이 없고, 같은 문을 부른다) 모든 검사를 돌린다. ci에 changed를 함께 주면 바뀐 경로로 고른다:
 * 시험을 묶음으로 나눠 PR은 닿은 묶음만 돌리는 저장소가 시험까지 이 문 하나에 넣게(대화 31e27099cb0f41227508 차례 1). 고르는 법은 일터에서와 같다.
 * 다만 기준 판이 지금 커밋 자신이면 견줄 것이 없어 모두 고른다(조용히 초록이 되는 길을 막는다)
 * 판정은 floor/domain, 바깥(git·셸·기록)은 포트
 * @intent principle:meta.check-over-memory@2 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { type FloorCheck, type FloorDecl, type FloorReport, type FloorScope, floorPaths, floorProblems } from "../contract";
import { blocks, type CheckResult, type Hit, hitsIn, inputOf, judgeCount, judgeRun, matching, missingNeeds, renderFloor, reportOf, runOrder, scopeOf, selectChecks } from "../domain/floor";
import type { FloorPasses, FloorRepo, FloorRunner, FloorTree } from "../ports";

/** report는 선언이 틀려 돌지 않았으면 없다(검사별 결과가 없다) */
export type FloorRun = { ok: boolean; text: string; results: readonly CheckResult[]; report?: FloorReport };

/** 세는 검사의 수를 한 판에서 센다 */
function countIn(tree: FloorTree, c: NonNullable<FloorCheck["count"]>): Hit[] {
  const files = matching(c.files, tree.files());
  const texts = tree.read(files);
  return files.flatMap((f) => { const t = texts.get(f); return t === undefined ? [] : hitsIn(f, t, c); });
}

export async function runFloor(decl: FloorDecl | undefined, ports: { repo: FloorRepo; runner: FloorRunner; passes: FloorPasses }, o: { ci?: boolean; all?: boolean; changed?: boolean; scope?: FloorScope; always?: readonly string[]; say?: (line: string) => void } = {}): Promise<FloorRun> {
  const bad = decl === undefined ? ["선언에 floor 칸이 없어요: floor.checks에 검사를 적어요(들이는 법은 dna 꾸러미의 docs/floor.md)"] : floorProblems(decl);
  if (bad.length) return { ok: false, text: ["검사 바닥 선언이 틀려 돌지 않았어요:", ...bad.map((b) => `- ${b}`)].join("\n"), results: [] };
  const checks = decl!.checks;
  // 나눈 일(--only·--except): 고르기(바뀐 경로·with)는 모든 검사로 한 뒤 맡은 검사만 남긴다. 다른 판의 검사가 끄는 검사도 같은 답이 나오게
  const scoped = o.scope ? scopeOf(checks, o.scope) : null;
  if (scoped && "error" in scoped) return { ok: false, text: `맡을 검사를 고르지 못해 돌지 않았어요: ${scoped.error}`, results: [] };
  const held = scoped ? new Set(scoped.ids) : null;
  const base = ports.repo.base();
  const baseSha = "sha" in base ? base.sha : null;
  // CI에서 바뀐 경로로 고르는데 기준 판이 지금 커밋 자신이면(main에 민 커밋, 원격 가지가 없음) 견줄 것이 없다:
  // 바뀐 경로 0개로 아무것도 돌지 않고 초록이 되지 않게, 모르면 모두 고르고 그렇다고 적는다(대화 56b67d4025c5ced44396 차례 2)
  const selfBase = !!o.ci && !!o.changed && baseSha !== null && baseSha === ports.repo.head();
  const all = !!o.all || (!!o.ci && !o.changed) || selfBase;
  const changed = all ? null : ports.repo.changed(baseSha);
  const chosen = new Set(changed === null ? Object.keys(checks) : selectChecks(checks, changed, { always: o.always, declared: decl!.always, unclaimed: decl!.unclaimed }));
  const passes = o.ci ? {} : ports.passes.read();
  const next: Record<string, string> = { ...passes };
  const workFiles = ports.repo.work.files();
  const results: CheckResult[] = [];
  // 막혔거나 앞 검사 때문에 돌지 않은 검사: 그 뒤(after)에 도는 검사는 돌지 않는다
  const stopped = new Set<string>();
  for (const id of runOrder(checks)) {
    const c = checks[id]!;
    if (held && !held.has(id)) { results.push({ id, kind: "elsewhere" }); continue; }
    if (!chosen.has(id)) { results.push({ id, kind: "untouched" }); continue; }
    const before = (c.after ?? []).filter((a) => stopped.has(a));
    if (before.length) { results.push({ id, kind: "skipped", after: before }); stopped.add(id); delete next[id]; continue; }
    // 닿는 경로와 세는 파일은 따로 판정한다(한쪽의 빼기가 다른 쪽을 빼지 않게)
    const touched = [...new Set([...matching(floorPaths(c), workFiles), ...(c.count ? matching(c.count.files, workFiles) : [])])];
    const digests = ports.repo.work.digest(touched);
    const key = ports.passes.hash(inputOf(id, c, touched.map((p) => [p, digests.get(p) ?? ""] as const), baseSha));
    if (!o.ci && passes[id] === key) { results.push({ id, kind: "cached" }); continue; }
    o.say?.(`${id} 도는 중`);
    let r: CheckResult;
    if (c.count) {
      const hits = countIn(ports.repo.work, c.count);
      const was = "tree" in base ? countIn(base.tree, c.count).length : null;
      r = { id, kind: "count", verdict: judgeCount(hits.length, was), hits };
    } else {
      const missing = missingNeeds(c, ports.repo.work.present);
      r = missing.length ? { id, kind: "unready", missing } : judgeRun(id, await ports.runner.run(c.run));
    }
    results.push(r);
    if (blocks(r)) { delete next[id]; stopped.add(id); } else next[id] = key;
  }
  // 글과 결과는 선언 차례로(도는 차례는 after가 정한다)
  const at = new Map(Object.keys(checks).map((id, i) => [id, i] as const));
  results.sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  // 통과 기록은 버려도 되는 캐시라 못 적어도 막지 않는다. 다만 조용히 넘기지 않고 다음에 다시 돈다고 적는다
  let note = "";
  if (!o.ci) try { ports.passes.write(next); } catch (e) { note = `\n통과 기록을 적지 못했어요(다음에 같은 입력도 다시 돌아요): ${e instanceof Error ? e.message : String(e)}`; }
  const where = "sha" in base ? `${base.sha.slice(0, 12)}(${base.how})` : `없음(${base.none})`;
  const ok = !results.some(blocks);
  const n = changed === null ? null : changed.length;
  const self = selfBase ? "\n기준 판이 지금 커밋 자신이라 견줄 바뀐 경로가 없어 모든 검사를 골랐어요(민 커밋만 보려면 DNA_FLOOR_BASE에 앞 커밋을 줘요)" : "";
  const scope = scoped ? scoped.ids : null;
  return { ok, text: `${renderFloor(checks, results, { base: where, changed: n, scope })}${self}${note}`, results, report: reportOf(checks, results, { base: baseSha, changed: n, scope }) };
}
