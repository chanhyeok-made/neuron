/**
 * 계약: 조직 값의 모양(순수). 값은 담지 않는다: 꾸러미의 기본값(org.json)과 설치하는 쪽이 준 값(DNA_ORG, 저장소 .dna/org.json)이 같은 검사를 지난다.
 * 값을 고르는 곳(contracts/org.ts)과 가른 까닭: 문(틀의 입구 runCli, src/frame.ts)이 값을 고르기 전에 이 검사를 불러야 하는데, org.ts를 먼저 읽으면 그때 값이 굳는다(ESM은 모듈을 한 번만 읽는다).
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { DNA_PACKAGE } from "./dna-package";
import { PLACE_DIR } from "./place";

/** 설치하는 쪽이 조직 값을 주는 환경 변수: 파일 경로(지금 폴더 기준)나 JSON 글({로 시작) */
export const ORG_ENV = "DNA_ORG";
/** 서 있는 저장소의 조직 값(사본, 사본이 없으면 꾸러미 값)과 다른 DNA_ORG를 일부러 줄 때 함께 주는 환경 변수("1"): 셸에 남은 DNA_ORG가 남의 저장소 조직을 조용히 바꾸지 못하게 한다 */
export const ORG_CHANGE_ENV = "DNA_ORG_CHANGE";
/** 저장소에 dna가 만드는 조직 값 사본(DNA_ORG로 받은 값을 apply가 적는다): CI·세션이 환경 변수 없이 같은 조직을 읽는다 */
export const ORG_FILE = `${PLACE_DIR}/org.json`;
/** 문이 고른 조직 값을 org.ts에 넘기는 자리(전역 하나): 설치하는 쪽이 준 값(DNA_ORG·.dna/org.json). 비어 있으면 입구가 준 기본값(ORG_DEFAULT_SLOT)이다 */
export const ORG_SLOT = `${DNA_PACKAGE}.org`;
/**
 * 조립이 고른 조직 기본값(우리 층은 src/contracts/org.json)을 org.ts에 넘기는 자리(전역 하나). 틀은 기본값 파일을 가져오지 않는다.
 * 문(runCli)이 구현을 읽기 전에 ORG_SLOT과 함께 둔다. 비어 있을 때 org.ts를 읽으면 짐작하지 않고 멈춘다: 구현의 모듈이 조직 값을 읽으면 그때 값이 굳어,
 * 문이 고르기 전에 읽힌 org.ts는 준 값을 소리 없이 버린다(0.382.0~0.389.0의 문이 원천 표를 먼저 읽어 DNA_ORG·.dna/org.json을 버렸다, 대화 db1ba94f22412fb1663d)
 */
export const ORG_DEFAULT_SLOT = `${DNA_PACKAGE}.org-default`;
/** 문(runCli)이 조직 값을 고른 뒤 늘(값을 주지 않았어도) 켜는 자리: 명령(cli.ts)은 이것이 꺼져 있으면 돌지 않는다. 문을 건너뛰면 DNA_ORG·.dna/org.json을 읽지 않아 꾸러미 조직으로 조용히 돈다(2026-11-19 src/cli.ts를 바로 불러 꾸러미 조직의 원천에 시험 프로젝트를 세움) */
export const DOOR_SLOT = `${DNA_PACKAGE}.door`;
/**
 * 조직이 싣는 꾸러미 사본의 뿌리(입구가 문에 준다): 전역 사본(intents/ 메타·전역 원칙), 주인 지도의 기계 사본(intents/products.json), 스킬 선반(skills/).
 * 틀은 이 사본이 어느 조직 것인지 모른다. 비면 틀 꾸러미 자신의 폴더(사본을 함께 싣는 조직 꾸러미)
 */
