/**
 * 세션 판정 층(순수): 세션이 무엇을 싣고, 어느 일을 시작하고, 어디를 고칠 수 있나를 정한다. 입출력이 없고, 프로젝트가 어디서 왔는지(주입자)도
 * 글이 어떻게 에이전트에 닿는지(런타임)도 모른다. 바깥은 이 함수들에 사실(주입 후보, 자리 목록, 세션 상태, 바뀐 경로)만 넘기고 판정을 받아 그린다.
 * 불변 규칙: 한 세션의 일은 한 프로젝트의 것이고, 남의 자리는 읽기만 한다(rule:neuron.session-project).
 * 설계: 도식 "dna 프로젝트와 바인딩" 순서 4(2026-11-07)
 * @intent rule:neuron.session-project@1 rule:neuron.abstract-first@1 principle:code.pure-largest@1 principle:data.fail-loudly@1
 */

import type { SessionConfigRead } from "../../contracts/session-config";
import { PRODUCT } from "../../contracts/neuron-package";

/** 프로젝트를 건네는 쪽. 차례가 곧 우선순위다: 사람이 명시한 것 → 에이전트에 할당한 것 → 환경이 선언한 것 → 세션 폴더 */
export const INJECTORS = ["explicit", "config", "env", "folder"] as const;
export type Injector = (typeof INJECTORS)[number];
/** 주입자 하나가 건넨 후보. folder는 폴더 안에서 찾은 자리들의 주인이 여럿일 수 있어 목록이다 */
export type Candidate = { from: Injector; projects: readonly string[] };

/**
 * 자리: 루트 경로와 그 주인 프로젝트. 주인은 세운 자리만 안다(이 자리 입구, 기기 자리 목록).
 * project가 없으면 자리 표시(커밋된 실행기, contracts/place)만 있는 아직 세우지 않은 neuron 자리다: 주인을 몰라도 남의 자리다
 */
export type Place = { root: string; project?: string };
/** 세션 상태(바깥이 세션마다 저장): 확정한 프로젝트와 이미 규칙을 실은 자리 */
/**
 * opened: 세션을 연 폴더와 그 폴더가 든 자리의 프로젝트(처음 연 때 한 번 적는다). 폴더 주입자가 읽는다:
 * 세션 중에 옮겨 다니는 지금 폴더(cwd)로 프로젝트가 바뀌지 않고, 남의 자리 입구(작업 요청)도 연 자리의 프로젝트를 안다
 */
export type SessionState = { project?: string; fixed?: boolean; loaded: readonly string[]; opened?: { folder: string; project?: string } };
export const EMPTY_SESSION: SessionState = { loaded: [] };

export type Pick = { kind: "picked"; project: string; from: Injector } | { kind: "ambiguous"; from: Injector; projects: string[] } | { kind: "none" };

/** 주입 후보에서 세션 프로젝트를 고른다: 차례대로 처음 값이 있는 주입자 하나만 본다. 그 주입자가 둘 이상을 건네면 고르지 않고 알린다(짐작하지 않는다) */
export function pickProject(cands: readonly Candidate[]): Pick {
  const order: readonly Injector[] = ["explicit", "config", "env", "folder"]; // INJECTORS와 같다(시험이 본다). 훅 스크립트에 옮겨 실어 스스로 완결되게 둔다
  for (const from of order) {
    const ps = [...new Set(cands.filter((c) => c.from === from).flatMap((c) => c.projects).filter(Boolean))];
    if (ps.length === 1) return { kind: "picked", project: ps[0]!, from };
    if (ps.length > 1) return { kind: "ambiguous", from, projects: ps.sort() };
  }
  return { kind: "none" };
}

