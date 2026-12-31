/**
 * 서버 입구: 이미지 하나에 인자로 일을 고른다. 접속 주소는 DATABASE_URL 하나(누구로 접속하나는 주소가 정한다).
 * - migrate: 표 주인 주소로 마이그레이션을 돌리고 끝난다(배포마다 한 번 도는 Job)
 * - serve: 앱 역할(neuron_app) 주소로 HTTP 문을 연다(PORT, 기본 8080). SIGTERM이면 받은 요청을 마치고 닫는다.
 *   NEURON_AUD(이 서버의 받는 이름)가 있으면 전화망 확인표로도 부른다(걸음 2.5)
 *   NEURON_LOGIN_CLIENT·NEURON_PUBLIC_URL·NEURON_SESSION_SECRET이 모두 있으면 사람 로그인(「Emer로 로그인」, 걸음 5a)을 단다:
 *   client_id는 전화망에 등록한 이름(neuron-web·neuron-web-staging), 돌아올 주소는 <NEURON_PUBLIC_URL>/web/auth/callback, 비밀은 금고에서 {{vault:…}}로.
 *   셋 가운데 일부만 있으면 설정이 틀린 것이라 띄우지 않는다
 *   승인 단계의 기한은 시각이 와야 일어나는 일이라 30초마다 쓸기(sweep)가 기한 지난 제안이 있는 조직만 다시 판정한다
 *   메모리 수명도 시각으로 지나서 한 시간마다 수명 쓸기(lifecycleSweep)가 제안을 켠 조직에만 버리기 제안을 낸다(걸음 7b)
 *   NEURON_WATCHES·NEURON_WATCH_TOKEN이 있으면 지켜보는 문서가 바뀔 때 정한 주소를 부른다(쓰기 깨움, watch.ts). 없으면 부르지 않는다
 * - issue-key <조직> <열쇠 id>: 앱 역할 주소로 조직을 (없으면) 만들고 NEURON_KEY의 원문을 열쇠로 등록한다(해시만 저장, 화면엔 조직/열쇠 id만).
 *   원문은 금고가 만들어 {{vault:…}}로 넘긴다: 원문이 운영자 화면·기록에 남지 않게(파드 안에서 부른다. 가입 길이 생기기 전까지)
 * - serve는 그리기(POST /v1/renders, server/src/render.ts)도 단다: 이 꾸러미의 입구·조직 값으로 그린다
 * @intent principle:data.fail-loudly@1 principle:code.contain-failure@1
 */
import { assertionVerifier, fetchJwks, PHONE_ISSUER } from "./assertion";
import { fetchOrgReader } from "./emer-org";
import { fetchOwnsAgent, fetchOwnsAgents } from "./owner-check";
import { door } from "./door";
import { dbReadLines, dbReads } from "./db-reads";
import { httpServer, warmItems } from "./http";
import { fetchToken, fetchUserinfo, login } from "./login";
import { migrate } from "./migrate";
import { openPostgres } from "./postgres";
import { openRenderer } from "./render";
import { firstReceiptsIn } from "./bundle";
import { proxyHops, rateLimits } from "./rate";
import { fetchPost, watchesIn, writeWatch } from "./watch";

/** HTTP 연결 유휴 한도(ms): 앞의 문(ALB) 유휴 한도 300초(swdid-infra platform/door/class.yaml idle_timeout)보다 길게(아래 serve 주석) */
const KEEP_ALIVE_MS = 310_000;

/** 사람 로그인 설정(셋 다 있거나 셋 다 없거나) */
function loginOf(env: NodeJS.ProcessEnv) {
  const clientId = env.NEURON_LOGIN_CLIENT, pub = env.NEURON_PUBLIC_URL, secret = env.NEURON_SESSION_SECRET;
  if (!clientId && !pub && !secret) { console.log("neuron: 로그인 설정(NEURON_LOGIN_CLIENT·NEURON_PUBLIC_URL·NEURON_SESSION_SECRET)이 없어 사람 로그인은 달지 않아요"); return undefined; }
  if (!clientId || !pub || !secret) throw new Error("로그인 설정은 NEURON_LOGIN_CLIENT·NEURON_PUBLIC_URL·NEURON_SESSION_SECRET 셋이 모두 있어야 해요");
  return login({ clientId, redirectUri: `${pub.replace(/\/$/, "")}/web/auth/callback`, secret, jwks: fetchJwks(), exchange: fetchToken(), userinfo: fetchUserinfo() });
}