export const COPIES_SLOT = `${DNA_PACKAGE}.copies`;
/** 조직이 싣는 사본의 폴더(사본 뿌리 기준): 이 아래만 사본 뿌리에서 읽고, 나머지(틀 코드·package.json)는 틀 꾸러미에서 읽는다 */
export const COPIES_DIRS = ["intents", "skills"] as const;
/** 문이 둔 꾸러미 사본의 뿌리(없으면 own: 틀 꾸러미 자신의 폴더) */
export const copiesRootOr = (own: string): string => ((globalThis as Record<symbol, unknown>)[Symbol.for(COPIES_SLOT)] as string | undefined) ?? own;
/** 문이 고른 조직 값과 그 값이 온 곳(사람이 읽는 글: "DNA_ORG(/path/org.json)", ".dna/org.json") */
export type OrgGiven = { value: Org; from: string };

/** dna 집의 전역 문서 하나: 원천 문서 id */
export type OrgDoc = { doc: string };

/** 조직의 Mac에 선 무거운 일 문의 자리(Org.macDesk) */
export type MacDesk = { dir: string; held: string };
export type Org = {
  /** 조직 이름(사람이 읽는 메모, 판정에 쓰지 않는다) */
  name: string;
  /**
   * dna 꾸러미를 받는 npm 레지스트리: 범위(@이름), 주소, 내려받는 호스트(주소와 다르면), 읽기 토큰 환경 변수, 그 토큰의 금고 항목.
   * 비울 수 있다(없는 칸): 레지스트리가 없는 조직은 받은 꾸러미 폴더(DNA_PACKAGE_DIR)로만 돈다. 저장소에 .npmrc 구간·꾸러미 걸기를 두지 않고,
   * 실행기는 레지스트리로 가지 않고 그 폴더를 달라며 멈추고, CI(ci)는 켤 수 없다(setup/modules/org orgGaps).
   * 남의 레지스트리 값을 예로 베껴 넣으면 저장소가 남의 주소를 가리켜 인증에서 막혔다(조정 대화 6480ba3499862d705631 차례 1의 16)
   * launch(비울 수 있다): 실행기가 받는 꾸러미 이름(범위 안의 온 이름)과 그 이름으로 처음 낸 판. 비우면 <범위>/<제품>을 받는다.
   * 조직 값을 실은 꾸러미를 제품 이름(공개로 낼 이름)과 다른 이름으로 받을 때 쓴다: 선언은 그대로 <범위>/<제품>을 가져오고, package.json이 그 이름을 이 꾸러미의 별칭으로 건다.
   * since보다 앞 판은 <범위>/<제품>으로만 나 있어 그 이름으로 받는다(pin.ts launchPackageOf)
   */
  registry?: { scope: string; url: string; downloadHost: string; tokenEnv: string; readVault: string; launch?: { name: string; since: string } };
  /** dna 꾸러미가 사는 GitHub 저장소(주인/이름): 판 태그·변경 내역. 판정에 쓰지 않는 메모라 비울 수 있다 */
  repo?: string;
  /**
   * 예전 새 판 받기(0.678.0에서 멈춤)의 GitHub App: 이름, App 번호, 미는 봇의 id, 키의 금고 항목, 비밀을 두는 GitHub 환경.
   * app·phone과 재기 칸은 핵심(원천·지시 글·검사) 밖의 기능이라 비울 수 있다(없는 칸): 비운 조직은 그 기능을 쓰지 않고, 그 기능을 켠 선언은 문에서 까닭을 알리며 멈춘다
   * (setup/modules/org orgGaps). 지어낸 값으로 채우지 않게 한다: 채운 값은 남의 App·전화망·재기 주소로 조용히 간다(조정 대화 fe13082b699a76347238 차례 11 "핵심만")
   */
  app?: { name: string; id: string; actor: number; keyVault: string; environment: string };
  /**
   * 조직이 고른 일하는 법 줄들(어느 도구에 무엇을 두나, 누가 PR을 합치나 같은 우리 조직의 선택): 지시 글 조직 조각의 맨 앞에 차례대로 한 줄씩 그대로 실린다(setup/modules/org).
   * 틀은 줄의 뜻을 모른다. 비우면 한 줄도 싣지 않는다(꾸러미 값으로 채우지 않는다). 조직이 고른 글을 싣는 칸은 이것 하나다:
   * 옛 칸 tools(도구 한 줄)를 합쳤다. 틀이 쓴 줄에 조직의 선택을 섞으면 다른 조직의 지시 글에도 실렸다(조정 대화 6480ba3499862d705631 차례 11)
   */
  ways?: readonly string[];
  /**
   * 조직이 꾸러미를 다시 굽지 않고 끼우는 하네스 모듈의 가리킴들(저장소 뿌리에서 푸는 ./·../ 상대 경로, 또는 저장소에 깐 꾸러미 이름). 비우면 조립의 하네스만 돈다.
   * 문(src/frame.ts openDoor)이 조립을 받은 뒤 모듈마다 가져와 모양·계약 판을 보고 조립의 하네스 표 뒤에 붙인다(모양은 src/harness-module.ts HarnessModule, 계약 글 docs/harness-adapter.md "바깥 하네스 모듈").
   * 절대 경로는 받지 않는다: 조직 값 사본(.dna/org.json)이 저장소를 따라 다른 기기로 간다(조정 대화 6480ba3499862d705631 차례 14·15)
   */
  harnesses?: readonly string[];
  /** 지시 글에 실리는 사람·역할: approver는 메타·전역 원칙 고침을 허락하는 사람, coordinator는 조정 번호의 연락처 이름 */
  people: { approver: string; coordinator: string };
  /**
   * 전화망: 받는 번호 목록의 주인(사람 번호), 그 열쇠의 금고 항목·Actions 비밀 이름, 제품 주인이 아닌데 받는 번호(번호 → 까닭).
   * 전화망 주소는 여기 두지 않는다: 주소의 정본은 전화기를 쓰는 실행 곳의 설정 하나다(클러스터는 인프라 주인의 shared.yaml PHONE_URL, 자리가 띄운 세션은 전화 구현의 주소 환경 변수,
   * 받는 번호 올리기는 그 Actions 변수). 사본을 두면 주소가 바뀔 때 어긋난 곳의 보내기가 소리 없이 끊긴다(전화 대화 10b18184015b6a4177df 차례 1)
   */
  phone?: { owner: string; receiversKeyVault: string; receiversKeySecret: string; services: Readonly<Record<string, string>> };
  /** 규칙 효과 재기를 보내는 곳(재기 싱크): 주소와 넣기만 되는 공개 키. 싱크에 보내는 길은 조립 지점이 고른다(src/our/metrics.ts) */
  metrics?: { host: string; key: string };
  /**
   * neuron(dna 다음 원천 서비스): 주소와 전화망 확인표의 받는 쪽 이름(aud). 자리는 서비스 열쇠 없이 자기 번호의 확인표로 든다(adapters/neuron-assertion).
   * 주소와 aud는 짝이라 한 칸에 둔다(주소만 바꾸면 확인표가 다른 곳에 맞아 막힌다). neuron이 없는 조직은 칸째 뺀다.
   * org는 이 조직의 neuron 조직 id다: 주면 모든 부름에 neuron-org 머리로 실어, 부르는 번호·열쇠가 그 조직의 것이 아니면 neuron이 막는다.
   * 다른 조직의 자리가 이 조직 값(꾸러미 기본값)으로 돌아도 그 조직의 집을 그리지 않고 분명히 실패한다(2026-12-22 회사 조직, 대화 16cac9ff149e48c89325)
   */
  neuron?: { url: string; aud: string; org?: string };
  /**
   * 세션을 띄우는 자리가 진짜 열쇠 대신 세션 env에 넣는 표의 모양(정규식 글, 통째로 맞는지 본다). 그 표는 자리의 창구를 거칠 때만 진짜 값이 되니,
   * 이 모양의 값은 바깥(저장소 Actions 비밀)으로 옮기지 않는다(setup/use-cases/secrets). 그런 자리가 없는 조직은 칸째 뺀다
   */
  standIn?: string;
  /**
   * 조직의 Mac에 선 무거운 일 문: 세션·러너·slot.sh가 한 줄에 서서 함께 도는 무거운 일의 수를 문이 정한다(손님은 setup/modules/runner의 slot.sh).
   * dir는 문의 폴더(그 안의 run/desk.sock에 잇고 keys/slot-<macOS 계정>의 열쇠로 묻는다), held는 이미 칸을 쥔 일 안이라는 환경 변수 이름. 문이 없는 조직은 칸째 뺀다
   */
  macDesk?: MacDesk;
  /**
   * dna 집(dna가 주인인 원천 문서): 메타, 전역 원칙, 제안함(집의 부분 하나, 원천 종류가 자기 모양으로 둘 수도 있다), dna 공간(키의 제안 쓰기를 보는 자리), dna 제보함, 제품 표, 프로젝트 목록.
   * calendar는 기본 원천 종류만 읽는 옛 칸이다: 있으면 제안함이 그 원천의 캘린더 안의 항목이다(domain/source-config의 제안함 표 기본 종류 줄이 가른다, 원천을 모르는 코드는 읽지 않는다).
   * source는 집이 선 원천의 선언(이식한 저장소 선언의 intent.source와 같은 모양, 종류마다의 해석기가 읽는다): 새 프로젝트와 `dna home new`가 이 원천에 서고,
   * 선언이 원천을 적지 않은 자리도 이 원천을 읽는다. 비우면 기본 원천의 지금 값이다(설계 9611e4f1 6차례 c)
   */
  home: {
    /** 메타·전역 원칙·제품 표의 주인 프로젝트(목록의 이름) 하나: 선언 없는 자리가 이 값으로 고칠 전역 문서와 꾸러미 사본을 안다. 조직 규칙의 주인은 rules[].owner가 따로 정한다. 없으면 선언(intent.owns·products)만 본다 */
    owner?: string;
    meta: OrgDoc;
    principles: readonly ({ topic: string } & OrgDoc)[];
    /**
     * 조직이 선택한 운영 규칙 원천. 없으면 조직 규칙을 추가하지 않는다. 메타·전역 원칙과 달리 조직 밖으로 일반화하지 않는다.
     * owner는 그 원천을 고치는 프로젝트(선언의 project.name) 하나: 주인을 조직 값 한 곳이 정해, 소비 저장소가 owns에 적어 스스로 주인이 되지 못한다
     */
    rules?: readonly ({ topic: string; owner: string } & OrgDoc)[];
    proposals: string;
    calendar?: string;
    source?: Readonly<Record<string, unknown>>;
    /**
     * 넣기 자리(제안함·제보함)가 선언의 원천이 아니라 정본(neuron)에만 있다: 원천 키 모양과 키 요청 몸이 그 넣기를 바라지 않는다.
     * 그 원천엔 그 자리가 없거나 허락 계정이 줄 수 없어, 바라면 아무도 키를 다시 받지 못한다
     */
    addsInStore?: true;
    space: string;
    feedback: string;
    products: string;
    projects: string;
  };
};

