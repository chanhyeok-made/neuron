/**
 * 새 에이전트의 프로젝트 세우기(유스케이스, `neuron project new <이름> --number <번호>`): 세우는 쪽(자리의 새 에이전트 세우기)이 neuron 세션과 대화하지 않고
 * 번호 하나로 neuron 프로젝트(목록 행 id)를 받는다. init과 같은 길(설정 키로 mintRepoKey → 새 키로 makeHome·ensureParts → 설정 키로 목록 행)로 만들되 파일은 쓰지 않는다.
 * 같은 번호로 다시 부르면 만들지 않고 그 행을 돌려준다: 판정의 열쇠는 이름이 아니라 번호(고정 id)이고, 원천의 지금 목록으로 판정한다(사본은 10분 늦어 둘이 생긴다).
 * 행은 맨 끝에 더한다: 목록에 행이 있으면 다 만든 프로젝트다. 설정 키는 새 프로젝트의 공간을 읽지 못해(2026-11-16 한 프로젝트의 .dna 404) 뒤에서 이어 채울 수 없으니,
 * 만들다 멈추면 행 없이 실패하고 만든 공간·키·받는 곳 이름을 알린다.
 * 2026-11-16 조정(전화 대화 ae7c9e717061cfe9a57f 차례 1): 새 번호마다 neuron 세션에 대화로 부탁해 세우는 쪽이 멈췄다
 * @intent rule:neuron.one-click@1 principle:data.fixed-ids@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { AGENT_NUMBER, type Bundle, type NameTakenRow, type NewProjectJson, type ProjectRecord, type ProjectStore } from "../../contracts/project";
import type { SourceStore } from "../../contracts/source";
import { SINK_PREFIX, sinkNameOf } from "../domain/key-sink";
import { ensureParts, repoKeyName } from "./init";
import { PRODUCT } from "../../contracts/neuron-package";
import { NEURON_CLI } from "../../contracts/cli-name";

/** 판정(순수): 그 번호의 행이 있으면 그것, 없으면 만든다. 이름만 같은 행(번호가 비었거나 다름)은 짐작해 잇지 않고 멈춘다 */
export function newProjectStep(projects: readonly ProjectRecord[], name: string, number: string): { kind: "exists"; project: ProjectRecord } | { kind: "make" } | { kind: "bad"; error: string } | { kind: "taken"; error: string; rows: readonly NameTakenRow[] } {
  if (!AGENT_NUMBER.test(number)) return { kind: "bad", error: `번호는 전화망 번호(16자리 소문자 16진수)예요(받은 것 "${number}")` };
  // 키 받는 곳의 이름이 바꾸지 않고 그대로 `dna-source-<이름>`이어야 한다: 받는 쪽(자리)이 그 이름을 미리 적고, 다르면 멈춘다(대화 757f6e6a0106b6258490 차례 2)
  if (sinkNameOf(name) !== `${SINK_PREFIX}${name}`) return { kind: "bad", error: `이름은 영문 소문자·숫자·-로 써요(받은 것 "${name}"): 키 받는 곳의 이름 ${SINK_PREFIX}<이름>이 그대로 돼야 해요` };
  const mine = projects.filter((p) => p.number === number);
  if (mine.length > 1) return { kind: "bad", error: `프로젝트 목록에 번호 ${number}인 행이 여럿이에요(${mine.map((p) => p.id).join(", ")}): 하나로 합쳐요(${PRODUCT}에 알려요)` };
  if (mine[0]) return { kind: "exists", project: mine[0] };
  const named = projects.filter((p) => p.name.toLowerCase() === name.toLowerCase());
  if (named.length) return { kind: "taken", rows: named.filter((p) => p.kind !== "shelf").map((p) => ({ id: p.id, name: p.name, number: p.number ?? null })), error: `프로젝트 목록에 이름 "${name}"인 행이 이미 있는데 다른 번호예요(${named.map((p) => `${p.id}: ${p.number ? `번호 ${p.number}` : "번호 없음"}`).join(", ")}): 같은 에이전트면 ${PRODUCT}에 번호를 적어 달라고 하고, 다른 에이전트면 다른 이름을 줘요` };
  return { kind: "make" };
}

/** 이번에 만든 원천 키를 받는 곳에 넘긴 답(KeySink.put) */
export type HeldKey = { ok: true; keyRef: string } | { ok: false; error: string };

