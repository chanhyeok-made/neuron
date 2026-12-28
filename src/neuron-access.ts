/**
 * neuron에 드는 길(조직 값의 neuron 칸을 받아서): 조직 값(contracts/org)을 가져오지 않는다. 문이 조직 값을 고른 명령은 app.ts가 ORG.neuron으로 부르고,
 * 집(home)이 아직 없는 초안 조직 값의 home new(frame.ts runDraft)는 초안의 neuron으로 부른다: 같은 길 하나(principle:code.one-implementation)
 * @intent rule:neuron.key-no-fallback@1 principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:code.one-implementation@1
 */
import { assembly } from "./assembly";
import type { Org } from "./contracts/org-shape";
import { sha256Hex } from "./setup/adapters/key-space";
import { assertionBearer } from "./setup/adapters/neuron-assertion";
import { bearerOfOrg, type NeuronBearer } from "./setup/adapters/neuron-source";
import { partStore } from "./setup/adapters/part-store";
import { storeAdmin, storePartWrites } from "./setup/adapters/store-setup";
import { NEURON_KEY_ENV } from "./setup/domain/neuron-draw";
import { neuronSend } from "./source/adapters/neuron-wire";
import { type StoreAt, storeSource, type StoreSend } from "./source/adapters/store-source";
import { ONCE_SCOPE } from "./setup/domain/source-snapshot";
import type { SourcePrimary } from "./source-access";

type Env = Readonly<Record<string, string | undefined>>;
type NeuronOrg = Org["neuron"];

/** neuron 자리 짓기의 안내: neuron은 원천 키가 없고 번호의 확인표(전화망 열쇠)로 닿는다 */
export const NEURON_ADMIN_GUIDE = {
  renew: "neuron은 원천 키가 없어 늘릴 키가 없어요: 확인표는 자리가 기한 전에 새로 받아요",
  newKey: "neuron은 원천 키를 만들지 않아요: 이 번호의 확인표가 neuron 쓰기(aud)를 받았는지 자리 주인에게 확인해요.",
} as const;

/**
 * neuron에 드는 길(걸음 2 새 그리기 나란히): 주소와 Bearer 길을 고른다. 고르는 것은 사람이 준 것 하나뿐이고 실패하면 다른 길로 돌아가지 않는다(rule:neuron.key-no-fallback).
 * - 기본: 이 자리 번호의 전화망 확인표(받는 곳·열쇠 이름은 조립의 전화기 assembly().phone.env, 받는 쪽은 조직 값 neuron.aud). neuron이 번호를 구성원으로 읽어 기록이 자리마다 남는다
 * - keyEnv를 주면(--key-env): 그 환경 변수의 서비스 열쇠. 주소는 NEURON_SERVICE_URL이 있으면 그것(로컬 서버 시험), 없으면 조직 값 neuron.url
 * 없으면 무엇이 없는지 글로(짐작해 비우지 않는다)
 * @intent rule:neuron.key-no-fallback@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
export function neuronAccessOf(n: NeuronOrg, env: Env, scope: "read" | "write", keyEnv?: string): { url: string; bearer: NeuronBearer } | { error: string } {
  if (keyEnv) {
    const url = env.NEURON_SERVICE_URL ?? n?.url, key = env[keyEnv];
    if (!url) return { error: "NEURON_SERVICE_URL도 조직 값 neuron.url도 없어요" };
    if (!key) return { error: `${keyEnv}가 없어요` };
    // 주소를 바꾼 시험 서버(NEURON_SERVICE_URL)에는 조직 값의 neuron 조직이 뜻이 없어 싣지 않는다
    return { url, bearer: bearerOfOrg(async () => key, env.NEURON_SERVICE_URL ? undefined : n?.org) };
  }
  if (!n) return { error: "조직 값에 neuron(주소·aud)이 없어요: 조직 값에 neuron 칸을 줘요(docs/README.md)" };
  const names = assembly().phone.env, url = env[names.assertionUrl], key = env[names.assertionKey];
  // 확인표 없는 문(CI·사람 손)은 서비스 열쇠 NEURON_KEY로 든다(확인표가 있으면 늘 확인표: 실패해도 열쇠로 돌아가지 않는다)
  if ((!url || !key) && env[NEURON_KEY_ENV]) return neuronAccessOf(n, env, scope, NEURON_KEY_ENV);
  if (!url || !key) return { error: `${names.assertionUrl}·${names.assertionKey}도 ${NEURON_KEY_ENV}도 없어요: 자리는 전화망 확인표 열쇠를 세션에 줘요(자리 주인에게 neuron aud 허락을 부탁해요), CI·손은 neuron 읽기 열쇠를 ${NEURON_KEY_ENV}로 줘요` };
  return { url: n.url, bearer: bearerOfOrg(assertionBearer({ url, key, aud: n.aud, scope }), n.org) };
}

/** neuron 원천 길에 닿는 곳(원천 포트·프로젝트 DB 부분 쓰기가 같이 쓴다): Bearer는 부를 때마다 받는다(확인표는 기한 전에 새로) */
export function neuronStoreAtOf(n: NeuronOrg, env: Env, why?: string, keyEnv?: string): StoreAt | { error: string } {
  const a = neuronAccessOf(n, env, "write", keyEnv);
  if ("error" in a) return a;
  const send: StoreSend = async (at, call, waitMs) => neuronSend({ ...at, key: await a.bearer(), conf: { ...at.conf, ...(a.bearer.org ? { org: a.bearer.org } : {}) } }, call, waitMs);
  return { send, at: { where: a.url, conf: why ? { why } : {} }, waitMs: 0, name: "neuron 원천" };
}

/**
 * neuron 사본 자리를 가르는 이름: 같은 이름이면 neuron이 보이는 것이 같다.
 * - 번호가 있으면 번호(확인표와 그 창구 열쇠는 띄울 때마다 새것이라 가르는 데 쓰지 않는다)
 * - 번호 없이 창구 열쇠만 있으면 그 열쇠로 가르되 이번 띄우기에만 쓴다(ONCE_SCOPE): 다음 띄우기는 이 자리를 다시 찾을 수 없다
 * - 서비스 열쇠(NEURON_KEY)면 그 열쇠의 해시
 * @intent rule:neuron.key-no-fallback@1 principle:code.one-implementation@1
 */
export function neuronScopeOf(env: Env): string {
  const names = assembly().phone.env, number = env[names.number], seat = env[names.assertionKey], service = env[NEURON_KEY_ENV];
  if (number) return `number:${number}`;
  if (seat) return ONCE_SCOPE + seat;
  return service ? `key:${sha256Hex(service).slice(0, 16)}` : "";
}

/** 원천 정본 neuron(문이 명령마다 한 번 정한다): 원천 포트·프로젝트 DB·자리 짓기가 모두 이 neuron 길이다 */
export function neuronPrimaryOf(n: NeuronOrg, env: Env, why: string): { primary: SourcePrimary } | { error: string } {
  const at = neuronStoreAtOf(n, env, why);
  if ("error" in at) return at;
  return {
    primary: {
      source: storeSource(at),
      store: (home, read) => partStore({ home }, storePartWrites(at), read),
      // 자리 짓기도 같은 길(키 걷기 3-3): 원천 키를 만들지 않으니, 막히면 키 대신 이 번호의 확인표 허락을 고친다
      admin: storeAdmin(at, NEURON_ADMIN_GUIDE),
      origin: at.at.where,
      scope: neuronScopeOf(env),
    },
  };
}
