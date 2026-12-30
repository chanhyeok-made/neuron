/**
 * 스스로 시험 판정(순수): 칸과 관찰로 초록·빨강·안 봄을 정하고, 결과를 표로 그린다. 하네스 이름도, 띄우는 법도 모른다.
 * @intent rule:neuron.abstract-first@1 principle:code.pure-largest@1
 */
import { DISPATCH_MARK } from "../../contracts/harness";
import { checkRuleOf, type Finding } from "../../contracts/layer";
import type { Check, Observation, Probe, Verdict } from "../../contracts/selftest";

type Seen = { ok: boolean; why: string } | { skip: string };
type H = NonNullable<Observation["harness"]>;

const PROBE: Record<Probe, (c: Check, o: Observation) => Seen> = {
  // 판은 늘 최신(고정하지 않음) 또는 세션 생성기가 준 NEURON_VERSION: 고정했으면 그 판으로 돌아야 한다
  pin: (_c, o) => (o.pin === null ? { ok: true, why: `고정하지 않음(최신 판 ${o.version})` } : o.pin === o.version ? { ok: true, why: o.pin } : { ok: false, why: `고정한 판 ${o.pin}, 도는 판 ${o.version}` }),
  boot: (c, o) => withHarness(o, (h) => (h.boot === undefined ? { skip: "boot를 못 돌렸어요" } : h.boot.includes(c.expect ?? "") ? { ok: true, why: `"${c.expect}" 있음` } : { ok: false, why: `boot 글에 "${c.expect}"가 없어요` })),
  instructions: (_c, o) => withHarness(o, (h) => {
    if (h.boot === undefined) return { skip: "boot를 못 돌렸어요" };
    const file = /지시 글\(([^)]+)\)/.exec(h.boot)?.[1];
    return file && h.instructionFiles.includes(file) ? { ok: true, why: file } : { ok: false, why: `${h.instructionFiles.join("·")} 모양이 아니에요: ${file ?? "지시 글 없음"}` };
  }),
  hoisted: (_c, o) => withHarness(o, (h) => (h.userHooks == null ? { ok: false, why: `사용자 훅 자리가 비었어요(${h.unplaced ? unplacedFix(h) : "hoist 필요"})` } : h.userHooks.includes(DISPATCH_MARK) ? { ok: true, why: "디스패처 있음(세션 자리에서 이 저장소를 찾아 돌려요)" } : h.userHooks.includes(`${o.root}/.dna/agent.mjs`) ? { ok: true, why: "이 자리의 훅 있음(옛 판 hoist)" } : { ok: false, why: "디스패처가 없어요(hoist 필요)" })),
  hook: (c, o) => withHarness(o, (h) => {
    const r = h.hooks?.[c.id];
    if (!r) return { skip: "훅을 돌리지 않았어요" };
    if (r.error || r.code !== 0) return { ok: false, why: `끝 코드 ${r.code}${r.error ? `: ${r.error}` : ""}` };
    if (c.expect === "block") return r.block !== undefined ? { ok: true, why: `막음: ${r.block}` } : { ok: false, why: "막아야 하는데 막지 않았어요" };
    if (r.block !== undefined) return { ok: false, why: `막았어요: ${r.block}` };
    if (c.expect && !r.lines.some((l) => lineKind(l) === c.expect)) return { ok: false, why: `작업 기록에 "${c.expect}" 줄이 없어요` };
    return { ok: true, why: c.expect ? `"${c.expect}" 줄 있음` : r.context ? "글을 실음" : "탈 없이 끝남" };
  }),
  command: (c, o) => {
    const r = o.commands?.[c.id];
    if (!r) return { skip: "명령을 돌리지 않았어요" };
    if (r.code !== 0) return { ok: false, why: `끝 코드 ${r.code}: ${r.out.trim().split("\n").pop() ?? ""}` };
    return !c.expect || r.out.includes(c.expect) ? { ok: true, why: c.expect ? `"${c.expect}" 있음` : "끝 코드 0" } : { ok: false, why: `출력에 "${c.expect}"가 없어요` };
  },
  requires: (_c, o) => withHarness(o, (h) => {
    if (!h.requires) return { skip: "필요한 것을 보지 않았어요" };
    const bad = h.requires.filter((r) => !r.ok && !r.skip);
    return bad.length ? { ok: false, why: bad.map((r) => `${r.title}: ${r.seen}`).join(" · ") } : { ok: true, why: h.requires.map((r) => `${r.title} ${r.seen}`).join(" · ") };
  }),
  // 받는 곳이 받은 글에 이 자리 지시 파일의 절(## 줄)과 시작 글의 절이 모두 있나: 하네스가 글을 읽었나가 아니라 모델에 보냈나를 본다(조정 대화 6480ba3499862d705631 차례 25)
  carried: (_c, o) => withHarness(o, (h) => {
    const c = h.carried;
    if (!c) return { skip: "받는 곳으로 띄우지 않았어요" };
    if ("skip" in c) return { skip: c.skip };
    if (!c.asked.trim()) return { ok: false, why: "받는 곳에 모델 요청이 오지 않았어요(하네스가 모델을 부르기 전에 멈췄거나, 받는 곳을 따르지 않아요)" };
    const own = heads(c.instructions), start = heads(c.start);
    if (!own.length) return { ok: false, why: `이 자리 지시 파일(${h.instructionFiles.join("·")})에 절이 없어요` };
    const lost = [...own.filter((x) => !c.asked.includes(x)).map((x) => `지시 글 ${x}`), ...start.filter((x) => !c.asked.includes(x)).map((x) => `시작 글 ${x}`)];
    return lost.length ? { ok: false, why: `모델에 보내려던 글에 없어요: ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? ` 외 ${lost.length - 3}개` : ""}` } : { ok: true, why: `지시 글 절 ${own.length}개·시작 글 절 ${start.length}개가 모두 실렸어요` };
  }),
  worklog: (c, o) => withHarness(o, (h) => (h.workLog === undefined ? { skip: "하네스를 띄우지 않았어요(--no-launch거나, 필요한 것이 빨강)" } : h.workLog.some((l) => lineKind(l) === c.expect) ? { ok: true, why: `"${c.expect}" 줄 있음` } : { ok: false, why: `새 세션 작업 기록에 "${c.expect}" 줄이 없어요(${h.workLog.length}줄${h.unplaced && h.userHooks == null ? `, 훅이 올라가지 않았어요: ${unplacedFix(h)}` : ""})` })),
};