export type NewProjectPorts = {
  /** 목록(설정 키로 연 목록: 읽기·행 더하기) */
  projects: Required<Pick<ProjectStore, "all" | "add">> & Pick<ProjectStore, "setReceives">;
  /**
   * 원천 키로 권한을 나누는 원천이면: 설정 키로 프로젝트 키와 공간을 만들고(init mintRepoKey), 만든 키를 받는 곳(`dna-source-<이름>`)에 넘긴다.
   * 받는 곳이 없는 환경이면 hold가 빠진 것(사람이 읽을 글): 키 파일로 돌아가지 않고 만들기 전에 그 글로 실패한다.
   * 원천 키가 없는 원천(정본이 번호의 확인표로 닿는 곳)이면 없다: 키를 만들지 않고 그 자리 짓기로 바로 세운다
   */
  keys?: {
    mint(): Promise<{ ok: true; secret: string; space: { id: string; name: string } } | { ok: false; error: string }>;
    hold: ((secret: string) => HeldKey) | { readonly missing: string };
  };
  /** 문서 자리와 .dna를 둔다(init makeHome): 키를 만들었으면 그 공간에 방금 만든 키(key)로, 아니면 새 공간에 */
  home(space: { id: string; name: string } | undefined, key: string | undefined): Promise<{ ok: true; space: { id: string; name: string }; home: string } | { ok: false; error: string }>;
  /** .dna의 원천 포트(init과 같은 길): 키를 만들었으면 그 키로 */
  sourceAt(home: string, key: string | undefined): SourceStore;
};

/**
 * group은 주제 묶음의 이름(id도)이다: 새 자리가 줄을 하나씩 고르지 않고 묶음 하나로 시작한다. 묶음이 없거나 틀렸으면 아무것도 만들기 전에 멈추고,
 * 이미 있는 프로젝트에는 묶음을 더하지 않는다(받는 칸은 receive로 고친다)
 */
export async function newProject(p: NewProjectPorts, name: string, number: string, group?: string): Promise<NewProjectJson> {
  const all = await p.projects.all({ fresh: true });
  if (!all.ok) return all;
  const step = newProjectStep(all.projects, name, number);
  if (step.kind === "bad") return { ok: false, error: step.error };
  if (step.kind === "taken") return { ok: false, error: step.error, code: "name_taken", rows: step.rows };
  if (step.kind === "exists") {
    // 행은 다 만든 뒤에만 더하니, 있으면 그대로 돌려준다(아무것도 만들지 않는다)
    const pr = step.project;
    return { ok: true, created: false, projectId: pr.id, name: pr.name, number, space: null, home: pr.home, key: null, parts: { added: [] } };
  }
  let bundle: Bundle | undefined;
  if (group !== undefined) {
    bundle = all.bundles?.find((x) => x.id === group || x.name === group);
    if (!bundle) return { ok: false, error: `묶음 "${group}"가 없어 아무것도 만들지 않았어요(묶음: ${all.bundles?.map((x) => x.name).join(", ") || "없음"})` };
    if (bundle.error) return { ok: false, error: `묶음 ${bundle.name}의 칸이 틀려 있어 아무것도 만들지 않았어요: ${bundle.error}` };
    if (!p.projects.setReceives) return { ok: false, error: "이 자리의 프로젝트 목록은 받는 칸을 고칠 수 없어 묶음을 붙이지 못해요. 아무것도 만들지 않았어요" };
  }
  const made = await make(p, name, number);
  if (!made.ok || !bundle) return made;
  const w = await p.projects.setReceives!(made.projectId, [], [], [{ bundle: bundle.id }]);
  return w.ok ? made : { ok: false, error: `프로젝트 "${name}"(${made.projectId})는 다 세웠지만 묶음 ${bundle.name}을 붙이지 못했어요(${w.error}). 지우지 말고 \`${NEURON_CLI} receive ${name} "묶음:${bundle.id}"\`로 붙여요` };
}