/** 세션을 열 때 실을 것: 작업자는 늘, 프로젝트는 골랐을 때만. 고르지 못했으면 까닭을 알린다(프로젝트 주입은 선택) */
export function sessionContext(state: SessionState, pick: Pick): { state: SessionState; load: ("worker" | "project")[]; project?: string; from?: Injector | "fixed"; notice?: string } {
  if (state.fixed && state.project) return { state, load: ["worker", "project"], project: state.project, from: "fixed" };
  if (pick.kind === "picked") return { state: { ...state, project: pick.project }, load: ["worker", "project"], project: pick.project, from: pick.from };
  // 정하는 명령의 모양은 런타임 어댑터가 덧붙인다(판정 층은 입구를 모른다)
  if (pick.kind === "ambiguous") return { state, load: ["worker"], notice: `이 세션의 프로젝트를 고르지 못했어요(${pick.from}: ${pick.projects.join(", ")}). 일을 시작할 프로젝트를 정해요` };
  return { state, load: ["worker"] };
}

/** 환경 주입자: 환경 변수 값(프로젝트 이름 하나)을 주입 후보로. 비었으면 후보 없음 */
export function envCandidates(value: unknown): Candidate[] {
  return typeof value === "string" && value.trim() ? [{ from: "env", projects: [value.trim()] }] : [];
}

/**
 * 세션 설정 주입자: 읽은 세션 설정(contracts/session-config)의 프로젝트 이름. 없거나 모양이 틀리면 후보 없음(틀린 것은 입구가 시작 글에 알린다).
 * 입구가 프로젝트 id(projectOfId)로 이름을 채운 뒤에 넘긴다: 아직 채우지 못했으면 후보 없음
 */
export function sessionConfigCandidates(read: SessionConfigRead | undefined): Candidate[] {
  return read?.kind === "ok" && read.config.name ? [{ from: "config", projects: [read.config.name] }] : [];
}

/**
 * 입구들이 같이 쓰는 주입 후보 모음(한 곳): 세션 설정 → 환경 선언 → 세션을 연 폴더. 사람이 정한 것(use)은 세션 상태(fixed)로 sessionContext가 먼저 본다.
 * config는 읽은 세션 설정, project는 환경 선언 값이다
 */
export function injectedCandidates(given: { config?: SessionConfigRead; project?: unknown }, state: SessionState, cwd: unknown, places: readonly Place[]): Candidate[] {
  return [...sessionConfigCandidates(given.config), ...envCandidates(given.project), ...folderCandidates(state, openedFolder(given.config, cwd), places)];
}

/** 세션을 연 폴더: 세션 설정이 자리(place)를 정했으면 그것, 아니면 하네스가 준 폴더(cwd) */
export function openedFolder(read: SessionConfigRead | undefined, cwd: unknown): unknown {
  return read?.kind === "ok" && read.config.place ? read.config.place : cwd;
}

/** 세션을 연 폴더를 상태에 적는다: 처음 한 번만(이어 연 세션·대화 줄이기 뒤의 시작은 처음 것을 둔다). 폴더가 든 자리가 places에 있으면 그 프로젝트도 */
export function openedState(state: SessionState, cwd: unknown, places: readonly Place[]): SessionState {
  if (state.opened || typeof cwd !== "string" || !cwd) return state;
  const project = placeOf(cwd, places)?.project;
  return { ...state, opened: { folder: cwd, ...(project ? { project } : {}) } };
}

/**
 * 폴더 주입자: 세션을 연 폴더가 한 자리 안이면 그 자리의 프로젝트. 상태에 적힌 것이 먼저고, 아직 없으면(세션 시작 훅이 적기 전) 지금 입력의 폴더로 본다.
 * 자리들 위 폴더(클라우드처럼 저장소 위에서 연 세션)면 후보 없음
 */
export function folderCandidates(state: SessionState, cwd: unknown, places: readonly Place[]): Candidate[] {
  const project = openedState(state, cwd, places).opened?.project;
  return project ? [{ from: "folder", projects: [project] }] : [];
}

/**
 * 세션 상태 파일 이름(기기 임시 폴더 아래): 입구들이 같은 파일을 보게 한 곳에서. 다른 세션 id는 늘 다른 이름이다(되돌릴 수 있는 바꿈):
 * 영문자·숫자·_·.·- 밖의 글자(바꿈 표시 %도)는 %와 네 자리 16진 코드로 쓴다. 예전엔 모두 _로 바꿔 a/b와 a_b가 한 파일을 나눠 썼다(2026-11-15 리뷰 F15).
 * 흔한 세션 id(UUID)는 예전과 같은 이름이다. 스스로 완결된 함수다: 입구 스크립트에 옮겨 싣는다
 */