/**
 * 사용자 훅 자리를 환경 변수로만 받는 하네스에 그 값을 주지 않아 hoist가 건너뛰었을 때 고치는 길(조정 대화 6480ba3499862d705631 차례 8의 45:
 * 글의 명령 한 줄만 따르면 빨강이 까닭을 말하지 않았다)
 */
const unplacedFix = (h: H) => `${h.id}는 설정 폴더를 짐작하지 않아요: ${h.unplaced}=<${h.id} 설정 폴더>를 주고 훅 놓기(install-hooks)를 다시 돌려요`;
function withHarness(o: Observation, f: (h: H) => Seen): Seen {
  if (!o.harness) return { skip: "하네스 칸이에요" };
  if (o.harness.installed) return f(o.harness);
  // 사람·세션 생성기가 실행 파일을 정해 줬거나 사람이 그 하네스를 이름으로 골랐는데 없으면 건너뛰지 않고 실패한다(정한 쪽이 틀렸거나, 본 것 없는 초록이 된다)
  return o.harness.named ? { ok: false, why: `${o.harness.named}가 가리킨 ${o.harness.id} 실행 파일이 없어요(PATH에 두거나 그 실행 파일 자리를 환경 변수로 줘요)` } : { skip: `이 기기에 ${o.harness.id}가 없어요` };
}
const heads = (text: string) => [...new Set(text.split("\n").map((l) => l.trimEnd()).filter((l) => l.startsWith("## ")))];
function lineKind(line: string): string | undefined {
  try { return (JSON.parse(line) as { t?: string }).t; } catch { return undefined; }
}

/** 칸 하나를 관찰 하나로 판정한다 */
export function judge(c: Check, o: Observation): Verdict {
  const s = PROBE[c.probe](c, o);
  const base = { id: c.id, title: c.title, ...(o.harness ? { harness: o.harness.id } : {}) };
  return "skip" in s ? { ...base, state: "skip", why: s.skip } : { ...base, state: s.ok ? "ok" : "fail", why: s.why };
}

/** 하네스를 띄워야 보는 칸인가(띄우기는 토큰이 들어 꺼 둘 수 있다) */
export const needsLaunch = (c: Check) => c.probe === "worklog";

/**
 * 스스로 시험도 지적 한 모양으로(6층이 실제로 띄워 본 보기): 빨강은 오류, 안 봄은 알림, 초록은 지적 없음. 막을지는 check와 같은 길(gather)로 정한다
 * @intent principle:code.one-implementation@1
 */
export function verdictFindings(vs: readonly Verdict[]): Finding[] {
  return vs.flatMap((v): Finding[] => {
    if (v.state === "ok") return [];
    const body = { layer: "boundary", say: `${v.id}${v.harness ? ` [${v.harness}]` : ""} ${v.title}: ${v.why}`, key: `selftest:${v.id}${v.harness ? `:${v.harness}` : ""}` };
    return [v.state === "fail" ? { ...body, level: "error", rule: checkRuleOf("selftest") } : { ...body, level: "note" }];
  });
}

const MARK = { ok: "🟢", fail: "🔴", skip: "⚪" } as const;
/** 터미널 표: 칸마다 한 줄, 끝에 셈 */
export function renderVerdicts(vs: readonly Verdict[]): string {
  const n = (s: Verdict["state"]) => vs.filter((v) => v.state === s).length;
  const rows = vs.map((v) => `${MARK[v.state]} ${v.id}${v.harness ? ` [${v.harness}]` : ""} ${v.title}: ${v.why}`);
  return [...rows, "", `초록 ${n("ok")} · 빨강 ${n("fail")} · 안 봄 ${n("skip")}`].join("\n");
}
