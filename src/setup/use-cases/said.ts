/**
 * 쓰임새: 사람 말 판정(contracts/said). 사람 글 하나(`<대화>#<차례>`)를 정하고(의도·제안·넘김은 그 대화에 판정 글, 규칙 아님은 이 기기에만),
 * 판정이 없는 사람 글을 목록으로 낸다. 정한 것은 재기 이벤트 said.settled(`대화#차례`·판정·찾은 길·걸린 시간, 본문 없음)의 칸으로 돌려준다
 * @intent principle:meta.check-over-memory@2 principle:meta.one-source@3 principle:meta.measure@3 principle:data.fail-loudly@1
 */
import { SAID_PREFIX, SAID_SETTLES, saidCue, saidLocalOf, saidMarkBody, saidOpen, saidRefOf, type SaidLocal, type SaidMessage, type SaidSettle } from "../../contracts/said";
import { NEURON_CLI } from "../../contracts/cli";
import { type Heard, heardLines, turnMissing } from "../../intent/changes";
import type { ConvMessage, NoPhone, SaidPhone, SaidStore } from "../ports";

export type { Heard, SaidStore };
/** 제안 본문에 사람 글 원문을 덧붙인다(바뀐 기록과 같은 절 모양) */
export const heardNotes = (notes: string | undefined, h: Heard): string => [notes?.trim() ?? "", "", ...heardLines(h)].join("\n").trim();
export type SaidPorts = { phone: SaidPhone | NoPhone; store: SaidStore; now(): number };
export type SettleRequest = { ref: string; via?: string; settle: SaidSettle; to?: string; why?: string };
/** 정한 것(재기 이벤트 said.settled의 칸: 쓰임새는 재기 계약을 모르고, 조립 지점이 metrics/domain saidSettledOf로 옮긴다) */
export type Settled = { said: string; settle: SaidSettle; found: "self" | "hook"; cue: boolean; ms?: number };
type Out = { ok: boolean; lines: string[]; settled?: Settled };

const noPhone = (n: NoPhone) => `사람 글을 확인할 전화기가 없어요(${n.missing}): 자리가 띄운 세션에서 돌려요`;

/**
 * 사람 글 하나(`<대화>#<차례>`)를 읽어 이 번호의 주인(사람)이 쓴 글인지 본다. 판정과 바뀐 기록·제안이 같은 확인을 쓴다:
 * via가 있으면 그 전달 글의 서버 인용에서 원문을 고른다. 원 대화에는 접근하지 않는다.
 * 원천을 바꾸기 전에 불러 틀린 글이면 아무것도 바꾸지 않고, 맞으면 원문(heard)을 기록에 베낀다(전화망이 글을 며칠만 쥐어도 근거가 남게).
 * human은 판정 글이 갈 대화(읽은 대화)에 사람이 드는가: 원 대화면 사람이 쓴 글이 있으니 늘 들고, 전달 대화면 그 대화의 참여자로 본다
 */
export async function heardOf(phone: SaidPhone | NoPhone, said: string, via?: string): Promise<{ ok: true; heard: Heard; m: ConvMessage; human: boolean } | { ok: false; lines: string[] }> {
  const ref = saidRefOf(said);
  if (!ref) return { ok: false, lines: [`사람 글은 <대화 id 20자리>#<차례>예요(받은 것 ${said})`] };
  const receipt = via === undefined ? null : saidRefOf(via);
  if (via !== undefined && !receipt) return { ok: false, lines: [`--said-via는 <전달 대화 id 20자리>#<차례>예요(받은 것 ${via})`] };
  if ("missing" in phone) return { ok: false, lines: [noPhone(phone)] };
  const readRef = receipt ?? ref;
  const [conv, owner] = await Promise.all([phone.read(readRef.conv), phone.owner()]);
  // 원 대화를 못 읽거나 전달한 글을 준 때는 전달 글의 서버 인용으로 가는 길을 함께 적는다(제보 p-myaf2kxp0)
  const viaHint = receipt ? [] : ["전달받은 사람 말이면 --said <원문 대화>#<차례> --said-via <전달 대화>#<차례>로 줘요"];
  if (!conv.ok) return { ok: false, lines: [conv.error, ...viaHint] };
  if (!owner.ok) return { ok: false, lines: [owner.error] };
  const delivered = conv.messages.find((x) => x.seq === readRef.seq);
  if (!delivered) return { ok: false, lines: [turnMissing(readRef.conv, readRef.seq, conv.gone)] };
  if (receipt && delivered.citesError) return { ok: false, lines: [delivered.citesError] };
  const cited = receipt ? (delivered.cites ?? []).filter((c) => c.conv === ref.conv && c.seq === ref.seq) : [];
  if (receipt && cited.length !== 1) return { ok: false, lines: [`전달 글 ${via}에 ${said}의 서버 인용이 정확히 하나 있어야 해요(찾은 수 ${cited.length})`] };
  const m = receipt ? cited[0]! : delivered;
  if (m.from !== owner.number) return { ok: false, lines: [`대화 ${ref.conv} 차례 ${ref.seq}는 사람(주인 ${owner.number})이 쓴 글이 아니에요`, ...viaHint] };
  const by = receipt ? cited[0]!.fromLabel || m.from : Object.hasOwn(conv.labels, m.from) ? conv.labels[m.from]! : m.from;
  return { ok: true, heard: { ref: `${ref.conv}#${ref.seq}`, body: m.body.trim(), at: m.at, by, from: m.from, ...(receipt ? { via: `${receipt.conv}#${receipt.seq}` } : {}) }, m, human: !receipt || Object.hasOwn(conv.labels, owner.number) };
}

