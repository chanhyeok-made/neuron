/**
 * neuron 웹 화면 질 재기(설계 ikie d8970434 "장치로 재는 것"): PGlite 서버에 시험 데이터를 넣고 헤드리스 Chrome으로 /web을 그려
 * 쪽마다 PC·휴대폰 폭, 밝은·어두운 판 사진을 찍고, 딱 갈리는 점검(넘침·44px·키보드 포커스·h1·label·th scope·상태 셋·토큰 밖 색)을 돌린다.
 * 하나라도 어긋나면 1로 끝난다. 보기 좋음·정보 구조는 사진으로 사람이 본다(brander 비평·조정).
 *   npx tsx server/scripts/web-shots.ts <사진 폴더> [Chrome 경로]
 * Chrome은 DevTools 프로토콜(Node 내장 WebSocket)로 몬다: 꾸러미를 더하지 않는다
 * @intent principle:code.decisive-checks@1
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENGINES } from "../scenarios/engines";
import { door } from "../src/door";
import { httpServer } from "../src/http";
import { login } from "../src/login";
import { migrate } from "../src/migrate";
import { openRenderer } from "../src/render";

const OUT = process.argv[2];
if (!OUT) throw new Error("사진 폴더를 주세요: npx tsx server/scripts/web-shots.ts <사진 폴더> [Chrome 경로]");
const CHROME = process.argv[3] ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(OUT, { recursive: true });

// 1. 서버와 시험 데이터: 조직 둘(데이터 있음·빈 조직)
// 운영처럼 입구를 먼저 연다: 원천 의도 고치기의 판정이 조직 값(전역 원칙·허락하는 사람)을 읽는다
await openRenderer();
const engine = ENGINES.find((e) => e.name === "pglite")!;
const p = await engine.open();
await migrate(p.owner);
const d = door(await p.app());
await d.createOrg("demo");
await d.createOrg("empty");
const KEY = await d.issueKey({ org: "demo" }, "web");
const EMPTY_KEY = await d.issueKey({ org: "empty" }, "web");
// 로그인한 사람이 막 만든 빈 조직(걸음 5f 첫 길): 주인 계정의 열쇠로 그 사람처럼 본다
const founded = await d.foundOrg("00000000000000aa", "새 회사");
if (!founded.ok) throw new Error(`빈 조직을 만들지 못했어요: ${founded.reason}`);
const FOUNDER_KEY = await d.issueKey({ org: founded.org, who: "owner" }, "web-owner");
// 사람 쪽(걸음 5b): 다른 빈 조직에 받은 초대 하나(구성원이 됨)·열린 초대 하나·거둔 초대 하나
const team = await d.foundOrg("00000000000000bb", "초대 해 본 팀");
if (!team.ok) throw new Error(`조직을 만들지 못했어요: ${team.reason}`);
const teamOwner = { org: team.org, who: "owner" };
const TEAM_KEY = await d.issueKey(teamOwner, "web-team");
const took = await d.invite(teamOwner, "minji", "edit");
const left = await d.invite(teamOwner, "jun", "read");
const dropped = await d.invite(teamOwner, "sora", "admin");
if (!took.ok || !left.ok || !dropped.ok) throw new Error("초대를 만들지 못했어요");
if (!(await d.acceptInvite("00000000000000cc", took.token)).ok || !(await d.revokeInvite(teamOwner, dropped.invite.id)).ok) throw new Error("초대를 받거나 거두지 못했어요");
const INVITE_TOKEN = left.token;
// 에이전트(걸음 5g): 웹으로 이은 에이전트 하나, 첫 열쇠는 끊고 새 열쇠 하나
const bot = await d.addAgent(teamOwner, "review-bot", "edit");
if (!bot.ok || !(await d.revokeKey(teamOwner, bot.keyId)).ok || !(await d.memberKey(teamOwner, "review-bot")).ok) throw new Error("에이전트를 잇거나 열쇠를 끊지 못했어요");
// 제안(걸음 5c): 같은 팀에 관리 에이전트를 잇고, 에이전트가 낸 고치기(주인 차례)·주인이 낸 더하기(에이전트 차례)를 둔다
const keeper = await d.addAgent(teamOwner, "keeper", "admin");
if (!keeper.ok) throw new Error("관리 에이전트를 잇지 못했어요");
await d.putItem(teamOwner, { id: "rule:team.review", kind: "rule", line: "합치기 전에 한 사람이 본다", body: { why: "혼자 본 것은 놓쳐요", at: "2026-12-01" } }, "web-shots");
// 원천에 든 의도(바로 고치기): 같은 자리에 바뀐 기록이 있는 규칙 문서와 그 행 하나
for (const [id, rowKind] of [["d1aaaaaaaaaaaaaaaa", "intent"], ["d2aaaaaaaaaaaaaaaa", "change"]] as const) await d.putItem(teamOwner, { id, kind: "doc", line: rowKind === "intent" ? "팀 규칙" : "바뀐 기록", body: { revision: 1, body: "", fields: [], rowKind, parent: "home" } }, "web-shots");
await d.putItem(teamOwner, { id: "rule:team.source", kind: "rule", line: "배포 뒤 10분은 지켜본다", body: { version: 2, text: "배포한 사람이 오류 줄과 느린 요청을 10분 동안 봐요.\n이상하면 바로 되돌려요.", attrs: { "한 줄": "배포 뒤 10분 지켜보기", "실리는 때": "늘" }, row: { doc: "d1aaaaaaaaaaaaaaaa", id: "r1aaaaaaaaaaaaaaaa", revision: 1, order: 0, values: {} } } }, "web-shots");
const asKeeper = { org: team.org, who: "keeper" };
const editP = await d.propose(asKeeper, { action: "edit", item: { id: "rule:team.review", kind: "rule", line: "합치기 전에 두 사람이 본다", body: { why: "한 사람도 놓쳐요", at: "2026-12-01" } }, origin: { kind: "said", ref: "63f5be317c5ed412f6fe#232" } });
const addP = await d.propose(teamOwner, { action: "add", item: { id: "rule:team.small", kind: "rule", line: "PR은 작게 나눈다", body: {} }, origin: { kind: "hand" } });
if (!editP.ok || !addP.ok) throw new Error("제안을 내지 못했어요");
// 혼자인 조직: 주인이 낸 정책 고치기는 다른 승인자가 없어 주인이 혼자 정한다(화면은 혼자 정함과 사람 쪽 길을 알린다)
const solo = await d.foundOrg("00000000000000dd", "혼자 팀");
if (!solo.ok) throw new Error(`조직을 만들지 못했어요: ${solo.reason}`);
const soloOwner = { org: solo.org, who: "owner" };
const SOLO_KEY = await d.issueKey(soloOwner, "web-solo");
const soloP = await d.propose(soloOwner, { action: "policy", scope: "", lines: [{ id: "default", match: {}, steps: [{ approvers: { role: "admin" }, need: 2 }] }, { id: "default-policy", match: { actions: ["policy"] }, steps: [{ approvers: { role: "owner" }, need: 1 }] }], origin: { kind: "hand" } });
if (!soloP.ok) throw new Error("정책 제안을 내지 못했어요");
// 플랜 한도(걸음 5d): 에이전트 열쇠 한도(개인 무료 5)에 닿은 조직. 읽기 역할이라 승인에는 끼지 않는다
const full = await d.foundOrg("00000000000000ee", "한도 팀");
if (!full.ok) throw new Error(`조직을 만들지 못했어요: ${full.reason}`);
const fullOwner = { org: full.org, who: "owner" };
const FULL_KEY = await d.issueKey(fullOwner, "web-full");
for (let i = 1; i <= 5; i++) if (!(await d.addAgent(fullOwner, `bot-${i}`, "read")).ok) throw new Error("에이전트를 잇지 못했어요");
const me = { org: "demo" };
const items = [
  { id: "principle:meta.one-source", kind: "principle", line: "같은 사실·결정은 한 곳에 두고, 나머지는 가리킨다.", body: { why: "두 곳에 두면 곧 어긋나요.", how: "정본은 한 곳, 나머지는 거기서 만들거나 가리키기만 해요.", layer: "meta" } },
  { id: "principle:meta.fix-at-source", kind: "principle", line: "증상 자리 말고 원인 자리에서 고친다.", body: { why: "덧대면 같은 구멍이 남아요." } },
  { id: "principle:code.server-judges", kind: "principle", line: "정책·규칙 판단은 모두 서버가 한다. 클라이언트는 그리고 입력만 받는다.", body: { applies: "서버, 클라이언트 앱" } },
  { id: "rule:neuron.self-first", kind: "rule", line: "swdid-dna는 자기가 퍼뜨리는 메타 규칙의 첫 사용자예요.", body: { concretizes: ["principle:meta.fix-at-source", "principle:meta.one-source"] } },
  { id: "rule:org.reasoning-effort", kind: "rule", line: "깊은 분석이 필요한 경우 외에는 모든 모델의 high 사용을 지양한다", body: { decidedBy: "조정", at: "2026-11-29" } },
  { id: "concept:consumer", kind: "concept", line: "dna를 받아 쓰는 저장소", body: {} },
  { id: "memory:swdid-dna.release-tags", kind: "memory", line: "판 태그는 release 일이 단다. 손으로 달지 않는다.", body: { checked: "PR #593" } },
];
for (const it of items) await d.putItem(me, it, "web-shots");
await d.putLinks(me, "rule:neuron.self-first", [{ name: "concretizes", to: "principle:meta.fix-at-source", rev: null }, { name: "concretizes", to: "principle:meta.one-source", rev: null }, { name: "touches", to: "concept:consumer", rev: 1 }], "web-shots");
// 로그인을 단 서버로 그린다(열쇠 문에 로그인 단추가 함께 나온다). 발급자는 부르지 않는다: 사진은 로그인 문까지만 찍는다
const noIssuer = async () => { throw new Error("web-shots는 발급자를 부르지 않아요"); };
const server = httpServer(d, undefined, undefined, login({ clientId: "neuron-web-shots", redirectUri: "http://127.0.0.1/web/auth/callback", secret: "w".repeat(32), jwks: noIssuer, exchange: noIssuer }));
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

// 2. Chrome과 DevTools 프로토콜
const profile = mkdtempSync(join(tmpdir(), "neuron-web-shots-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
// 실패 길에서도 Chrome을 남기지 않는다: 어떻게 끝나든(던짐·신호·상한) 이 프로세스가 끝나기 전에 Chrome을 끝내고 프로필을 지운다.
// 본체를 끝내면 Helper들은 본체 파이프가 끊겨 따라 끝난다. 기다리는 길이 멈춰도 상한(3분)에서 끝낸다.
// @intent principle:code.contain-failure@1
process.on("exit", () => {
  if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill("SIGKILL");
  rmSync(profile, { recursive: true, force: true });
});
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(sig, () => process.exit(130));
setTimeout(() => { console.error("web-shots가 3분 안에 끝나지 않아 멈춰요"); process.exit(1); }, 180_000).unref();
const wsUrl = await new Promise<string>((ok, no) => {
  let buf = "";
  chrome.stderr.on("data", (c: Buffer) => { buf += c.toString(); const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) ok(m[1]!); });
  chrome.once("exit", (c) => no(new Error(`Chrome이 일찍 끝났어요(${c}): ${buf.slice(-400)}`)));
  setTimeout(() => no(new Error("Chrome이 10초 안에 뜨지 않았어요")), 10_000);
});
const httpBase = wsUrl.replace(/^ws:\/\/([^/]+).*/, "http://$1");
const target = (await (await fetch(`${httpBase}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
let seq = 0;
const waiting = new Map<number, (v: { result?: unknown; error?: { message: string } }) => void>();
ws.addEventListener("message", (m) => { const v = JSON.parse(String(m.data)); if (v.id && waiting.has(v.id)) { waiting.get(v.id)!(v); waiting.delete(v.id); } });
async function cdp<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const id = ++seq;
  const v = await new Promise<{ result?: unknown; error?: { message: string } }>((ok) => { waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  if (v.error) throw new Error(`${method}: ${v.error.message}`);
  return v.result as T;
}
async function js<T>(expr: string): Promise<T> {
  const r = await cdp<{ result: { value: T }; exceptionDetails?: unknown }>("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`화면 스크립트 실패: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
  return r.result.value;
}
const settle = async () => { for (let i = 0; i < 50; i++) { if (await js<boolean>(`!document.querySelector("[aria-busy=true]") && !!document.querySelector("[role=main] h1")`)) return; await new Promise((r) => setTimeout(r, 60)); } };
await cdp("Page.enable");
await cdp("Runtime.enable");

const SIZES = { pc: { width: 1280, height: 800, mobile: false }, phone: { width: 390, height: 844, mobile: true } } as const;
type Page = { name: string; key: string | null; hash: string; before?: string; invite?: string };
const AGENT_NAMES = ["release-notes", "review-bot", "triage", "docs-sync", "deploy-watch", "inbox-sort", "qa-runner", "changelog"];
let made = 0;
const PAGES: Page[] = [
  { name: "01-gate", key: null, hash: "" },
  { name: "02-index", key: KEY, hash: "#/index" },
  { name: "03-index-kind", key: KEY, hash: "#/index/principle" },
  { name: "04-item", key: KEY, hash: "#/item/" + encodeURIComponent("rule:neuron.self-first") },
  { name: "05-proposals-empty", key: KEY, hash: "#/proposals" },
  { name: "06-events-empty", key: KEY, hash: "#/events" },
  { name: "07-policy", key: KEY, hash: "#/policy" },
  { name: "08-index-empty", key: EMPTY_KEY, hash: "#/index" },
  { name: "09-not-found", key: KEY, hash: "#/item/" + encodeURIComponent("principle:none") },
  { name: "10-bad-key", key: "nk_wrong", hash: "#/index" },
  { name: "11-loading", key: KEY, hash: "#/index", before: "loading()" },
  { name: "13-first-path", key: FOUNDER_KEY, hash: "#/index" },
  { name: "14-first-policy", key: FOUNDER_KEY, hash: "#/policy" },
  { name: "15-people", key: TEAM_KEY, hash: "#/people" },
  // 초대 링크 만들기를 누른 뒤: 링크는 이때 한 번만 보인다
  { name: "16-invite-made", key: TEAM_KEY, hash: "#/people", before: `(async () => { fill(document.querySelector("form.invite input"), "hana"); document.querySelector("form.invite button[type=submit]").click();
    for (let i = 0; i < 50 && !document.querySelector(".made"); i++) await new Promise((r) => setTimeout(r, 60)); })()` },
  // 에이전트 잇기를 누른 뒤: 열쇠는 이때 한 번만 보인다(사진마다 새 이름, 실제 조직에 있을 법한 이름으로: 제안 쪽 사진의 '기다리는 사람'에도 보인다)
  { name: "18-agent-made", key: TEAM_KEY, hash: "#/people", get before() { return `(async () => { fill(document.querySelector("form.agent input"), "${AGENT_NAMES[made++ % AGENT_NAMES.length]}"); document.querySelector("form.agent button[type=submit]").click();
    for (let i = 0; i < 50 && !document.querySelector(".made pre"); i++) await new Promise((r) => setTimeout(r, 60));
    document.querySelector(".made pre")?.closest(".made")?.scrollIntoView({ block: "center" }); })()`; } },
  // 초대 링크로 왔지만 로그인 전: 로그인 단추만(열쇠 칸 없음)
  { name: "17-invite-login", key: null, hash: "#/index", invite: INVITE_TOKEN },
  { name: "19-proposals-mine", key: TEAM_KEY, hash: "#/proposals" },
  { name: "20-proposal-decide", key: TEAM_KEY, hash: "#/proposal/" + editP.id },
  { name: "21-edit", key: TEAM_KEY, hash: "#/edit/" + encodeURIComponent("rule:team.review") },
  { name: "22-new", key: TEAM_KEY, hash: "#/new/rule" },
  { name: "23-policy-edit", key: TEAM_KEY, hash: "#/policy", before: `document.querySelector("details.edit").open = true; true` },
  { name: "24-proposal-solo", key: SOLO_KEY, hash: "#/proposal/" + soloP.id },
  { name: "25-plan", key: TEAM_KEY, hash: "#/plan" },
  { name: "26-plan-reached", key: FULL_KEY, hash: "#/plan" },
  { name: "28-intent-item", key: TEAM_KEY, hash: "#/item/" + encodeURIComponent("rule:team.source") },
  { name: "29-intent-edit", key: TEAM_KEY, hash: "#/edit/" + encodeURIComponent("rule:team.source") },
  { name: "27-index-reached", key: FULL_KEY, hash: "#/index" },
];

async function open(pg: Page) {
  await cdp("Page.navigate", { url: `${BASE}/web` });
  // 화면 스크립트가 다 실릴 때까지(route가 생길 때까지) 기다린다
  for (let i = 0; i < 50 && !(await js<boolean>(`document.readyState === "complete" && typeof route === "function"`).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 60));
  // 같은 주소(해시만 다름)로 가면 쪽을 다시 싣지 않으므로 앞 쪽의 나(me)를 비운다
  await js(`sessionStorage.clear(); localStorage.clear(); ${pg.key ? `sessionStorage.setItem("neuron-key", ${JSON.stringify(pg.key)});` : ""} ${pg.invite ? `sessionStorage.setItem("neuron-invite", ${JSON.stringify(pg.invite)});` : ""} const h = window.onhashchange; window.onhashchange = null; location.hash = ${JSON.stringify(pg.hash || "#/")}; setTimeout(() => { window.onhashchange = h; }, 100); reopen(); true`);
  // 주소를 바꿀 때 hashchange로 route가 한 번 더 돌면 포커스를 뺏으므로 위에서 잠시 끈다
  await settle();
  // 점검이 쓰는 손: React 칸은 값을 넣고 input 사건을 내야 받는다, 칸은 보이는 label 글로 찾는다(Astryx 칸은 id를 받지 않는다)
  await js(`window.fill = (i, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); };
    window.labelled = (t) => [...document.querySelectorAll("[role=main] label")].find((l) => l.textContent.trim().replace(/\\s*[∙·*]\\s*필수$/, "") === t)?.control || null; true`);
  const before = pg.before; if (before) await js(before);
}

const fails: string[] = [];
const fail = (where: string, what: string) => fails.push(`${where}: ${what}`);
let shots = 0;
for (const [size, m] of Object.entries(SIZES)) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: m.width, height: m.height, deviceScaleFactor: 2, mobile: m.mobile });
  for (const scheme of ["light", "dark"] as const) {
    await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    for (const pg of PAGES) {
      await open(pg);
      const shot = await cdp<{ data: string }>("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      writeFileSync(join(OUT, `${size}-${scheme}-${pg.name}.png`), Buffer.from(shot.data, "base64"));
      shots++;
      if (scheme !== "light") continue;
      const where = `${size} ${pg.name}`;
      // 점검: 한 판(밝은)에서 쪽마다
      const r = await js<{ overflow: number; small: string[]; h1: number; lang: string; unlabeled: number; thNoScope: number; hasState: boolean; misaligned: string[] }>(`(() => {
        const vis = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 1 && b.height > 1 && s.visibility !== "hidden" && !e.closest(".sr") && !e.classList.contains("skip"); };
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          small: [...document.querySelectorAll("a,button,input,summary")].filter(vis).filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.tagName + ":" + (e.textContent || e.id).trim().slice(0, 20)),
          h1: document.querySelectorAll("h1").length,
          lang: document.documentElement.lang,
          unlabeled: [...document.querySelectorAll("input")].filter((i) => i.type !== "hidden" && !i.labels?.length && !i.getAttribute("aria-label") && !i.getAttribute("aria-labelledby")).length,
          thNoScope: document.querySelectorAll("th:not([scope])").length,
          hasState: !!document.querySelector(".empty,.state,.gate,[aria-busy=true],table,ul.stack,dl.kv,ul.rel,form"),
          // 왼쪽 줄: 제목과 표 첫 열 글자·이동 경로가 같은 선에서 시작한다
          misaligned: (() => { const h = document.querySelector("[role=main] h1:not(.sr)"); if (!h || h.closest(".state,.gate")) return []; const x = h.getBoundingClientRect().left;
            const at = (e) => e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft);
            return [...document.querySelectorAll("[role=main] th:first-child, [role=main] thead ~ tbody td:first-child, [role=main] .crumb > :first-child")].filter(vis).filter((e) => getComputedStyle(e).display !== "block" || e.tagName !== "TD" || innerWidth > 720).filter((e) => Math.abs(at(e) - x) > 1).map((e) => e.tagName + ":" + Math.round(at(e) - x) + "px").slice(0, 3); })(),
        }; })()`);
      if (r.overflow > 0) fail(where, `가로로 ${r.overflow}px 넘쳐요`);
      if (size === "phone" && r.small.length) fail(where, `44px보다 작은 누를 곳: ${r.small.slice(0, 5).join(", ")}`);
      if (r.h1 !== 1) fail(where, `h1이 ${r.h1}개예요`);
      if (r.lang !== "ko") fail(where, "html lang이 없어요");
      if (r.unlabeled) fail(where, `label 없는 입력 ${r.unlabeled}개`);
      if (r.thNoScope) fail(where, `scope 없는 th ${r.thNoScope}개`);
      if (!r.hasState) fail(where, "그린 상태가 없어요");
      if (r.misaligned.length) fail(where, `제목과 왼쪽 줄이 어긋나요: ${r.misaligned.join(", ")}`);
    }
  }
}