export function sessionStateName(session: string): string {
  return session.replace(/[^A-Za-z0-9_.-]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(4, "0")) + ".json";
}

/**
 * 세션을 열 때 이 자리의 글(프로젝트 메모리·이 자리 알림)을 실을지: 세션 프로젝트가 정해졌고 이 자리가 그 프로젝트가 아니면 싣지 않는다.
 * 정해지지 않았으면 싣는다(주입은 선택이라 예전 그대로). 저장소 둘이 붙은 스레드가 남의 메모리와 알림까지 싣던 것(도식 시나리오 2)을 막는다
 */
export function loadsHere(state: SessionState, pick: Pick, here: string): boolean {
  const project = sessionContext(state, pick).project;
  return !project || project === here;
}

export type StartVerdict = { kind: "ok"; state: SessionState } | { kind: "block"; reason: string };

/** 일을 시작할 때: 첫 일이 세션 프로젝트를 확정하고, 확정 뒤 다른 프로젝트의 일은 막는다 */
export function startWorkVerdict(state: SessionState, project: string): StartVerdict {
  if (!project) return { kind: "block", reason: "일의 프로젝트가 없어요" };
  if (state.fixed && state.project && state.project !== project) return { kind: "block", reason: `이 세션은 ${state.project}의 일을 해요. ${project}의 일은 새 세션에서 해요(한 세션의 일은 한 프로젝트의 것)` };
  return { kind: "ok", state: { ...state, project, fixed: true } };
}

/** 경로가 든 자리(가장 깊은 루트). 훅 스크립트에 글로 옮겨 실어서 스스로 완결되게 둔다(바깥 이름을 부르지 않는다) */
export function placeOf(path: string, places: readonly Place[]): Place | undefined {
  const norm = (x: string) => x.replace(/\/+$/, "");
  const p = norm(path);
  return [...places].sort((a, b) => norm(b.root).length - norm(a.root).length).find((x) => p === norm(x.root) || p.startsWith(norm(x.root) + "/"));
}

/**
 * 세션 프로젝트가 어디서 왔나를 막는 글에 덧붙일 한 줄: 환경이 준 것(세션 설정·환경 선언)이면 환경이 틀렸을 수 있다고 알린다(2026-11-07 human interface 스레드가
 * 다른 프로젝트 환경을 빌려 써 막혔는데 까닭을 몰랐다). 환경 변수 이름은 입구가 넘긴다(판정 층은 입구를 모른다). 사람이 정했거나 연 폴더·확정이면 덧붙이지 않는다
 */
export function projectOriginNote(project: string, from: Injector | "fixed" | undefined, names: { config: string; env: string }): string | undefined {
  if (from !== "config" && from !== "env") return undefined;
  const name = from === "config" ? names.config : names.env;
  return `이 세션의 프로젝트(${project})는 이 환경의 ${name}에서 왔어요. ${project}의 일이 아니라면 환경이 틀린 거예요: 그 프로젝트의 환경(${name})으로 새 세션을 열어 달라고 사람에게 알려요`;
}

/**
 * 경로를 품은 가장 가까운 위 폴더 가운데 isRoot인 것(순수: 폴더가 자리인지는 바깥이 판단해 넘긴다). 경로 자신은 보지 않는다(파일의 폴더부터)
 */
export function enclosingRoot(path: string, isRoot: (dir: string) => boolean): string | undefined {
  let d = path.replace(/\/+$/, "");
  while (d.lastIndexOf("/") > 0) {
    d = d.slice(0, d.lastIndexOf("/"));
    if (isRoot(d)) return d;
  }
  return undefined;
}

/**
 * 아는 자리 목록(순수, 판정들이 같이 쓰는 한 곳): 내 자리 → 기기 자리 목록(세울 때 적어 주인을 안다) → 표시만 찾은 자리(주인 모름).
 * 같은 루트는 앞의 것이 이긴다: 표시만 찾은 자리도 목록에 있으면 주인을 안다
 */