async function main(cmd: string | undefined, args: string[]): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없어요");
  if (cmd === "migrate") {
    const owner = openPostgres(url, { max: 1 });
    try {
      const from = performance.now(), ran = await migrate(owner);
      console.log(ran.length ? `neuron: 마이그레이션 ${ran.join(", ")} (${Math.round(performance.now() - from)}ms)` : "neuron: 돌릴 마이그레이션이 없어요");
    } finally {
      await owner.close();
    }
    return;
  }
  if (cmd === "serve") {
    // 앱 풀은 연결 20개: 10개일 때 한 파드에 몰린 원천 읽기(1초에 30여 건)가 풀 차례를 기다려 1초를 넘었다(12-21 18:33Z·19:37Z, 느림 67건 중 39건이 대기>0·씀 10).
    // DB 연결 상한(Postgres 기본 max_connections 100) 안에서 파드 둘이 겹쳐 떠도(배포 사이) 40+마이그레이션 1이다
    const reads = dbReads();
    const sql = openPostgres(url, { max: 20, reads });
    // 새 조직의 첫 받는 줄(NEURON_FIRST_RECEIPTS, JSON)은 배포 값: 모양이 틀리면 뜨지 않는다
    // Emer 조직(/org)은 전화망 발급자에 있다(조직 정본 걸음 4): 판정 때 주인을 읽는다
    // 쓰기 깨움: 부름마다 한 줄(event write_watch): `ship logs neuron --query 'event:=write_watch'`
    const watch = writeWatch(watchesIn(process.env.NEURON_WATCHES, process.env.NEURON_WATCH_TOKEN), fetchPost(process.env.NEURON_WATCH_TOKEN ?? ""), console.log);
    const emerUrl = process.env.NEURON_EMER_URL ?? PHONE_ISSUER;
    // 에이전트의 주인 확인이 답을 못 얻을 때마다 한 줄(event owner_unknown): `ship logs neuron --query 'event:=owner_unknown'`
    const ownerUnknown = (r: object) => console.log(JSON.stringify({ event: "owner_unknown", ...r }));
    const d = door(sql, { onWritten: watch.wrote, firstReceipts: firstReceiptsIn(process.env.NEURON_FIRST_RECEIPTS), emer: fetchOrgReader(emerUrl),
      ownsAgent: fetchOwnsAgent(emerUrl, ownerUnknown), ownsAgents: fetchOwnsAgents(emerUrl, ownerUnknown),
      // 사본 맞춤마다 한 줄(event emer_copy): 새 번호가 손 없이 첫 부르기에 구성원이 된 것을 `ship logs neuron --query 'event:=emer_copy'`로 본다
      onEmerCopied: (c) => console.log(JSON.stringify({ event: "emer_copy", ...c })),
      // 주인 표시로 막은 쓰기마다 한 줄(event owner_refused): `ship logs neuron --query 'event:=owner_refused'`로 하루 거절을 센다
      onOwnerRefused: (r) => console.log(JSON.stringify({ event: "owner_refused", ...r })) });
    // 받는 이름(NEURON_AUD: neuron·neuron-staging)이 있을 때만 전화망 확인표를 받는다. 없으면 열쇠만(그렇다고 알린다)
    const aud = process.env.NEURON_AUD;
    // 그리기(POST /v1/renders)를 달지 못하면 나머지 문은 그대로 열고 그리기만 501로 둔다(한 부분의 실패는 그 안에, principle:code.contain-failure)
    const render = await openRenderer().catch((e: unknown) => { console.error(`neuron: 그리기를 달지 못했어요(POST /v1/renders는 501): ${e instanceof Error ? e.message : String(e)}`); return undefined; });
    // 앞에 선 프록시 수(NEURON_PROXY_HOPS)를 알 때만 부른 주소로 센다. 모르면 주소 한도를 끄고 그렇다고 알린다
    const hops = proxyHops(process.env.NEURON_PROXY_HOPS);
    if (hops === null) console.log("neuron: NEURON_PROXY_HOPS가 없어 주소 한도는 세지 않아요(부르는 쪽 한도만)");
    // 데운 뒤에야 준비됨: 배포 직후 첫 부름이 짓기를 떠안지 않게. 데우기가 실패해도 받기는 연다(첫 부름이 늦을 뿐, principle:code.contain-failure)
    let warm = false;
    const server = httpServer(d, aud ? assertionVerifier({ aud, jwks: fetchJwks() }) : undefined, render, loginOf(process.env), { limits: rateLimits, hops }, console.log, () => warm, sql.load);
    if (!aud) console.log("neuron: NEURON_AUD가 없어 전화망 확인표는 받지 않아요(열쇠만)");
    // 문(ALB)은 유휴 연결을 300초까지 다시 쓴다. Node 기본(5초)으로 먼저 닫으면 문이 닫힌 연결에 요청을 실어 답 없이 끝난다(502·status 0).
    // 그래서 문보다 길게 열어 두고, 머리 기다림은 그보다 조금 길게 둔다(Node 문서의 순서)
    server.keepAliveTimeout = KEEP_ALIVE_MS;
    server.headersTimeout = KEEP_ALIVE_MS + 5_000;
    const port = Number(process.env.PORT ?? 8080);
    await new Promise<void>((ok) => server.listen(port, ok));
    console.log(`neuron: ${port}에서 받아요`);
    const w0 = performance.now();
    warmItems(d).then((n) => console.log(`neuron: 데웠어요(조직 ${n}개, ${Math.round(performance.now() - w0)}ms)`), (e: unknown) => console.error(`neuron: 데우지 못했어요(받기는 열어요): ${e instanceof Error ? e.message : String(e)}`)).finally(() => { warm = true; });
    const sweep = setInterval(() => { d.sweep().catch((e: unknown) => console.error(`neuron: 기한 쓸기 실패: ${e instanceof Error ? e.message : String(e)}`)); }, 30_000);
    // 수명 쓸기: 기한은 시각이 와야 지나는 일이라 시각으로 깨운다. 같은 기한에 두 번 내지 않아 몇 번 돌아도 같다
    const life = setInterval(() => { d.lifecycleSweep().catch((e: unknown) => console.error(`neuron: 수명 쓸기 실패: ${e instanceof Error ? e.message : String(e)}`)); }, 3_600_000);
    // DB에서 받은 양: 5분마다 질의별로(event db_read). 내려갈 때 남은 창도 남긴다
    let since = performance.now();
    const readsOut = () => { const now = performance.now(); for (const l of dbReadLines(reads, Math.round((now - since) / 1000))) console.log(l); since = now; };
    const readLog = setInterval(readsOut, 300_000);
    process.once("SIGTERM", () => { clearInterval(sweep); clearInterval(life); clearInterval(readLog); readsOut(); server.close(() => { void watch.flush().then(() => sql.close()).then(() => process.exit(0)); }); });
    return;
  }
  if (cmd === "issue-key") {
    const [org, id] = args;
    if (!org || !id) throw new Error("issue-key <조직> <열쇠 id> (원문은 NEURON_KEY)");
    const raw = process.env.NEURON_KEY;
    if (!raw) throw new Error("NEURON_KEY가 없어요: 금고가 만든 열쇠 원문을 {{vault:…}}로 넘겨요");
    const sql = openPostgres(url, { max: 1 });
    try {
      const d = door(sql);
      await d.createOrg(org);
      await d.issueKey({ org }, id, raw);
      console.log(`열쇠를 등록했어요: ${org}/${id}`);
    } finally {
      await sql.close();
    }
    return;
  }
  if (cmd === "set-plan") {
    const [org, plan] = args;
    if (!org || !plan) throw new Error("set-plan <조직> <플랜>(plans.json의 id)");
    const sql = openPostgres(url, { max: 1 });
    try {
      const r = await door(sql).setPlan(org, plan);
      if (!r.ok) throw new Error(r.reason);
      console.log(`플랜을 바꿨어요: ${org} → ${plan}`);
    } finally {
      await sql.close();
    }
    return;
  }
  throw new Error(`모르는 일이에요: ${cmd ?? "(없음)"} — migrate, serve, issue-key, set-plan`);
}

main(process.argv[2], process.argv.slice(3)).catch((e: unknown) => {
  console.error(`neuron: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
