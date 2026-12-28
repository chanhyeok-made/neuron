/**
 * 의도와 구현 표시로 하는 계산(입력 → 출력, 파일·네트워크 없음): 영향 범위와 검사.
 * 한 프로젝트의 코드 그래프(온톨로지)도, 그래프 없는 프로젝트(scan.ts가 파일에서 읽은 표시)도 같은 함수를 부른다
 */
import type { Intent } from "./format";
import { ID_PREFIX, INTENT_KINDS } from "./vocabulary";

/** 코드 한 곳이 의도 하나를 구현·시험한다고 적은 것. owner는 그 코드의 이름(함수·파일·시험) */
export type Mark = { intent: string; rev: number | null; owner: string; file: string; line: number; test: boolean };
export type Finding = { level: "error" | "warn"; intent: string; code: "no-rev" | "unknown" | "ahead" | "cycle" | "stale" | "stale-link" | "dangling" | "retired" | "no-impl" | "no-test" | "layer-down" | "moved-mention" | "dangling-mention" | "retired-mention" | "layer-down-mention"; message: string };
export type Impact = {
  /** 바뀌는 것과 그것에 기대는 의도(가까운 순) */
  intents: { id: string; title: string; kind: string; distance: number }[];
  /** 그 의도들을 바로 구현·시험한 곳. stale은 표시한 판이 지금 판과 다른 것 */
  code: (Mark & { stale: boolean })[];
};

const RETIRED = "안 씀";
const retired = (x: Intent) => x.attrs?.["상태"] === RETIRED;
const KIND_PREFIX = new RegExp(`^(?:${ID_PREFIX}):`);

/**
 * 안 쓰게 된 의도 → 이은 의도(속성 "옮긴 곳", 사슬은 끝까지 따라간다). 원천에서 행을 합치거나 다른 층으로 옮기면
 * 옛 id를 가리킨 관계·코드 표시는 이 의도를 가리킨 것으로 읽는다: 가리키는 쪽(이식한 저장소의 원천·코드)을 손으로 고치지 않게
 * @intent rule:neuron.versions@1 rule:neuron.fix-generator@1
 */
export function movedMap(intents: readonly Intent[]): Map<string, string> {
  const next = new Map<string, string>();
  for (const x of intents) {
    const to = x.attrs?.["옮긴 곳"] && /`?([a-z]+:[A-Za-z0-9._-]+)`?/.exec(x.attrs["옮긴 곳"])?.[1];
    if (to && to !== x.id) next.set(x.id, to);
  }
  const out = new Map<string, string>();
  for (const from of next.keys()) {
    let to = next.get(from)!;
    const seen = new Set([from]);
    while (next.has(to) && !seen.has(to)) { seen.add(to); to = next.get(to)!; }
    out.set(from, to);
  }
  return out;
}

/** start(의도 id나 의도가 가리키는 다른 원천, 예: field:recurrence)가 바뀌면 영향을 받는 의도: 관계를 거꾸로 따라간다. 옮긴 의도는 이은 의도에 기댄 것으로 본다 */
export function affected(intents: readonly Intent[], start: string): Map<string, number> {
  const back = new Map<string, string[]>();
  for (const x of intents) for (const l of x.links) (back.get(l.to) ?? back.set(l.to, []).get(l.to)!).push(x.id);
  for (const [from, to] of movedMap(intents)) (back.get(to) ?? back.set(to, []).get(to)!).push(from);
  const dist = new Map([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const from of back.get(cur) ?? []) if (!dist.has(from)) { dist.set(from, dist.get(cur)! + 1); queue.push(from); }
  }
  return dist;
}

export function impact(intents: readonly Intent[], marks: readonly Mark[], start: string): Impact {
  const byId = new Map(intents.map((x) => [x.id, x]));
  const hit = [...affected(intents, start)].filter(([id]) => byId.has(id)).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const set = new Set(hit.map(([id]) => id));
  return {
    intents: hit.map(([id, distance]) => ({ id, title: byId.get(id)!.title, kind: INTENT_KINDS[byId.get(id)!.kind], distance })),
    code: marks.filter((m) => set.has(m.intent)).map((m) => ({ ...m, stale: m.rev !== byId.get(m.intent)!.rev })),
  };
}

/**
 * 검사: 판 없는 표시·없는 의도(오류), 판이 어긋난 표시·관계(다시 볼 것), 구현이나 시험이 없는 명령·규칙(byAgents: 에이전트가 지키는 의도 id는 뺀다).
 * complete가 거짓이면(원천 문서 일부를 읽지 못함) 의도 목록이 다 있지 않아 "없는 의도"를 가를 수 없다: 그 둘(표시·관계)은 판정하지 않는다(읽기 실패는 읽은 쪽이 알린다)
 */