export function knownPlaces(mine: readonly Place[], registry: readonly Place[], marked: readonly string[]): Place[] {
  const norm = (x: string) => x.replace(/\/+$/, "");
  const out: Place[] = [];
  for (const p of [...mine, ...registry, ...marked.map((root) => ({ root }))]) if (!out.some((q) => norm(q.root) === norm(p.root))) out.push(p);
  return out;
}

export type PlaceVerdict =
  | { kind: "outside" }
  | { kind: "own"; place: Place; loadRules: boolean; state: SessionState }
  | { kind: "foreign"; place: Place; reason: string };

/**
 * 고치기 직전: 자리 밖이면 아무것도 하지 않고, 남의 자리면 막고 요청을 알리고, 제 자리면 규칙을 한 번만 싣는다.
 * 처음 고친 자리가 세션 프로젝트를 확정한다(첫 일이 확정, 도식 8f): 프로젝트를 모르거나 주입만 된 세션도 그 뒤 다른 자리는 막힌다.
 * 확정은 일 시작과 같은 판정(startWorkVerdict)이다
 */
export function placeVerdict(state: SessionState, path: string, places: readonly Place[]): PlaceVerdict {
  const place = placeOf(path, places);
  if (!place) return { kind: "outside" };
  // 주인을 모르는 자리(세우지 않은 neuron 자리)는 내 자리로 짐작하지 않는다: 받은함을 모르니 그 프로젝트 세션이나 사람에게 맡긴다
  if (!place.project) return { kind: "foreign", place, reason: `${place.root}는 아직 세우지 않은 neuron 자리라 이 기기가 주인을 몰라요: 읽기만 해요. 바꿀 일은 그 프로젝트의 세션에 맡기거나 사람에게 알려요` };
  const project = state.project ?? place.project;
  if (place.project !== project) return { kind: "foreign", place, reason: `${place.root}는 ${place.project}의 자리라 읽기만 해요. 이 세션은 ${project}의 일을 해요. 바꿀 일은 ${place.project} 받은함에 일 자체를 요청해요(무엇·왜·끝난 기준·이 일의 링크)` };
  const started = state.fixed ? null : startWorkVerdict(state, project);
  const fixed = started?.kind === "ok" ? started.state : state;
  const loaded = fixed.loaded.includes(place.root);
  return { kind: "own", place, loadRules: !loaded, state: loaded ? fixed : { ...fixed, loaded: [...fixed.loaded, place.root] } };
}

/** 끝낼 때: 바뀐 경로 가운데 남의 자리에 남은 것이 있으면 막는다(자리마다 한 줄) */
export function endVerdict(state: SessionState, changed: readonly string[], places: readonly Place[]): { kind: "ok" } | { kind: "block"; reasons: string[] } {
  if (!state.project) return { kind: "ok" };
  const foreign = new Map<string, Place>();
  for (const c of changed) {
    const p = placeOf(c, places);
    if (p && p.project !== state.project) foreign.set(p.root, p);
  }
  if (!foreign.size) return { kind: "ok" };
  return { kind: "block", reasons: [...foreign.values()].map((p) => (p.project ? `${p.root}(${p.project})에 바뀐 것이 남았어요: 되돌리고 ${p.project} 받은함에 요청해요` : `${p.root}(주인을 모르는 neuron 자리)에 바뀐 것이 남았어요: 되돌리고 그 프로젝트의 세션에 맡기거나 사람에게 알려요`)) };
}

/** 훅 스크립트(의존성 없이 도는 .mjs)에 글로 옮겨 싣는 판정 함수들: 모두 스스로 완결된다(인자·내장·이 목록의 함수만 부른다) */
export const VERDICT_FUNCTIONS = [openedFolder, projectOriginNote, sessionConfigCandidates, injectedCandidates, envCandidates, openedState, folderCandidates, sessionStateName, pickProject, sessionContext, loadsHere, startWorkVerdict, placeOf, enclosingRoot, knownPlaces, placeVerdict, endVerdict] as const;