// 상태 셋이 다 그려지는가(쪽 이름으로 고른 쪽에서 그 상태의 표지)
await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
const STATES: [string, string][] = [["11-loading", "[aria-busy=true] .skel"], ["08-index-empty", ".empty"], ["05-proposals-empty", ".empty"], ["09-not-found", ".state.bad button"], ["10-bad-key", ".gate form"]];
for (const [name, sel] of STATES) {
  await open(PAGES.find((x) => x.name === name)!);
  if (!(await js<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`))) fail(name, `상태 표지(${sel})가 없어요`);
}

// 빈 조직 첫 길(걸음 5f): 머리에 조직 이름·나·역할, 할 일 셋이 모두 아직, 정책은 JSON이 아니라 사람 말 표
await open(PAGES.find((x) => x.name === "13-first-path")!);
const first = await js<{ me: string; steps: number; done: number; empty: boolean }>(`({ me: document.getElementById("me").hidden ? "" : document.getElementById("me").textContent,
  steps: document.querySelectorAll("ol.first li").length, done: document.querySelectorAll("ol.first li.done").length, empty: !!document.querySelector(".empty") })`);
if (!first.me.includes("새 회사") || !first.me.includes("owner") || !first.me.includes("주인")) fail("13-first-path", `머리에 조직 이름·나·역할이 없어요: "${first.me}"`);
if (first.steps !== 3 || first.done !== 0) fail("13-first-path", `할 일 셋이 모두 아직이어야 해요(${first.steps}개 중 ${first.done}개 함)`);
if (!first.empty) fail("13-first-path", "빈 색인 상태가 없어요");
if ((await js<number>(`document.querySelectorAll('ol.first a[href="#/people"]').length`)) !== 2) fail("13-first-path", "주인에게 에이전트 잇기·사람 초대 길이 없어요");
// 사람 쪽(걸음 5b·5g): 구성원 셋(사람 둘·에이전트 하나), 역할은 서버가 허락한 셋만, 초대·열쇠 상태가 사람 말로, 열린 초대·쓰는 열쇠만 거두기·끊기
await open(PAGES.find((x) => x.name === "15-people")!);
const ppl = await js<{ tables: number; members: number; more: number; agents: number; roles: string[]; agentRoles: string[]; states: string[]; revoke: number; keys: string[]; cut: number }>(`(() => { const t = document.querySelectorAll("[role=main] table");
  const tags = (i) => (t[i] ? [...t[i].querySelectorAll("tbody .tag")].map((e) => e.textContent) : []), btns = (i, w) => (t[i] ? [...t[i].querySelectorAll("tbody button")].filter((b) => b.textContent === w).length : 0);
  return { tables: t.length, members: t[0] ? t[0].querySelectorAll("tbody tr").length : 0, more: btns(0, "열쇠 내기"), agents: t[0] ? [...t[0].querySelectorAll("tbody .tag")].filter((e) => e.textContent === "에이전트").length : 0, roles: [], agentRoles: [], states: tags(1), revoke: btns(1, "거두기"), keys: tags(2), cut: btns(2, "끊기") }; })()`);
// 역할 고르기(Astryx Selector)는 열어야 고를 것(option)이 생긴다: 열어 읽고 닫는다
const optionsOf = (form: string) => js<string[]>(`(async () => { const c = document.querySelector(${JSON.stringify(form + " [role=combobox]")}); if (!c) return [];
  const list = () => document.getElementById(c.getAttribute("aria-controls") || "");
  c.click(); for (let i = 0; i < 30 && !list()?.querySelector("[role=option]"); i++) await new Promise((r) => setTimeout(r, 30));
  const o = [...(list()?.querySelectorAll("[role=option]") || [])].map((e) => e.textContent.trim()); c.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  for (let i = 0; i < 30 && list()?.querySelector("[role=option]"); i++) await new Promise((r) => setTimeout(r, 30)); return o; })()`);
ppl.roles = await optionsOf("form.invite");
ppl.agentRoles = await optionsOf("form.agent");
// 18-agent-made가 먼저 찍히며 에이전트가 늘어나므로 수는 사진 수에 기대지 않고 견준다
if (ppl.tables !== 3 || ppl.members < 3 || ppl.members - ppl.agents !== 2) fail("15-people", `구성원 표(사람 둘·에이전트)·초대 표·열쇠 표가 있어야 해요(표 ${ppl.tables}, 구성원 ${ppl.members}, 에이전트 ${ppl.agents})`);
if (!ppl.agents || ppl.more !== ppl.agents) fail("15-people", `열쇠 내기는 에이전트 줄마다 하나여야 해요(에이전트 ${ppl.agents}, 단추 ${ppl.more})`);
if (ppl.roles.join(",") !== "관리,고치기,읽기" || ppl.agentRoles.join(",") !== "관리,고치기,읽기") fail("15-people", `초대·잇기 역할은 관리·고치기·읽기여야 해요: ${ppl.roles.join(",")} / ${ppl.agentRoles.join(",")}`);
if (["받음", "열림", "거둠"].some((w) => !ppl.states.includes(w)) || ppl.revoke !== ppl.states.filter((x) => x === "열림").length) fail("15-people", `초대 상태(받음·열림·거둠)와 열린 것만 거두기: ${ppl.states.join(",")} / 거두기 ${ppl.revoke}`);
if (["씀", "끊음"].some((w) => !ppl.keys.includes(w)) || ppl.cut !== ppl.keys.filter((x) => x === "씀").length) fail("15-people", `열쇠 상태(씀·끊음)와 쓰는 것만 끊기: ${ppl.keys.join(",")} / 끊기 ${ppl.cut}`);
await open(PAGES.find((x) => x.name === "16-invite-made")!);
if (!(await js<boolean>(`/#invite=ni_[\\w-]+$/.test(document.querySelector(".made code")?.textContent || "")`))) fail("16-invite-made", "만든 초대 링크가 안 보여요");
await open(PAGES.find((x) => x.name === "18-agent-made")!);
if (!(await js<boolean>(`/NEURON_KEY=nk_[\\w-]+$/m.test(document.querySelector(".made pre")?.textContent || "")`))) fail("18-agent-made", "낸 에이전트 열쇠가 안 보여요");
await open(PAGES.find((x) => x.name === "17-invite-login")!);
const inv = await js<{ login: boolean; keyForm: boolean; kept: boolean }>(`({ login: !!document.querySelector('.gate a[href="/web/auth/login"]'), keyForm: !!document.querySelector(".gate form"), kept: !!sessionStorage.getItem("neuron-invite") })`);
if (!inv.login || inv.keyForm || !inv.kept) fail("17-invite-login", `로그인 단추만 있고 초대 글은 남아야 해요(로그인 ${inv.login}, 열쇠 칸 ${inv.keyForm}, 남음 ${inv.kept})`);
await open(PAGES.find((x) => x.name === "14-first-policy")!);
const pol = await js<{ rows: number; jsonOutside: number; text: string }>(`({ rows: document.querySelectorAll("tbody tr").length, jsonOutside: [...document.querySelectorAll("[role=main] pre")].filter((e) => !e.closest("details")).length, text: document.querySelector("tbody").textContent })`);
if (pol.rows !== 3 || pol.jsonOutside) fail("14-first-policy", `정책은 줄 셋을 JSON 없이 그려야 해요(줄 ${pol.rows}, 드러난 JSON ${pol.jsonOutside})`);
for (const want of ["그 밖의 모든 바꿈", "관리·주인 중 1명 승인", "아무 사람 중 1명 승인", "정책 고치기"]) if (!pol.text.includes(want)) fail("14-first-policy", `사람 말 "${want}"이 없어요`);

// 늦게 온 hashchange가 route를 한 번 더 돌리면 settle 뒤에도 잠시 불러오는 중이 된다: 점검할 표지가 보일 때까지(3초) 기다린다
const waitFor = async (sel: string) => { for (let i = 0; i < 50 && !(await js<boolean>(`!document.querySelector("[aria-busy=true]") && !!document.querySelector(${JSON.stringify(sel)})`)); i++) await new Promise((r) => setTimeout(r, 60)); };
// 제안(걸음 5c): 내 차례가 먼저, 받음·돌려보냄은 서버가 허락한 쪽에만, 고치기는 지금 값을 채운 꼴, 혼자인 조직은 길을 알림
await open(PAGES.find((x) => x.name === "19-proposals-mine")!);
await waitFor("[role=main] table");
const inbox = await js<{ heads: string[]; firstRow: string }>(`({ heads: [...document.querySelectorAll("[role=main] h2")].map((e) => e.textContent), firstRow: document.querySelector("[role=main] table tbody tr")?.textContent || "" })`);
if (inbox.heads[0] !== "내 차례 1" || !inbox.heads.includes("다른 제안 1") || !inbox.firstRow.includes("rule:team.review")) fail("19-proposals-mine", `내 차례(고치기 하나)가 먼저, 다른 제안 하나가 아래여야 해요: ${inbox.heads.join(" / ")} · ${inbox.firstRow.slice(0, 60)}`);
await open(PAGES.find((x) => x.name === "20-proposal-decide")!);
await waitFor(".decide");
const dec = await js<{ btns: string[]; change: string }>(`({ btns: [...document.querySelectorAll(".decide button")].map((b) => b.textContent), change: document.querySelector("[role=main] table")?.textContent || "" })`);
if (dec.btns.join(",") !== "받음,돌려보냄") fail("20-proposal-decide", `받음·돌려보냄 단추가 있어야 해요: ${dec.btns.join(",")}`);
if (!dec.change.includes("한 사람이 본다") || !dec.change.includes("두 사람이 본다")) fail("20-proposal-decide", "바뀌는 것에 지금 값과 제안 값이 같이 있어야 해요");
await open(PAGES.find((x) => x.name === "21-edit")!);
await waitFor("form.propose");
// 고치기는 id·종류를 바꾸지 않는다(칸이 없고 머리에 보인다), 한 줄과 본문 칸은 지금 값
const ed = await js<{ id: string; line: string; fields: number }>(`({ id: labelled("id") ? "칸 있음" : document.querySelector("[role=main] h1").textContent + document.querySelector("[role=main]").textContent, line: labelled("한 줄")?.value || "", fields: document.querySelectorAll("form.propose .field").length })`);
if (!ed.id.includes("rule:team.review") || ed.line !== "합치기 전에 한 사람이 본다" || ed.fields !== 2) fail("21-edit", `고치기는 지금 값을 채워야 해요(${ed.id}, ${ed.line}, 칸 ${ed.fields})`);
await open(PAGES.find((x) => x.name === "24-proposal-solo")!);
await waitFor("dl");
const nob = await js<{ text: string; btns: number; people: number }>(`({ text: document.querySelector("[role=main]").textContent, btns: document.querySelectorAll(".decide button").length, people: document.querySelectorAll('[role=main] a[href="#/people"]').length })`);
if (!nob.text.includes("혼자 정해요") || nob.text.includes("승인할 수 있는 사람이 없어요") || !nob.people || nob.btns !== 2) fail("24-proposal-solo", `혼자인 조직은 주인이 받음·돌려보냄으로 혼자 정하고 사람 쪽 길도 알려야 해요(단추 ${nob.btns}, 길 ${nob.people})`);
// 플랜(걸음 5d): 칸 넷을 쓴 양·한도로, 닿지 않으면 알림 줄이 없고, 닿으면 그 칸이 닿음이고 어느 쪽에서나 알림 줄이 플랜으로 이끈다
await open(PAGES.find((x) => x.name === "25-plan")!);
await waitFor("[role=main] table");
const pl = await js<{ rows: string[]; limit: boolean }>(`({ rows: [...document.querySelectorAll("[role=main] tbody tr")].map((r) => r.textContent), limit: !document.getElementById("limit").hidden })`);
// 팀 조직은 18-agent-made가 사진마다 에이전트를 더해 열쇠 한도에 닿을 수 있으므로, 알림 줄이 없는 것은 빈 조직 첫 길에서 본다
if (pl.rows.length !== 4 || !pl.rows[0]!.includes("사람 자리") || !pl.rows[0]!.includes("3명")) fail("25-plan", `칸 넷(사람 자리 한도 3명)이어야 해요: ${pl.rows.join(" / ")}`);
await open(PAGES.find((x) => x.name === "13-first-path")!);
if (!(await js<boolean>(`document.getElementById("limit").hidden`))) fail("13-first-path", "한도에 닿지 않은 조직에 알림 줄이 있어요");
for (const name of ["26-plan-reached", "27-index-reached"]) {
  await open(PAGES.find((x) => x.name === name)!);
  await waitFor("[role=main] table, [role=main] .empty, [role=main] ol.first");
  const lim = await js<{ text: string; go: number; reached: string }>(`({ text: document.getElementById("limit").hidden ? "" : document.getElementById("limit").textContent, go: document.querySelectorAll('#limit a[href="#/plan"]').length,
    reached: [...document.querySelectorAll("[role=main] tbody tr")].filter((r) => r.textContent.includes("닿음")).map((r) => r.querySelector("td").textContent).join(",") })`);
  if (!lim.text.includes("에이전트 열쇠") || !lim.text.includes("막지는 않") || lim.go !== 1) fail(name, `알림 줄이 닿은 칸(에이전트 열쇠)과 플랜 길을 알려야 해요: "${lim.text}"`);
  if (name === "26-plan-reached" && lim.reached !== "에이전트 열쇠") fail(name, `닿은 칸은 에이전트 열쇠 하나여야 해요: ${lim.reached}`);
}

// 키보드: 색인에서 Tab으로 건너뛰기 링크 → 이름 → 메뉴로 가고, 포커스마다 outline이 보인다
await open(PAGES[1]!);
// 쪽 맨 위에서 시작한다(경로를 바꾸면 화면이 h1에 포커스를 두므로, 처음 들어온 사람처럼 문서 처음으로 옮긴다)
await js(`const r = document.documentElement; r.tabIndex = -1; r.focus(); r.removeAttribute("tabindex"); true`);
const seen: string[] = [];
for (let i = 0; i < 12; i++) {
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  // 링: 그 요소와 감싼 칸 세 겹(Astryx 입력은 감싼 칸이 focus-within으로 테를 그린다)의 outline·box-shadow·테 색이 포커스를 뺐을 때와 다르다
  const f = await js<{ label: string; ring: boolean }>(`(async () => { const e = document.activeElement; const wait = () => new Promise((r) => setTimeout(r, 250));
    const look = () => { const out = []; for (let x = e, i = 0; x && i < 4; x = x.parentElement, i++) { const s = getComputedStyle(x); out.push(s.outlineStyle + s.outlineColor + s.boxShadow + s.borderColor); } return out.join("|"); };
    await wait(); const on = look(); e.blur(); await wait(); const off = look(); e.focus({ focusVisible: true }); await wait();
    return { label: e.tagName + ":" + (e.textContent || e.getAttribute("aria-label") || e.placeholder || "").trim().slice(0, 16), ring: on !== off }; })()`);
  seen.push(f.label);
  if (!f.ring) fail("키보드", `${f.label}에 포커스 링이 안 보여요`);
}
for (const want of ["본문으로 건너뛰기", "색인", "제안", "찾기"]) if (!seen.some((s) => s.includes(want) || (want === "찾기" && s.startsWith("INPUT")))) fail("키보드", `Tab으로 ${want}에 닿지 않아요(${seen.join(" → ")})`);

// hover·focus 사진(밝은 PC 한 장): 둘째 줄에 마우스, 넷째 줄 링크에 키보드 포커스
await open(PAGES[1]!);
await js(`document.querySelectorAll("tbody .key a")[3].focus(); true`);
const hov = await js<{ x: number; y: number }>(`(() => { const b = document.querySelectorAll("tbody tr")[1].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: hov.x, y: hov.y });
await new Promise((r) => setTimeout(r, 300));
writeFileSync(join(OUT, "pc-light-12-hover-focus.png"), Buffer.from((await cdp<{ data: string }>("Page.captureScreenshot", { format: "png" })).data, "base64"));
shots++;
// 어두운 판도 같은 자리(brander, 대화 09d47e8e354ca156a46a 차례 10)
await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
await new Promise((r) => setTimeout(r, 300));
writeFileSync(join(OUT, "pc-dark-12-hover-focus.png"), Buffer.from((await cdp<{ data: string }>("Page.captureScreenshot", { format: "png" })).data, "base64"));
shots++;
await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });

// 토큰 밖 색: 꾸밈에 색 값을 박지 않는다(토큰 사본은 뺌)
const css = readFileSync(new URL("../web/src/app.css", import.meta.url), "utf8");
const raw = css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g);
if (raw) fail("app.css", `토큰 밖 색 값 ${raw.length}개: ${raw.slice(0, 3).join(", ")}`);
// 모서리: 알약(radius-full)을 쓰지 않는다(brander 비평, 대화 09d47e8e354ca156a46a 차례 6)
if (css.includes("--emer-radius-full")) fail("app.css", "알약 모서리(radius-full)를 써요");

ws.close();
const gone = new Promise((ok) => chrome.once("exit", ok));
chrome.kill();
await gone;
server.close();
await p.close();
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(`사진 ${shots}장: ${OUT}`);
console.log(`키보드 차례: ${seen.join(" → ")}`);
if (fails.length) { console.log(`어긋남 ${fails.length}개`); for (const f of fails) console.log(`- ${f}`); process.exit(1); }
console.log("점검 모두 통과");