const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const compiles = (re: string) => { try { new RegExp(re); return true; } catch { return false; } };
const texts = (x: unknown) => Array.isArray(x) && x.every(isText);
/** 하네스 모듈 가리킴 모양(순수): ./·../ 상대 경로이거나 꾸러미 이름(@범위/이름, 이름, 그 아래 길). 절대 경로·URL은 아니다 */
export const isModulePointer = (x: string): boolean => /^\.\.?\//.test(x) || /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/[\w.-]+)*$/i.test(x) && !x.includes(":");

/** 재기 칸의 옛 이름(0.383.0 앞). 이 이름만 준 값은 metricsOfGiven이 metrics로 옮겨 읽는다 */
// @until 2026-12-31 옛 칸 이름 받기를 걷는다(OLD_METRICS·metricsOfGiven)
const OLD_METRICS = "tracer";
/** 들어오는 경계에서 옛 재기 칸 이름을 새 이름으로 옮긴다(순수): 모양 검사를 지난 값만 받는다 */
export function metricsOfGiven(x: Record<string, unknown>): Record<string, unknown> {
  if (x[OLD_METRICS] === undefined) return x;
  const { [OLD_METRICS]: old, ...rest } = x;
  return { ...rest, metrics: old };
}

/** 일하는 법 칸의 옛 이름(0.400.0 앞, 한 줄 글). 이 이름만 준 값은 waysOfGiven이 한 줄짜리 ways로 옮겨 읽는다 */
// @until 2027-01-31 옛 칸 이름 받기를 걷는다(OLD_WAYS·waysOfGiven)
const OLD_WAYS = "tools";
/** 들어오는 경계에서 옛 일하는 법 칸(한 줄)을 새 칸(줄들)으로 옮긴다(순수): 모양 검사를 지난 값만 받는다 */
export function waysOfGiven(x: Record<string, unknown>): Record<string, unknown> {
  if (x[OLD_WAYS] === undefined) return x;
  const { [OLD_WAYS]: old, ...rest } = x;
  return { ...rest, ways: [old] };
}

