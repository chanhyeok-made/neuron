/**
 * neuron 웹의 문: 테마·말(ko-KR)·쪽 틀(AppShell)과 길(#/쪽/값). 쪽마다 읽기(load)와 그리기(View)를 나누고,
 * 읽는 동안은 뼈대를, 401이면 서버가 알린 길(로그인·조직 고르기·만들기)을 그린다.
 * 무엇을 보이고 무엇을 할 수 있는지는 모두 서버가 준 것(me·you)으로 정한다.
 * @intent principle:code.server-judges@1 principle:code.one-api@1 principle:code.ui-never-waits@1
 */
import { AppShell } from "@astryxdesign/core/AppShell";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import koKR from "@astryxdesign/core/locales/ko-KR.generated.js";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { HttpError, INVITE, KEY, ORG, call, get, key, type Me } from "./api";
import { Find, Tag, say } from "./ui";
import { lineName, roleName } from "./words";
import { Choose, Failed, Found, Gate, InviteFailed, Loading } from "./views/gate";

// 나와 내 조직(GET /v1/me): 처음 한 번 읽고, 열쇠·로그인·조직이 바뀌면 다시 읽는다
let me: Me | null = null;

/** 쪽마다 읽고 그린다. 읽기가 끝나야 그리므로 그리기는 받은 값만 본다 */
type Page = (arg: string | undefined, me: Me) => Promise<ReactNode>;
// 쪽은 나눠 부른다(묶음 chunks/): 로그인·고르기 화면은 쪽의 부품을 받지 않고, 쪽은 처음 갈 때 한 번 받는다
const PAGES: Record<string, Page> = {
  async index(kind) { const { IndexView, loadIndex } = await import("./views/index"); const d = await loadIndex(kind); me = d.me; return <IndexView data={d} />; },
  async item(id, m) { const { ItemView, loadItem } = await import("./views/item"); return <ItemView data={await loadItem(id!)} me={m} />; },
  async proposals() { const { ProposalsView, loadProposals } = await import("./views/proposals"); return <ProposalsView data={await loadProposals()} />; },
  async proposal(id) { const { ProposalView, loadProposal } = await import("./views/proposals"); return <ProposalView data={await loadProposal(id!)} reload={route} />; },
  async events(p) { const { EventsView, loadEvents } = await import("./views/proposals"); return <EventsView data={await loadEvents(p)} proposal={p} />; },
  async people(_, m) { const { PeopleView, loadPeople } = await import("./views/people"); return <PeopleView data={await loadPeople(m)} me={m} />; },
  async org(_, m) { const { OrgView } = await import("./views/org"); return <OrgView me={m} />; },
  async plan() { const { PlanView } = await import("./views/plan"); me = await get<Me>("/v1/me"); return <PlanView me={me} />; },
  async policy(scope, m) { const { PolicyView, loadPolicy } = await import("./views/policy"); return <PolicyView data={await loadPolicy(scope)} me={m} scope={scope} />; },
  async edit(id) { const { ItemForm, loadEdit } = await import("./views/item"); return <ItemForm data={await loadEdit(id!)} />; },
  async new(kind) { const { ItemForm } = await import("./views/item"); return <ItemForm data={{ action: "add", kind: kind || "", line: "", body: {} }} />; },
};
/** 머리줄의 길: 어느 쪽에서 어느 길이 켜지나(brander 방향 v1: 옆 길 없이 맨 위 얇은 머리줄 하나) */
const NAV: [string, string, string[]][] = [
  ["색인", "#/index", ["index", "item", "edit", "new"]],
  ["제안", "#/proposals", ["proposals", "proposal"]],
  ["사건", "#/events", ["events"]],
  ["정책", "#/policy", ["policy"]],
  ["사람", "#/people", ["people"]],
  ["플랜", "#/plan", ["plan"]],
  ["조직", "#/org", ["org"]],
];

type Screen = { body: ReactNode; inside: boolean; view: string };
let show: (s: Screen) => void = () => {};
let seq = 0;

/** 들어가기 전 화면(로그인·고르기·만들기·실패): 틀의 길을 감춘다 */
const outside = (body: ReactNode, view = "") => show({ body, inside: false, view });
const reopen = () => { me = null; void route(); };

function failed(e: unknown, view: string) {
  const x = e instanceof HttpError ? e : new HttpError(0, (e as Error).message || String(e));
  if (x.status === 401) {
    const had = key();
    sessionStorage.removeItem(KEY);
    me = null;
    if (x.found && !had) return outside(<Found path={x.found} open={reopen} />);
    if (x.orgs && !had) { localStorage.removeItem(ORG); return outside(<Choose orgs={x.orgs} open={reopen} />); }
    return outside(<Gate note={had ? "열쇠가 맞지 않거나 끝났어요. 다시 넣어 주세요." : undefined} login={x.login} open={reopen} />);
  }
  show({ body: <Failed e={x} retry={route} />, inside: !!me, view });
}

/** 초대 받기: 로그인한 세션으로 받는다. 로그인이 없으면 로그인을 다녀와 다시 여기로 온다(글은 이 탭에 남는다) */
async function accepting(token: string): Promise<boolean> {
  try {
    const r = await call<{ org: string }>("POST", "/web/auth/invite", { token });
    sessionStorage.removeItem(INVITE);
    localStorage.setItem(ORG, r.org);
    me = null; location.hash = "#/index";
    return true;
  } catch (e) {
    const x = e as HttpError;
    if (x.status === 401 && x.login) { outside(<Gate note="초대를 받았어요. Emer로 로그인하면 이 조직에 들어가요." login={x.login} keyless open={reopen} />); return false; }
    sessionStorage.removeItem(INVITE);
    me = null;
    outside(<InviteFailed message={x.message} next={() => { location.hash = "#/index"; void route(); }} />);
    return false;
  }
}