/** 판정이 끝난 새 프로젝트 만들기: 키를 나누는 원천이면 키·공간·받는 곳부터 */
async function make(p: NewProjectPorts, name: string, number: string): Promise<NewProjectJson> {
  if (!p.keys) return finish(p, name, number, undefined, null, null, "목록에 행을 더하지 않았어요. 만든 공간은 원천에서 지우고 다시 불러요");
  const { mint, hold } = p.keys;
  if ("missing" in hold) return { ok: false, error: `키 받는 곳이 없어(${hold.missing}) 아무것도 만들지 않았어요: 새 프로젝트는 받는 곳이 있는 자리 환경(${PRODUCT} 줄)에서 세워요` };
  const minted = await mint();
  if (!minted.ok) return { ok: false, error: `설정 키로 프로젝트 키와 공간을 만들지 못했어요: ${minted.error}` };
  const made = `공간 ${minted.space.id}와 키 "${repoKeyName(name)}"`;
  // 키는 원천에 이미 있으니 다른 것보다 먼저 받는 곳에 넘긴다. 못 받으면(그 이름에 이미 값이 있는 등) 행을 더하지 않고 멈춘다: 쥔 곳 없는 프로젝트를 목록에 올리지 않는다
  const held = hold(minted.secret);
  if (!held.ok) return { ok: false, error: `${made}를 만들었지만 키 받는 곳(${SINK_PREFIX}${name})이 받지 못했어요: ${held.error}. 목록에 행이 없고 키 값은 어디에도 두지 않았어요: 이 공간과 키는 원천에서 지우고, 받는 곳의 그 이름이 차 있으면 비운 뒤 다시 불러요` };
  // 여기부터 멈추면 목록에 행이 없다: 다시 부르기 전에 치울 것을 이름으로 알린다(받는 곳의 이름도 차 있어 그대로 다시 부르면 받는 곳이 거절한다)
  return finish(p, name, number, minted, { keyRef: held.keyRef }, made, `목록에 행을 더하지 않았어요. 이 공간과 키는 원천에서 지우고, 받는 곳의 ${SINK_PREFIX}${name}(${held.keyRef})을 비운 뒤 다시 불러요`);
}

/** 집·부분·목록 행(키를 만들었든 아니든 같은 차례): 행은 맨 끝에 더해, 목록에 행이 있으면 다 만든 프로젝트다 */
async function finish(p: NewProjectPorts, name: string, number: string, minted: { secret: string; space: { id: string; name: string } } | undefined, key: { keyRef: string } | null, made: string | null, orphan: string): Promise<NewProjectJson> {
  const h = await p.home(minted?.space, minted?.secret);
  if (!h.ok) return { ok: false, error: `${made ? `${made}를 만들었지만 ` : ""}.dna를 두지 못했어요: ${h.error}. ${orphan}` };
  const parts = await ensureParts(p.sourceAt(h.home, minted?.secret), name, true);
  if (!parts.ok) return { ok: false, error: `${made ?? `공간 ${h.space.id}`}, .dna ${h.home}를 만들었지만 부분을 다 만들지 못했어요: ${parts.error}. ${orphan}` };
  const row = await p.projects.add({ name, home: h.home, number });
  if (!row.ok) return { ok: false, error: `${made ?? `공간 ${h.space.id}`}, .dna ${h.home}와 부분을 다 만들었지만 목록에 행을 더하지 못했어요: ${row.error}. ${orphan}` };
  return { ok: true, created: true, projectId: row.id, name, number, space: h.space, home: h.home, key, parts: { added: parts.added } };
}

/** 사람이 읽는 답(순수, --json 없이): 만든 것·이미 있던 것과 키를 둔 곳 */
export function newProjectSay(r: Extract<NewProjectJson, { ok: true }>): string {
  const head = r.created ? `프로젝트 "${r.name}"(번호 ${r.number})를 세웠어요. 프로젝트 id: ${r.projectId}` : `번호 ${r.number}의 프로젝트 "${r.name}"가 이미 있어요(만들지 않았어요). 프로젝트 id: ${r.projectId}`;
  const key = r.key ? `원천 키는 받는 곳에 넘겼어요: ${r.key.keyRef}(값은 어디에도 찍지 않았어요)` : r.created ? "원천 키 없이 세웠어요: 이 원천은 번호의 확인표로 닿아요" : "원천 키는 이번에 만들지 않았어요: 잃었으면 키 요청(project-key)으로 다시 받아요";
  return [head, r.space ? `공간 ${r.space.id}, .dna ${r.home}` : `.dna ${r.home}`, ...(r.parts.added.length ? [`새로 만든 부분: ${r.parts.added.join(", ")}`] : []), key].join("\n");
}
