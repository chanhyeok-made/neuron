/**
 * 계약: 주인 지도를 전화망에 올린다(순수, 판정만). 제품 표(intents/products.json)에 오른 주인 번호를 사람 번호의 "누구에게서든 받는 번호" 목록으로
 * `PUT {전화망}/n/{사람 번호}/receivers {agents}`에 통째로 올린다. 전화망은 제품 표 모양을 모르고 번호 목록만 받는다.
 * 결정: 지도에 오른 제품 주인 에이전트는 같은 주인의 어느 에이전트에게서든 글을 받는다(조정, 전화 대화 c32738379e1660fca644 차례 1).
 * 계약 모양: 전화망 2026-11-14 전화 대화 c520b8f583e3434567c3 차례 1·3·9·11(전화망 저장소 #690·#696).
 * 열쇠: 그 사람 번호의 receivers 길(GET·PUT)만 되는 "받는 번호 열쇠". 원본은 금고 keyVault, Actions 사본은 환경 environment의 keySecret(receiversConfigOf)(대화 11cf1deed7dc3d378922).
 * 사람이 허락 카드를 눌러 neuron 제품의 번호가 그 해시를 들였고, claim의 답 owner가 receiversConfigOf의 owner다(2026-11-14T13:21Z).
 * 표의 주인 가운데 사람 번호 자신(예: "사람만 할 일")은 빼고 올린다: 목록은 그 사람이 맡긴 에이전트 번호만 받는다(그 밖은 ignored로 돌아와 빨강이 된다).
 * 제품 주인이 아니어도 누구에게서든 물음을 받아야 하는 번호(판정만 하는 번호, 받기만 하는 서비스 번호 등)는 services(receiversConfigOf)에 적어 함께 올린다.
 * 이것이 "받기만 하는 서비스 번호"의 선언 한 곳이다(값은 조직 값 org.json phone.services): 새 서비스 번호는 거기 한 줄로 더하고, 사람이 앱에서 짝을 잇지 않는다("go", 전화 대화 3a2deeb1d42ab8b41249 차례 122). 제품 표의 주인 칸에 넣지 않는다:
 * 주인 칸은 "그 제품을 물어볼 번호"라 판정하는 번호를 넣으면 뜻이 섞인다(principle:data.one-meaning). 목록을 통째로 올리니 여기 없는 번호는 매일 빠진다.
 * @intent concept:product@2 principle:data.one-meaning@1 principle:meta.one-source@3 principle:data.fail-loudly@1 principle:code.decisive-checks@1
 */
import type { Org, ProductsJson } from "./frame";

/**
 * 전화망 주소를 받는 실행 곳의 설정(환경 변수 이름). 주소는 조직 값·코드에 두지 않는다: 정본은 실행 곳의 설정 하나다(기본값 없음).
 * 자리가 띄운 세션은 자리가 같은 이름으로 넣고, receivers 워크플로는 Actions 변수 MB_URL(넣는 것은 인프라 주인)을 같은 이름으로 넘긴다(전화 대화 10b18184015b6a4177df 차례 1)
 */
export const PHONE_URL_ENV = "MB_URL";

/** 올리는 길의 사실(비밀 아님). 열쇠 값과 전화망 주소는 여기 두지 않는다(주소는 PHONE_URL_ENV) */
export type Receivers = {
  /** 목록의 주인(조직의 사람 번호): receivers-key claim의 답 owner */
  readonly owner: string;
  /** 열쇠 원본(금고 항목, 인프라 주인 묶음) */
  readonly keyVault: string;
  /** 열쇠의 Actions 사본(비밀 이름)과 그 환경(기본 가지만 받는다, App 환경과 같다. App이 없는 조직이면 null) */
  readonly keySecret: string;
  readonly environment: string | null;
  /** 제품 주인이 아닌데 누구에게서든 받는 번호: 번호 → 무엇이고 누가 왜 부탁했나(정본은 조직 값 phone.services) */
  readonly services: Readonly<Record<string, string>>;
};

/**
 * 이 조직의 올리는 길(조직 값에서). 조직 값에 phone이 없으면 null: 전화망을 쓰지 않는 조직은 올릴 곳이 없다(올리는 스크립트가 까닭을 알리며 멈춘다).
 * 조직 값은 받아서 쓴다(문을 연 뒤의 값, 틀의 문 orgNow): 0.390.0부터 조직 값은 문이 고른 뒤에야 읽혀, 모듈이 읽힐 때 굳히던 옛 값(RECEIVERS)은 스크립트를 멈췄다
 */
export const receiversConfigOf = (org: Pick<Org, "phone" | "app">): Receivers | null =>
  org.phone
    ? { owner: org.phone.owner, keyVault: org.phone.receiversKeyVault, keySecret: org.phone.receiversKeySecret, environment: org.app?.environment ?? null, services: org.phone.services }
    : null;