export function findings(intents: readonly Intent[], marks: readonly Mark[], byAgents: ReadonlySet<string> = new Set(), complete = true): Finding[] {
  const byId = new Map(intents.map((x) => [x.id, x]));
  const moved = movedMap(intents);
  const out: Finding[] = [];
  for (const m of marks) {
    const x = byId.get(m.intent);
    const where = `${m.file}:${m.line}`;
    if (!x) { if (complete) out.push({ level: "error", intent: m.intent, code: "unknown", message: `없는 의도를 가리켜요: ${where}` }); }
    else if (m.rev === null) out.push({ level: "error", intent: m.intent, code: "no-rev", message: `표시에 판이 없어요: ${where} (@intent ${m.intent}@${x.rev})` });
    // 옮긴 의도의 표시는 이은 의도의 구현으로 센다(아래 no-impl). 판은 옛 의도의 것이라 견주지 않는다
    // 앞섬: 코드가 원천에 아직 없는 판을 구현했다고 적었다(원천 판을 올리지 않았거나 표시를 잘못 적었다)
    else if (!moved.has(m.intent) && m.rev > x.rev) out.push({ level: "error", intent: m.intent, code: "ahead", message: `표시가 원천보다 앞서요: ${where}는 판 ${m.rev}인데 원천은 판 ${x.rev}예요. 원천에서 판을 올렸는지 보고, 아니면 표시를 @${x.rev}로 고쳐요` });
    else if (!moved.has(m.intent) && m.rev !== x.rev) out.push({ level: "warn", intent: m.intent, code: "stale", message: `다시 볼 것: 의도가 판 ${x.rev}인데 ${where}는 판 ${m.rev}을 구현했어요. 코드를 맞추고 표시의 판을 올려요` });
  }
  for (const x of intents) {
    for (const l of x.links) {
      if (moved.has(l.to)) continue;
      const to = byId.get(l.to);
      if (!to && KIND_PREFIX.test(l.to)) { if (complete) out.push({ level: "warn", intent: x.id, code: "dangling", message: `다시 볼 것: 없는 의도 ${l.to}를 가리켜요. 원천에서 관계를 고치거나, 그 의도를 옮겼으면 옛 행에 "옮긴 곳"을 적어요` }); }
      else if (to && retired(to)) out.push({ level: "warn", intent: x.id, code: "retired", message: `다시 볼 것: 안 쓰는 의도 ${l.to}를 가리켜요. 그 행에 "옮긴 곳"을 적거나 관계를 고쳐요` });
      else if (to && l.rev !== null && l.rev !== to.rev) out.push({ level: "warn", intent: x.id, code: "stale-link", message: `다시 볼 것: ${l.to}가 판 ${to.rev}로 바뀌었는데 이 의도는 판 ${l.rev}에 기대요. 맞추고 ${l.to}@${to.rev}로 올려요` });
    }
    // 에이전트가 지키는 규칙(agentRules 문서)은 지시 글이 구현이라 코드 표시를 요구하지 않는다. 안 쓰는 의도도 요구하지 않는다
    if ((x.kind !== "command" && x.kind !== "rule") || byAgents.has(x.id) || retired(x)) continue;
    const mine = marks.filter((m) => m.intent === x.id || moved.get(m.intent) === x.id);
    if (!mine.some((m) => !m.test)) out.push({ level: "warn", intent: x.id, code: "no-impl", message: "구현한 코드가 없어요(구현하는 곳 주석에 @intent를 적어요)" });
    if (!mine.some((m) => m.test)) out.push({ level: "warn", intent: x.id, code: "no-test", message: "시험이 없어요(시험 파일 주석에 @intent를 적어요)" });
  }
  return out;
}

/**
 * 관계 순환: 의도들이 서로를 따라 제자리로 돌아온다(기대는 쪽이 어느 쪽인지 없어지고 영향 범위가 끝나지 않는다). 순환 하나에 한 줄
 * @intent rule:neuron.seven-layers@1
 */
export function cycleFindings(intents: readonly Intent[]): Finding[] {
  // 함께 보는 맥락은 서로 가리키는 게 뜻이라(방향 없음) 빼고 본다
  const next = new Map(intents.map((x) => [x.id, [...new Set(x.links.filter((l) => l.relation !== "함께 보는 맥락").map((l) => l.to))].filter((to) => to !== x.id)]));
  const state = new Map<string, 1 | 2>();
  const seen = new Set<string>();
  const out: Finding[] = [];
  const walk = (id: string, path: string[]) => {
    state.set(id, 1);
    for (const to of next.get(id) ?? []) {
      if (state.get(to) === 1) {
        const loop = path.slice(path.indexOf(to));
        const key = [...loop].sort().join(" ");
        if (!seen.has(key)) { seen.add(key); out.push({ level: "warn", intent: to, code: "cycle", message: `다시 볼 것: 관계가 돌아요(${[...loop, to].join(" → ")}). 관계는 아래에서 위로 한쪽으로만 둬요` }); }
      } else if (!state.has(to) && next.has(to)) walk(to, [...path, to]);
    }
    state.set(id, 2);
  };
  for (const x of intents) if (!state.has(x.id)) walk(x.id, [x.id]);
  return out;
}