/**
 * 초안 조직 값: 집(home)을 아직 세우지 않은 조직의 값. home 칸이 없고, 집을 세울 neuron 조직(neuron.url·aud·org)이 있다.
 * 문은 초안으로는 home new만 연다(그 조직의 neuron에 집을 세워 답의 home을 얻는다). 다른 칸은 조직 값과 같은 모양이다
 */
export type OrgDraft = Omit<Org, "home" | "neuron"> & { neuron: { url: string; aud: string; org: string } };
/** 초안 조직 값인가: home 칸이 없고 neuron 칸이 있는 객체(모양은 orgDraftProblems가 본다) */
export const isOrgDraft = (x: unknown): boolean => isObj(x) && x.home === undefined && x.neuron !== undefined;
/** 초안 조직 값의 모양 검사(순수): home 말고는 조직 값과 같은 검사, neuron.org는 꼭 있어야 한다(없으면 어느 조직에 세울지 모른다) */
export function orgDraftProblems(x: unknown): string[] {
  if (!isOrgDraft(x)) return ["초안 조직 값은 home 칸이 없고 neuron 칸이 있어야 해요"];
  const bad = orgProblems(x).filter((p) => !p.startsWith("home"));
  if (!isText(((x as { neuron?: { org?: unknown } }).neuron ?? {}).org)) bad.push("neuron.org가 없어요: 집을 세울 neuron 조직 id(GET /v1/me의 org.id)를 줘요");
  return bad;
}