/** 올리는 길이 없을 때(receiversConfigOf가 null) 알리는 글 */
export const NO_PHONE = "조직 값에 phone(전화망)이 없어요: 받는 번호 목록을 올릴 곳이 없어요";

const NUMBER = /^[0-9a-f]{16}$/;

/**
 * 표 + 받는 번호 → 올릴 번호 목록(순수). 제품 주인 번호와 services의 번호를 겹치지 않게 모으고 사람 번호 자신은 뺀다.
 * 번호 모양이 틀렸거나 제품 주인 번호가 0개면(표를 못 읽은 것) 보내지 않고 까닭을 돌려준다
 */
export function receiversOf(table: ProductsJson, owner: string, services: Readonly<Record<string, string>>): { ok: true; agents: string[] } | { ok: false; error: string } {
  const bad = table.products.filter((p) => !NUMBER.test(p.owner));
  if (bad.length) return { ok: false, error: `주인 번호가 16자리 번호가 아닌 제품이 있어요: ${bad.map((p) => `${p.name}(${p.owner || "없음"})`).join(", ")}` };
  const badService = Object.keys(services).filter((n) => !NUMBER.test(n) || n === owner);
  if (badService.length) return { ok: false, error: `받는 번호(services)에 16자리 번호가 아니거나 사람 번호 자신인 것이 있어요: ${badService.join(", ")}` };
  const owners = table.products.map((p) => p.owner).filter((n) => n !== owner);
  if (!owners.length) return { ok: false, error: "올릴 제품 주인 번호가 0개예요: 표를 못 읽었거나 비었어요. 받는 번호만으로는 보내지 않아요" };
  const agents = [...new Set([...owners, ...Object.keys(services)])].sort();
  return { ok: true, agents };
}

/**
 * 실행 곳의 설정 → 전화망 주소(순수, 들어오는 경계에서 한 번 본다). 없거나 http(s) 주소가 아니면 다른 주소를 짐작하지 않고 까닭을 돌려준다.
 * 끝의 /는 떼서 돌려준다(길을 붙일 때 //가 되지 않게)
 */
export function phoneUrlOf(env: Readonly<Record<string, string | undefined>>): { ok: true; url: string } | { ok: false; error: string } {
  const v = env[PHONE_URL_ENV];
  if (!v) return { ok: false, error: `전화망 주소(${PHONE_URL_ENV})가 없어요: 이 실행 곳의 설정에 넣어요(receivers 워크플로는 Actions 변수 ${PHONE_URL_ENV}, 넣는 것은 인프라 주인). 다른 주소를 짐작하지 않아요` };
  if (v !== v.trim() || !/^https?:\/\/[^\s/]+(\/\S*)?$/.test(v)) return { ok: false, error: `전화망 주소(${PHONE_URL_ENV})가 http(s) 주소 모양이 아니에요: ${JSON.stringify(v)}` };
  return { ok: true, url: v.replace(/\/+$/, "") };
}

/** 열쇠 값이 그대로 Bearer로 쓸 수 있나(순수): 빈칸·줄바꿈이 붙으면 해시가 달라져 401이 되니 미리 까닭을 밝힌다 */
export function receiversKeyProblem(key: string | undefined, r: Receivers): string | null {
  if (!key) return `열쇠(${r.keySecret})가 없어요: ${r.environment ? `환경 ${r.environment}의 비밀` : "Actions 비밀"}을 봐요(원본은 금고 ${r.keyVault}, 넣는 것은 인프라 주인)`;
  if (key !== key.trim() || /\s/.test(key)) return `열쇠(${r.keySecret}) 값에 빈칸이나 줄바꿈이 있어요: 해시가 달라져요. 인프라 주인에게 사본을 다시 넣어 달라고 해요`;
  return null;
}

/** PUT 답 판정(순수): 2xx이고 ignored가 비어야 초록. 못 받은 번호가 하나라도 있으면 그 주인이 글을 못 받으니 빨강 */
export function receiversVerdict(status: number, body: unknown): { ok: boolean; message: string } {
  const b = (body ?? {}) as { agents?: unknown; changed?: unknown; ignored?: unknown; error?: unknown };
  if (status < 200 || status >= 300) return { ok: false, message: `전화망이 ${status}로 받지 않았어요: ${typeof b.error === "string" ? b.error : JSON.stringify(body)}` };
  const ignored = Array.isArray(b.ignored) ? (b.ignored as { number?: string; reason?: string }[]) : null;
  if (!Array.isArray(b.agents) || ignored === null || typeof b.changed !== "boolean") return { ok: false, message: `전화망 답의 모양이 계약과 달라요: ${JSON.stringify(body)}` };
  if (ignored.length) return { ok: false, message: `전화망이 받지 않은 번호가 있어요(그 주인은 글을 못 받아요): ${ignored.map((i) => `${i.number}(${i.reason})`).join(", ")}` };
  return { ok: true, message: `받는 번호 ${b.agents.length}개를 ${b.changed ? "올렸어요" : "그대로 두었어요(같은 목록)"}` };
}