/** 글 안의 의도 이름(백틱 안의 종류:이름, 판이 붙어도 된다) */
export const mentionsIn = (text: string): string[] => [...new Set([...text.matchAll(/`([a-z]+:[a-z0-9.-]+?)(?:@\d+)?`/g)].map((m) => m[1]!).filter((id) => KIND_PREFIX.test(id)))];
const spaceOf = (id: string) => id.slice(0, id.indexOf(".") + 1 || undefined);

/**
 * 글이 이름으로 가리키는 의도(관계 칸 말고 본문 속 백틱 id)가 없거나 안 쓰는 것이면 다시 볼 것으로 알린다.
 * 확실한 것만: 이름 묶음(종류:묶음.)을 아는 의도만 본다. 다른 저장소의 의도는 그 묶음을 모르니 보지 않는다.
 * 2026-11-04 아래 층 글이 옮겨진 위 층 의도를 이름으로 가리킨 채 남아도 아무 검사도 몰랐다(제보 9b4c4e37)
 * @intent rule:neuron.checks-guard@1
 */
export function mentionFindings(intents: readonly Intent[]): Finding[] {
  const byId = new Map(intents.map((x) => [x.id, x]));
  const moved = movedMap(intents);
  const known = new Set(intents.map((x) => spaceOf(x.id)));
  const out: Finding[] = [];
  for (const x of intents) {
    if (retired(x)) continue;
    for (const id of mentionsIn(x.text)) {
      if (id === x.id || x.links.some((l) => l.to === id)) continue;
      const to = byId.get(id);
      if (moved.has(id)) out.push({ level: "warn", intent: x.id, code: "moved-mention", message: `다시 볼 것: 글이 옮긴 의도 ${id}를 가리켜요. ${moved.get(id)}로 고쳐요` });
      else if (!to && known.has(spaceOf(id))) out.push({ level: "warn", intent: x.id, code: "dangling-mention", message: `다시 볼 것: 글이 없는 의도 ${id}를 가리켜요. 원천에서 글을 고치거나, 옮겼으면 옛 행에 "옮긴 곳"을 적어요` });
      else if (to && retired(to)) out.push({ level: "warn", intent: x.id, code: "retired-mention", message: `다시 볼 것: 글이 안 쓰는 의도 ${id}를 가리켜요. 그 행에 "옮긴 곳"을 적거나 글을 고쳐요` });
    }
  }
  return out;
}

/**
 * 사람이 읽는 영향 범위. roots는 표시를 찾은 코드 폴더: 0곳일 때 어디를 봤는지 함께 말한다.
 * 저장소를 안에 따로 받은 자리의 뿌리에서는 그 저장소를 보지 않는데, 0곳만 말하면 구현이 없다는 답으로 읽혔다(전화 대화 f90a1604c631a2a9c931 차례 27, 2026-12-27)
 * @intent principle:data.fail-loudly@1
 */
export function renderImpact(r: Impact, start: string, roots: readonly string[]): string {
  const lines = [`${start}이(가) 바뀌면`, `  의도 ${r.intents.length}`];
  for (const x of r.intents) lines.push(`    ${x.id} (${x.title}, ${x.kind})${x.distance > 1 ? `  (${x.distance}단계)` : ""}`);
  for (const [test, title] of [[false, "구현한 곳"], [true, "시험"]] as const) {
    const byFile = new Map<string, Set<string>>();
    for (const c of r.code.filter((c) => c.test === test)) (byFile.get(c.file) ?? byFile.set(c.file, new Set()).get(c.file)!).add(`${test || c.owner === c.file ? "" : `${c.owner} `}← ${c.intent}${c.stale ? ` (판 ${c.rev ?? "없음"}, 다시 볼 것)` : ""}`);
    lines.push(`  ${title} ${byFile.size}`);
    for (const [f, xs] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) lines.push(`    ${f}`, ...[...xs].sort().map((x) => `      ${x}`));
  }
  if (r.intents.length && !r.code.length) lines.push(`  ${roots.length ? `본 폴더(${roots.join(", ")})에 구현을 적은 코드가 없어요(\`@intent\` 표시)` : "여기서 볼 코드 폴더가 없어 구현을 찾지 않았어요"}. 안에 따로 받은 저장소의 코드는 그 저장소 폴더에서 돌려야 보여요`);
  return lines.join("\n");
}