/** 조직 값의 모양 검사(순수): 틀린 칸마다 한 줄. 비면 맞다 */
export function orgProblems(x: unknown): string[] {
  if (!isObj(x)) return ["조직 값이 객체가 아니에요"];
  const out: string[] = [];
  const need = (path: string, ok: boolean) => { if (!ok) out.push(`${path}가 없거나 모양이 틀렸어요`); };
  const r = x.registry, a = x.app, p = x.people, ph = x.phone, h = x.home;
  need("name", isText(x.name));
  need("registry", r === undefined || isObj(r) && isText(r.scope) && r.scope.startsWith("@") && isText(r.url) && /^https?:\/\//.test(r.url) && isText(r.downloadHost) && isText(r.tokenEnv) && isText(r.readVault)
    && (r.launch === undefined || isObj(r.launch) && isText(r.launch.name) && r.launch.name.startsWith(`${r.scope}/`) && isText(r.launch.since) && /^\d+\.\d+\.\d+$/.test(r.launch.since)));
  need("repo", x.repo === undefined || isText(x.repo) && /^[^/\s]+\/[^/\s]+$/.test(x.repo));
  need("app", a === undefined || isObj(a) && isText(a.name) && isText(a.id) && Number.isInteger(a.actor) && isText(a.keyVault) && isText(a.environment));
  need("ways", x.ways === undefined || texts(x.ways));
  need("harnesses", x.harnesses === undefined || texts(x.harnesses) && (x.harnesses as string[]).every(isModulePointer));
  // @until 2027-01-31 옛 칸 이름(OLD_WAYS) 받기를 걷는다: 설치하는 쪽이 준 값(DNA_ORG·.dna/org.json 사본)에 옛 이름이 남았을 수 있어 그때까지 한 줄짜리 ways로 받는다(waysOfGiven)
  need(OLD_WAYS, x[OLD_WAYS] === undefined || isText(x[OLD_WAYS]));
  if (x.ways !== undefined && x[OLD_WAYS] !== undefined) out.push(`ways와 옛 칸 ${OLD_WAYS}가 같이 있어요: 하나(ways)만 둬요`);
  need("people", isObj(p) && isText(p.approver) && isText(p.coordinator));
  need("phone", ph === undefined || isObj(ph) && isText(ph.owner) && /^[0-9a-f]{16}$/.test(ph.owner) && isText(ph.receiversKeyVault) && isText(ph.receiversKeySecret) && isObj(ph.services) && Object.values(ph.services).every(isText));
  // @until 2027-01-31 옛 조직 값의 phone.url 알림 걷기(그때까지 남은 사본이 없으면): 걷은 칸을 조용히 두면 다시 읽는 코드가 생기거나 사람이 정본으로 안다
  if (isObj(ph) && "url" in ph) out.push("phone.url은 걷은 칸이에요: 전화망 주소는 조직 값에 두지 않고 전화기를 쓰는 실행 곳의 설정(전화 구현의 주소 환경 변수)에서 받아요. 조직 값에서 그 칸을 빼요");
  // 두 값은 만든 셸 스크립트에 그대로 실린다: 셸이 다르게 읽을 글자를 받지 않는다
  const md = x.macDesk;
  need("macDesk", md === undefined || isObj(md) && isText(md.dir) && /^\/[\w .\/-]+$/.test(md.dir) && isText(md.held) && /^[A-Z][A-Z0-9_]*$/.test(md.held));
  need("standIn", x.standIn === undefined || isText(x.standIn) && compiles(x.standIn));
  const sink = (t: unknown) => t === undefined || isObj(t) && isText(t.host) && /^https?:\/\//.test(t.host) && isText(t.key);
  need("metrics", sink(x.metrics));
  const n = x.neuron;
  need("neuron", n === undefined || isObj(n) && isText(n.url) && /^https?:\/\//.test(n.url) && isText(n.aud) && (n.org === undefined || isText(n.org)));
  // @until 2026-12-31 옛 칸 이름(OLD_METRICS) 받기를 걷는다: 설치하는 쪽이 준 값(DNA_ORG·.dna/org.json 사본)에 옛 이름이 남았을 수 있어 그때까지 같은 뜻으로 받는다(metricsOfGiven)
  need(OLD_METRICS, sink(x[OLD_METRICS]));
  if (x.metrics !== undefined && x[OLD_METRICS] !== undefined) out.push(`metrics와 옛 칸 ${OLD_METRICS}가 같이 있어요: 하나(metrics)만 둬요`);
  const doc = (d: unknown) => isObj(d) && isText(d.doc);
  if (isObj(h)) {
    const rulesOk = h.rules === undefined || Array.isArray(h.rules) && h.rules.every((g) => doc(g) && isText((g as { topic?: unknown }).topic) && /^[a-z0-9-]+$/.test((g as { topic: string }).topic) && isText((g as { owner?: unknown }).owner));
    need("home.rules", rulesOk);
    if (rulesOk && Array.isArray(h.rules) && h.rules.length) {
      const known = [{ topic: "meta", ...(isObj(h.meta) ? h.meta : {}) }, ...(Array.isArray(h.principles) ? h.principles : [])].filter(isObj);
      for (const rule of h.rules as ({ topic: string } & OrgDoc)[]) {
        if (known.some((g) => g.topic === rule.topic || g.doc === rule.doc)) out.push(`home.rules ${rule.topic}: 조직 원천의 주제나 문서가 겹쳐요`);
        known.push(rule);
      }
    }
  }
  need("home", isObj(h) && (h.owner === undefined || isText(h.owner)) && doc(h.meta) && Array.isArray(h.principles) && h.principles.every((g) => doc(g) && isText((g as { topic?: unknown }).topic)) && isText(h.proposals) && (h.calendar === undefined || isText(h.calendar)) && (h.source === undefined || isObj(h.source)) && (h.addsInStore === undefined || h.addsInStore === true) && isText(h.space) && isText(h.feedback) && isText(h.products) && isText(h.projects));
  return out;
}