export function loading() {
  show({ body: <Loading />, inside: !!me, view: current().view });
  say("불러오는 중");
}
const current = (): { view: string; page: Page; arg?: string } => {
  const [name = "", arg] = location.hash.replace(/^#\//, "").split("/");
  const view = PAGES[name] ? name : "index";
  return { view, page: PAGES[view]!, arg: arg ? decodeURIComponent(arg) : undefined };
};

export async function route() {
  const mine = ++seq, { view, page, arg } = current();
  loading();
  const invite = sessionStorage.getItem(INVITE);
  if (invite && !key() && !(await accepting(invite))) return;
  try {
    if (!me) me = await get<Me>("/v1/me");
    const body = await page(arg, me);
    if (mine !== seq) return; // 그사이 다른 쪽으로 갔다
    show({ body, inside: true, view });
    if (document.getElementById("live")?.textContent === "불러오는 중") say("다 불러왔어요");
  } catch (e) { if (mine === seq) failed(e, view); }
}

/** 나가기: 탭의 열쇠를 지우고 로그인 세션도 닫는다(로그인을 달지 않은 서버의 404는 상관없다) */
async function out() {
  sessionStorage.removeItem(KEY); localStorage.removeItem(ORG); me = null;
  await fetch("/web/auth/logout", { method: "POST" }).catch(() => {});
  void route();
}

/** 지금 자리: 조직 이름 · 나 · 역할(머리줄 왼쪽, 제품명 옆) */
function MeBlock({ m }: { m: Me }) {
  const who = m.who ? m.who + (m.kind === "agent" ? " (에이전트)" : "") : "서비스 열쇠";
  return (
    <div className="me" id="me">
      <b title={m.org.id}>{m.org.name || m.org.id}</b>
      <span>{who}</span>
      {m.role ? <Tag label={roleName(m.role)} /> : null}
    </div>
  );
}

/** 머리줄: 제품명·지금 자리·찾기·나가기, 아래 줄에 길. 들어가기 전에는 제품명과 나가기만 */
function Bar({ s }: { s: Screen }) {
  const inside = s.inside && me;
  const leave = inside || sessionStorage.getItem(KEY) || localStorage.getItem(ORG) ? <Button label="나가기" variant="ghost" onClick={out} /> : null;
  return (
    <header className="bar">
      <div className="bar-top">
        <Brand />
        {inside ? <MeBlock m={me!} /> : null}
        {inside ? <Find /> : null}
        <div className="bar-end">{leave}</div>
      </div>
      {inside ? (
        <nav className="bar-nav" aria-label="쪽">
          {NAV.map(([label, href, views]) => <a key={href} href={href} aria-current={views.includes(s.view) ? "page" : undefined}>{label}</a>)}
        </nav>
      ) : null}
    </header>
  );
}

/** 플랜 한도에 닿음: 알리기만 한다(쓰기는 막지 않는다) */
function Limit({ m }: { m: Me | null }) {
  const r = m && m.plan ? m.plan.reached : [];
  return (
    <div className="limit" id="limit" role="status" hidden={!r.length}>
      {r.length ? <Banner status="warning" container="section" title={"플랜 한도에 닿았어요: " + r.map(lineName).join("·")}
        description="막지는 않고 그대로 써져요." endContent={<a href="#/plan">플랜 보기</a>} /> : null}
    </div>
  );
}

const Brand = () => <a className="brand" href="#/index" aria-label="neuron 색인으로">neuron</a>;

function App() {
  const [s, setS] = useState<Screen>({ body: <Loading />, inside: false, view: "index" });
  show = setS;
  // 그린 뒤: 쪽 제목을 문서 제목으로, 초점이 틀 밖에 있으면 h1로(읽는 사람이 새 쪽에 닿게)
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("[role=main]");
    const h1 = main?.querySelector<HTMLElement>("h1");
    document.title = (h1?.textContent || "neuron") + " · neuron";
    if (main && !main.contains(document.activeElement)) h1?.focus({ preventScroll: true });
  }, [s]);
  return (
    <AppShell
      topNav={<Bar s={s} />}
      mobileNav={false}
      banner={s.inside ? <Limit m={me} /> : undefined}
      height="fill">
      <div className={s.inside ? "page" : "page out"}>{s.body}</div>
    </AppShell>
  );
}

// 초대 링크로 왔으면 글을 이 탭에 옮기고 주소에서 걷는다(주소창·방문 기록에 남지 않게)
const came = /^#invite=([\w-]+)$/.exec(location.hash);
if (came) { sessionStorage.setItem(INVITE, came[1]!); history.replaceState(null, "", location.pathname + "#/index"); }

// 화면 점검(web-shots)이 부르는 손잡이
Object.assign(window, { route, loading, reopen });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <InternationalizationProvider locale="ko-KR" messages={{ "ko-KR": koKR }}>
      <Theme theme={neutralTheme} mode="system"><App /></Theme>
    </InternationalizationProvider>
  </StrictMode>,
);
window.onhashchange = () => void route();
void route();