/** 판정 하나를 남긴다. 원천을 바꾼 판정(의도·제안·넘김)이면 그 대화에 판정 글을 쓰고, 규칙 아님은 쓰지 않는다(사람에게 알림이 가지 않게) */
export async function settleSaid(p: SaidPorts, req: SettleRequest): Promise<Out> {
  const fail = (lines: string[]): Out => ({ ok: false, lines });
  const ref = saidRefOf(req.ref);
  if (!ref) return fail([`사람 글은 <대화 id 20자리>#<차례>예요(받은 것 ${req.ref})`]);
  if (!(SAID_SETTLES as readonly string[]).includes(req.settle)) return fail([`판정은 ${SAID_SETTLES.join("·")} 가운데 하나예요`]);
  if (req.settle === "not-rule" && !req.why?.trim()) return fail(["규칙이 아니라고 정할 때는 --why에 까닭을 적어요"]);
  if (req.settle !== "not-rule" && !req.to?.trim()) return fail([`${req.settle} 판정에는 간 곳(의도 id·제안 id·넘긴 대화)이 있어야 해요`]);
  if (req.settle === "handed" && !/^[A-Za-z0-9]{20}$/.test(req.to!.trim())) return fail([`--handed에는 주인에게 연 대화 id(20자리)를 줘요(받은 것 ${req.to})`]);
  if ("missing" in p.phone) return fail([noPhone(p.phone)]);
  const h = await heardOf(p.phone, req.ref, req.via);
  if (!h.ok) return fail(h.lines);
  const { m } = h;
  const local = saidLocalOf(p.store.read(ref.conv));
  const lines: string[] = [];
  if (req.settle !== "not-rule") {
    const key = `${ref.conv}#${ref.seq}`;
    const receipt = h.heard.via ? saidRefOf(h.heard.via)! : null;
    const target = receipt?.conv ?? ref.conv;
    const body = saidMarkBody(ref.seq, req.settle, req.to!.trim(), receipt ? ref.conv : undefined);
    const r = await p.phone.mark(target, body, [SAID_PREFIX + key], `said-${ref.conv}-${ref.seq}-${req.settle}${receipt ? `-via-${receipt.conv}-${receipt.seq}` : ""}`, h.human);
    if (!r.ok) return fail([r.error]);
    lines.push(`대화 ${target}에 판정 글을 남겼어요${r.seq ? `(차례 ${r.seq})` : ""}`);
  } else lines.push(`대화 ${ref.conv} 차례 ${ref.seq}를 규칙 아님으로 정했어요(이 기기에만, 사람에게 알림 없음)`);
  const next: SaidLocal = { settled: [...new Set([...local.settled, ref.seq])], nudged: local.nudged };
  p.store.write(ref.conv, JSON.stringify(next));
  const at = Date.parse(m.at);
  const settled: Settled = { said: `${ref.conv}#${ref.seq}`, settle: req.settle, found: local.nudged.includes(ref.seq) ? "hook" : "self", cue: saidCue(m.body), ...(Number.isFinite(at) ? { ms: Math.max(0, Math.round(p.now() - at)) } : {}) };
  return { ok: true, lines, settled };
}

/** 대화 하나의 판정 없는 사람 글(all이면 거르기에 걸리지 않은 것까지). 본문은 첫 줄만 보인다(이 세션 안에서만, 바깥으로 보내지 않는다) */
export async function openSaid(p: SaidPorts, conv: string, all: boolean): Promise<{ ok: boolean; lines: string[] }> {
  if (!/^[A-Za-z0-9]{20}$/.test(conv)) return { ok: false, lines: [`대화 id는 20자리예요(받은 것 ${conv})`] };
  if ("missing" in p.phone) return { ok: false, lines: [noPhone(p.phone)] };
  const [r, owner] = await Promise.all([p.phone.read(conv), p.phone.owner()]);
  if (!r.ok) return { ok: false, lines: [r.error] };
  if (!owner.ok) return { ok: false, lines: [owner.error] };
  // 거른 목록은 끝 훅과 같이 이 기기가 보기 시작한 뒤의 글만, --all이면 그 전의 글과 거르기 밖의 글까지
  const open = saidOpen({ conv, owner: owner.number, messages: r.messages as SaidMessage[], local: saidLocalOf(p.store.read(conv)), cue: !all, since: all ? null : p.store.since() });
  if (!open.length) return { ok: true, lines: [`대화 ${conv}에 판정이 없는 ${all ? "사람 글이" : "사람 글 후보가"} 없어요`] };
  return {
    ok: true,
    lines: [
      ...open.map((m) => `- ${conv}#${m.seq} (${m.at}) ${m.body.split("\n")[0]!.slice(0, 80)}`),
      `정하기: \`${NEURON_CLI} intent add|edit … --said <대화>#<차례>\` · \`${NEURON_CLI} propose … --said …\` · \`${NEURON_CLI} said <대화>#<차례> --handed <넘긴 대화>\` · \`${NEURON_CLI} said <대화>#<차례> --not-rule --why "<까닭>"\``,
    ],
  };
}
