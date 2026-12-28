/** 제안: 이식한 저장소가 겪은 것으로 전역 문서(메타 규칙·전역 원칙)를 바꾸자고 neuron 제안함에 낸다. 전역 문서는 neuron만 고친다(2026-11-01)
 * @intent rule:neuron.propose-inbox@1
 */
import { NEURON_INBOX, ownedGlobalOf } from "../modules/intent";
import type { OpenProposal, Proposal, Proposals } from "../ports";
import { NEURON_CLI } from "../../contracts/cli";
import { PRODUCT } from "../../contracts/neuron-package";

/**
 * 몸 검사(서버도 같은 것을 본다): 제목, 출처 저장소 owner/name, 출처 링크 https.
 * 출처 저장소는 준 때만 모양을 보고, 없어도 되는 제안함(원천 안의 행)이면 비운 채 낸다: 원격 없는 저장소(파일 원천 조직)에서 지시 글의 명령이 적힌 그대로 돈다(조정 대화 6480ba3499862d705631 차례 17의 58)
 */
export function proposalProblems(p: Partial<Proposal>, repoRequired = true): string[] {
  const out: string[] = [];
  if (!p.title?.trim()) out.push("제목이 없어요");
  if (p.repo ? !/^[\w.-]+\/[\w.-]+$/.test(p.repo) : repoRequired) out.push("출처 저장소(owner/name)를 알 수 없어요: --repo로 줘요");
  if (!p.link || !/^https:\/\/\S+$/.test(p.link)) out.push("출처 링크(스레드·PR, https)가 없어요: --link로 줘요");
  return out;
}

/**
 * intent: 이 저장소의 선언. 전역 문서(메타·전역 원칙, ownedGlobalOf)의 주인이면 neuron 자신이다. 주인이 제안하면 자기 제안함에 쌓여 아무도 올리지 않는다(2026-11-12 neuron이 자기 제안함에 원칙을 넣음, "원칙 올리는건 누가하지?"):
 * 주인이면 보내지 않고 원천을 직접 고치라고 알린다. held는 보내기 전에 여기서 멈췄다는 뜻(키·연결 탓이 아니라 부르는 쪽이 안내를 덧붙이지 않는다)
 */
export async function propose(send: Proposals | null, p: Partial<Proposal>, intent?: Parameters<typeof ownedGlobalOf>[0], bare?: boolean): Promise<{ ok: boolean; lines: string[]; held?: true; id?: string }> {
  const owns = intent ? ownedGlobalOf(intent) : [];
  if (owns.length) return { ok: false, held: true, lines: [`이 저장소가 전역 문서(${owns.join("·")})의 주인이에요: 제안하면 자기 제안함에 쌓이기만 해요. ${NEURON_CLI} intent add|edit|retire로 원천을 직접 고치고(사람 허락 글을 --approval로, 바뀐 기록이 남아요) ${NEURON_CLI} apply로 사본을 받아요`] };
  // 저장소 없는 자리(config.bare)는 출처 저장소가 없어 제안함(서버가 owner/name을 본다)에 못 낸다: 주인에게 직접 부탁하는 길을 알린다(2026-11-16 조정 자리, 대화 c8317316ba68bd0eeebe 차례 1)
  if (bare && !p.repo) return { ok: false, held: true, lines: [BARE_PROPOSE] };
  if (!send) return { ok: false, lines: [`원천 키가 없어요: 제안은 이 저장소의 원천 키(${PRODUCT} 제안함에 넣는 권한)로 내요`] };
  // 몸이 틀리면 보내기 전에 멈춘다(held): 키·연결 탓이 아니라 부르는 쪽이 키 안내를 덧붙이지 않는다
  const bad = proposalProblems(p, send.repoRequired ?? false);
  if (bad.length) return { ok: false, held: true, lines: bad };
  const r = await send.send(NEURON_INBOX, p as Proposal);
  return r.ok ? { ok: true, id: r.id, lines: [`${PRODUCT} 제안함에 냈어요(할 일 ${r.id}). 이 조직 ${PRODUCT} 집(${PRODUCT}을 세운 원천)의 주인이 읽고 원천을 고치거나 까닭을 적어 닫아요`] } : { ok: false, lines: [`제안을 내지 못했어요(${r.error})`] };
}

/** 저장소 없는 자리에서 제안을 내려 할 때: 제안함 대신 전역 문서의 주인(neuron)에게 전화로 */
export const BARE_PROPOSE = `저장소 없는 자리라 출처 저장소가 없어 제안함에 낼 수 없어요: 전역 문서(메타·전역 원칙)나 ${PRODUCT}이 싣는 글을 바꿀 일은 ${PRODUCT}(\`${NEURON_CLI} owner ${PRODUCT}\`)에게 전화 task로 무엇·왜·끝난 기준을 적어 부탁해요`;

/** 제안함 읽기·닫기(list·show·close)는 전역 문서의 주인만 한다. 주인이 아니면 부르기 전에 막을 글, 주인이면 undefined(다른 키로는 서버가 404를 줘서 까닭을 몰랐다, 2026-11-16 조정 자리) */
export function proposalsReadGate(intent: Parameters<typeof ownedGlobalOf>[0]): string | undefined {
  return ownedGlobalOf(intent).length ? undefined : `제안함은 전역 문서의 주인(${PRODUCT})만 읽고 닫아요. 이 자리는 주인이 아니라 읽을 수 없어요. 낸 제안은 ${PRODUCT}이 읽고 원천을 고치거나 까닭을 적어 닫아요`;
}

/** 제안함에 남은 제안을 한 줄씩(제보 목록과 같은 모양). 닫는 법을 끝에 */
export function renderProposals(items: readonly OpenProposal[]): string[] {
  if (!items.length) return [];
  return [...items.map((p) => `- [제안함] ${p.title} 할 일 ${p.id}`), "제안 본문: " + NEURON_CLI + " propose show <할 일 id>", "제안 닫기: " + NEURON_CLI + " propose close <할 일 id> --notes \"<한 일·PR>\""];
}

/** 제안 하나의 본문을 보이는 글로(제목은 목록에 있어 id만 머리에) */
export function renderProposal(id: string, r: { notes: string; links: readonly { url: string; title: string }[] }): string[] {
  return [`제안 ${id}`, r.notes.trim() || "(본문이 없어요)", ...r.links.map((l) => `- 링크 ${l.title ? `${l.title} ` : ""}${l.url}`)];
}

/** neuron 제안함에 남은 제안(neuron 주인 저장소가 읽는다). 읽기 길이 없는 포트면 null */
export async function openProposals(port: Proposals | null): Promise<{ ok: true; items: OpenProposal[] } | { ok: false; error: string } | null> {
  return port?.open ? port.open(NEURON_INBOX) : null;
}
