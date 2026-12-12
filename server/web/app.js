"use strict";
// neuron 웹 화면: 길(#/…)마다 GET /v1/*를 부르고 그리기만 한다. 판정은 서버가 한다.
// 받은 글은 모두 textContent로 넣는다(항목 글이 스크립트가 되지 않게, CSP도 같은 뜻).
// 열쇠는 이 탭의 sessionStorage에만 두고 주소에 싣지 않는다. 열쇠가 없으면 로그인 세션 쿠키(HttpOnly)로 부른다.
// 로그인 단추는 서버가 401에 로그인 길(login)을 알렸을 때만 그린다.
// 여러 조직에 든 사람은 고른 조직 id를 이 브라우저(localStorage)에 두고 neuron-org 머리로 싣는다(비밀이 아니다).
// 초대 글(#invite=…)은 주소에서 곧 걷어 이 탭에만 두고, 로그인을 다녀와서 받는다.
const KEY = "neuron-key", ORG = "neuron-org", INVITE = "neuron-invite";
const $m = document.getElementById("m"), $live = document.getElementById("live");
const $nav = document.getElementById("nav"), $out = document.getElementById("out"), $me = document.getElementById("me"), $limit = document.getElementById("limit");
const key = () => sessionStorage.getItem(KEY);
const org = () => localStorage.getItem(ORG);
const heads = () => (key() ? { authorization: "Bearer " + key() } : org() ? { "neuron-org": org() } : {});
const enc = encodeURIComponent;

/** 요소 만들기: 글은 textContent, 아이는 노드나 글 */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : String(v));
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const link = (text, href, cls) => el("a", { href, class: cls }, text);
const idLink = (id, href) => link(id, href, "mono");
const tag = (text, tone) => el("span", { class: "tag" + (tone ? " " + tone : "") }, text);
/** 값 그리기: 빈 값은 —, 글 목록은 낱낱이(항목 id 모양이면 링크), 그 밖의 묶음은 JSON */
const ID_LIKE = /^[a-z]+:[\w.-]+$/;
const one = (v) => (typeof v === "string" && ID_LIKE.test(v) ? idLink(v, "#/item/" + enc(v)) : el("span", {}, String(v)));
const text = (v) => (v === null || v === undefined || v === "" ? el("span", { class: "muted" }, "—")
  : Array.isArray(v) && v.every((x) => typeof x !== "object") ? el("ul", { class: "vals" }, v.map((x) => el("li", {}, one(x))))
  : typeof v === "object" ? el("pre", {}, JSON.stringify(v, null, 2)) : typeof v === "string" && ID_LIKE.test(v) ? one(v) : String(v));
const when = (v) => { const d = new Date(v); return isNaN(d) ? text(v) : el("time", { datetime: v, title: v }, d.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })); };

/** 표: 열마다 이름과 값 고르기. 휴대폰 폭에서는 칸 이름(data-label)을 달아 카드로 그린다 */
// go가 있으면 그 줄은 열리는 줄이다: 첫 링크가 줄 전체를 덮고 끝에 ›를 둔다
function table(caption, cols, rows, go) {
  return el("table", {},
    el("caption", { class: "sr" }, caption),
    el("thead", {}, el("tr", {}, cols.map((c) => el("th", { scope: "col", class: c.num ? "num" : undefined }, c.name)), go ? el("th", { scope: "col", class: "go" }, el("span", { class: "sr" }, "열기")) : null)),
    el("tbody", {}, rows.map((r) => el("tr", { class: go ? "go" : undefined }, cols.map((c) => { const v = c.get(r); return el("td", { "data-label": c.name, class: [c.num ? "num" : "", c.role || "aux"].join(" ").trim() }, v instanceof Node ? v : text(v)); }), go ? el("td", { class: "go", "aria-hidden": "true" }, "›") : null))));
}
const empty = (title, why) => el("div", { class: "empty", role: "status" }, el("b", {}, title), why);
const page = (h, ...rest) => [el("div", { class: "head" }, el("div", {}, ...h)), ...rest];
const h1 = (t) => el("h1", { tabindex: "-1" }, t);

class HttpError extends Error {
  constructor(status, msg, body = {}) {
    super(msg); this.status = status;
    this.login = typeof body.login === "string" ? body.login : undefined;
    this.found = typeof body.found === "string" ? body.found : undefined;
    this.orgs = Array.isArray(body.orgs) ? body.orgs : undefined;
  }
}
/** 부르기: 쓰기(GET 아닌 것)는 로그인 세션이 받도록 neuron-web 머리를 단다 */
async function call(method, path, data) {
  let r;
  const headers = { ...heads(), ...(method === "GET" ? {} : { "neuron-web": "1", "content-type": "application/json" }) };
  try { r = await fetch(path, { method, headers, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); }
  catch { throw new HttpError(0, "서버에 닿지 못했어요. 연결을 확인해 주세요."); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status, body.reason || body.error || "요청이 막혔어요", body);
  return body;
}
const get = (path) => call("GET", path);

// 나와 내 조직(GET /v1/me): 처음 한 번 읽고, 열쇠·로그인·조직이 바뀌면 다시 읽는다
let me = null;
const ROLE = { owner: "주인", admin: "관리", edit: "고치기", read: "읽기" };
// 플랜 칸 이름과 단위(그리기만: 쓴 양·한도·닿았나는 서버가 정한다, me.plan)
const LINE = { people: ["사람 자리", "명"], agentKeys: ["에이전트 열쇠", "개"], items: ["항목", "개"], renders: ["주입 요청(최근 30일)", "번"] };
const lineName = (id) => (LINE[id] || [id])[0];
function drawLimit() {
  const r = me && me.plan ? me.plan.reached : [];
  $limit.hidden = !r.length;
  $limit.replaceChildren(...(r.length ? [el("b", {}, "플랜 한도에 닿았어요: "), r.map(lineName).join("·") + ". 막지는 않고 그대로 써져요. ", link("플랜 보기 ›", "#/plan")] : []));
}
function drawMe() {
  $me.hidden = !me;
  drawLimit();
  if (!me) return $me.replaceChildren();
  const who = me.who ? me.who + (me.kind === "agent" ? " (에이전트)" : "") : "서비스 열쇠";
  $me.replaceChildren(el("b", { title: me.org.id }, me.org.name || me.org.id), el("span", {}, "· " + who), me.role ? tag(ROLE[me.role] || me.role) : null);
}

// 첫 길: 할 일마다 이름과 하는 법(그리기), 한 것은 서버가 정한다(me.first)
const FIRST = {
  items: ["기본 원칙 받기", "에이전트가 원칙·규칙·메모리를 올리면 여기 색인에 줄로 쌓이고 체크돼요."],
  agent: ["에이전트 잇기", "에이전트를 구성원으로 더하고 열쇠를 주면, 이 조직의 원칙을 읽고 바꿈을 제안해요.", "#/people", "에이전트 잇기"],
  people: ["사람 초대", "함께 볼 사람을 초대하면 제안을 같이 승인해요.", "#/people", "사람 초대하기"],
};
function firstPath(steps) {
  const left = steps.filter((s) => !s.done).length;
  return [el("h2", {}, "시작하기 · " + (steps.length - left) + "/" + steps.length),
    el("ol", { class: "first", "aria-label": "시작하기" }, steps.map((s) => {
      const [name, how, href, go] = FIRST[s.id] || [s.id, ""];
      // 하는 길은 서버가 그 일을 허락했을 때만 그린다(사람 초대·에이전트 잇기는 me.give)
      const can = href && !s.done && me && me.give.length;
      return el("li", { class: s.done ? "done" : undefined }, el("span", { class: "mark", "aria-hidden": "true" }, s.done ? "✓" : ""),
        el("b", {}, name, el("span", { class: "sr" }, s.done ? " (했어요)" : " (아직)")), el("p", {}, how, can ? [" ", link(go + " ›", href)] : null));
    }))];
}

// 정책 줄을 사람 말로(그리기만: 어느 줄이 맞고 누가 승인하는지는 서버가 정한다)
const ACT = { add: "더하기", edit: "고치기", merge: "합치기", retire: "버리기", promote: "올리기", enable: "켜기", policy: "정책 고치기" };
function matchText(m) {
  const parts = [];
  if (m.actions) parts.push(m.actions.map((a) => ACT[a] || a).join("·"));
  if (m.kinds) parts.push("종류 " + m.kinds.join("·"));
  if (m.tags) parts.push("태그 " + m.tags.join("·"));
  if (m.here) parts.push("이 범위 자신의 것만");
  if (m.byScopeOwner) parts.push("범위 주인이 낸 것");
  return parts.length ? parts.join(", ") : "그 밖의 모든 바꿈";
}
const span = (s) => (s % 86400 === 0 ? s / 86400 + "일" : s % 3600 === 0 ? s / 3600 + "시간" : s % 60 === 0 ? s / 60 + "분" : s + "초");
const THEN = { next: "다음 단계로", notify: "알리고 계속 기다려요", close: "닫혀요" };
function stepText(s) {
  const a = s.approvers;
  const who = a.who ? a.who.join("·") : a.role === "owner" ? "주인" : a.role === "admin" ? "관리·주인" : a.scopeOwner ? "범위 주인" : a.any === "person" ? "아무 사람" : a.any === "agent" ? "아무 에이전트" : JSON.stringify(a);
  const need = s.need === "all" ? "모두" : s.need + "명";
  return who + " 중 " + need + " 승인" + (s.deadline ? " · " + span(s.deadline.seconds) + " 지나면 " + THEN[s.deadline.then] : "");
}
const stepsText = (steps) => (steps.length ? (steps.length === 1 ? stepText(steps[0]) : el("ol", { class: "vals" }, steps.map((s) => el("li", {}, stepText(s))))) : "승인 없이 바로");

const views = {
  async index(kind) {
    // 첫 길의 체크는 색인을 열 때마다 새로 읽는다(그사이 에이전트가 항목을 올렸을 수 있다)
    const [ix, m] = await Promise.all([get("/v1/index"), get("/v1/me")]);
    const all = ix.lines;
    me = m; drawMe();
    const kinds = [...new Set(all.map((l) => l.kind))].sort();
    const lines = kind ? all.filter((l) => l.kind === kind) : all;
    const find = el("input", { id: "find", type: "search", placeholder: "id나 한 줄로 찾기", autocomplete: "off" });
    const body = el("div");
    const draw = () => {
      const q = find.value.trim().toLowerCase();
      const shown = q ? lines.filter((l) => (l.id + " " + (l.line || "")).toLowerCase().includes(q)) : lines;
      body.replaceChildren(shown.length
        ? table("색인", [
          { name: "id", role: "key", get: (l) => idLink(l.id, "#/item/" + enc(l.id)) },
          { name: "종류", get: (l) => tag(l.kind) },
          { name: "한 줄", role: "main", get: (l) => l.line },
          { name: "판", num: true, get: (l) => l.rev },
          ...(lines.some((l) => l.state) ? [{ name: "상태", get: (l) => l.state }] : []),
        ], shown, true)
        : all.length ? empty("맞는 줄이 없어요", "찾는 말이나 종류를 바꿔 보세요.") : empty("아직 항목이 없어요", "위의 시작하기를 마치면 원칙·규칙·메모리가 여기에 줄로 보여요."));
      $live.textContent = shown.length + "줄 보임";
    };
    find.oninput = draw;
    draw();
    const chip = (label, n, href, on) => el("a", { href, "aria-current": on ? "true" : undefined }, label, el("span", { class: "n" }, n));
    return [el("div", { class: "head" }, el("div", {}, h1("색인"), el("p", { class: "sub" }, "에이전트가 늘 받는 줄이에요. 줄을 누르면 본문과 관계를 봐요.")),
      me && me.propose ? el("div", { class: "acts" }, link("더하기", "#/new" + (kind ? "/" + enc(kind) : ""), "btn line")) : null),
      me && me.first.some((s) => !s.done) ? firstPath(me.first) : null,
      all.length ? el("div", { class: "tools" },
        el("div", { class: "find" }, el("label", { for: "find" }, "찾기"), find),
        el("nav", { class: "filters", "aria-label": "종류" }, chip("모두", all.length, "#/index", !kind), kinds.map((k) => chip(k, all.filter((l) => l.kind === k).length, "#/index/" + enc(k), k === kind)))) : null,
      body];
  },
  async item(id) {
    const [g, out, all] = await Promise.all([get("/v1/items/" + enc(id)), get("/v1/links/" + enc(id)), get("/v1/links")]);
    const it = g.item, inn = all.links.filter((l) => l.to === id);
    // 나가는 관계와 같은 값(같은 이름, 값이 모두 그 관계의 끝)은 관계에만 그린다
    const sameAsLinks = (k, v) => Array.isArray(v) && v.length > 0 && v.every((x) => out.links.some((l) => l.name === k && l.to === x));
    const fields = Object.entries(it.body || {}).filter(([k, v]) => !sameAsLinks(k, v));
    const rel = (rows, other) => rows.length
      ? el("ul", { class: "rel" }, rows.map((l) => el("li", {}, el("a", { class: "row", href: "#/item/" + enc(other(l)) },
        tag(l.name), el("span", { class: "mono id" }, other(l)), l.rev === null || l.rev === undefined ? null : el("span", { class: "tag" }, "판 " + l.rev), el("span", { class: "chev", "aria-hidden": "true" }, "›")))))
      : null;
    // 빈 구역은 제목 한 줄로 줄인다("· 없음")
    const section = (title, n, body, counted = true) => [el("h2", {}, title + (n ? (counted ? " " + n : "") : " · 없음")), n ? body : null];
    return [
      el("nav", { class: "crumb", "aria-label": "위치" }, link("색인", "#/index"), "›", link(it.kind, "#/index/" + enc(it.kind))),
      el("div", { class: "head" }, el("div", {}, h1(it.line || it.id),
        el("div", { class: "meta" }, el("span", { class: "mono" }, it.id), el("span", { class: "tag" }, [it.kind, "판 " + it.rev, it.scope ? "범위 " + it.scope : null].filter(Boolean).join(" · ")))),
        me && me.propose ? el("div", { class: "acts" }, link("고치기", "#/edit/" + enc(it.id), "btn line"), it.body && it.body.state === "retired" ? null : retiring(it.id)) : null),
      el("div", { role: "status", id: "ro" }),
      section("본문", fields.length, el("dl", { class: "kv" }, fields.map(([k, v]) => [el("dt", {}, k), el("dd", {}, text(v))])), false),
      section("나가는 관계", out.links.length, rel(out.links, (l) => l.to)),
      section("들어오는 관계", inn.length, rel(inn, (l) => l.from)),
      el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(it, null, 2))),
    ];
  },
  async proposals() {
    const { proposals } = await get("/v1/proposals");
    // 내 차례(서버가 정한 you.vote)를 먼저, 나머지는 아래
    const mine = proposals.filter((x) => x.you.vote), rest = proposals.filter((x) => !x.you.vote);
    const cols = [
      { name: "무엇을", role: "key", get: (x) => link(what(x.proposal), "#/proposal/" + enc(x.proposal.id)) },
      { name: "누가", get: (x) => el("span", { class: "mono" }, x.proposal.by) },
      { name: "누구 차례", role: "main", get: (x) => waitingText(x.turn) },
      { name: "낸 때", get: (x) => when(x.proposal.createdAt) },
    ];
    return page([h1("제안"), el("p", { class: "sub" }, "원천을 바꾸려는 열린 제안이에요. 내가 정할 것부터 보여요. 끝난 제안은 사건에 남아요.")],
      proposals.length ? [
        el("h2", {}, "내 차례 " + mine.length), mine.length ? table("내 차례", cols, mine, true) : el("p", { class: "muted" }, "지금 내가 정할 제안이 없어요."),
        rest.length ? [el("h2", {}, "다른 제안 " + rest.length), table("다른 제안", cols, rest, true)] : null,
      ] : empty("열린 제안이 없어요", "색인에서 항목을 고치거나 더하면 제안이 되고, 여기에서 승인자가 받거나 돌려보내요."));
  },
  async proposal(id) {
    const g = await get("/v1/proposals/" + enc(id));
    const p = g.proposal, t = g.turn;
    const target = p.payload.item ? p.payload.item.id : p.payload.id;
    // 기다리는 제안만 지금 것과 견준다(끝난 제안은 이미 바뀌었다)
    const open = t.state === "waiting";
    const [cur, pol] = await Promise.all([
      open && target ? get("/v1/items/" + enc(target)).then((r) => r.item, () => null) : null,
      open && p.action === "policy" ? get("/v1/policy" + (p.scope ? "?scope=" + enc(p.scope) : "")).catch(() => null) : null,
    ]);
    const [stateName, tone] = TURN[t.state] || [t.state];
    return [
      el("nav", { class: "crumb", "aria-label": "위치" }, link("제안", "#/proposals")),
      el("div", { class: "head" }, el("div", {}, h1(what(p)), el("div", { class: "meta" }, tag(stateName, tone), el("span", {}, "누가 " + p.by), el("span", {}, ORIGIN[p.origin.kind] || p.origin.kind), when(p.createdAt), el("span", { class: "mono" }, p.id)))),
      el("h2", {}, "바뀌는 것"), changeOf(p, cur, pol),
      el("h2", {}, "차례"), turnBox(p, t),
      deciding(p.id, g.you, t),
      el("h2", {}, "표 " + g.votes.length),
      g.votes.length ? table("표", [
        { name: "단계", num: true, get: (v) => v.stage + 1 }, { name: "누가", get: (v) => el("span", { class: "mono" }, v.who) },
        { name: "결정", get: (v) => tag(DECIDE[v.decision] + (v.onBehalf ? " · 주인이 대신" : ""), v.decision === "approve" ? "ok" : "bad") },
        { name: "까닭", role: "main", get: (v) => v.why }, { name: "때", get: (v) => when(v.at) },
      ], g.votes) : el("p", { class: "muted" }, "아직 표가 없어요"),
      el("p", { class: "go" }, link("이 제안의 사건 보기", "#/events/" + enc(id))),
      el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(p, null, 2))),
    ];
  },
  async events(proposal) {
    const { events } = await get("/v1/events" + (proposal ? "?proposal=" + enc(proposal) : ""));
    return page([h1("사건"), el("p", { class: "sub" }, proposal ? "제안 " + proposal + "에 일어난 일이에요." : "제안과 판정에 일어난 일을 차례대로 남겨요.")],
      events.length ? table("사건", [
        { name: "차례", num: true, get: (e) => e.seq }, { name: "일", role: "main", get: (e) => tag(...(EVENT[e.kind] || [e.kind])) },
        { name: "제안", get: (e) => (e.proposal ? idLink(e.proposal, "#/proposal/" + enc(e.proposal)) : null) },
        { name: "단계", num: true, get: (e) => (e.stage === null ? null : e.stage + 1) }, { name: "때", get: (e) => when(e.at) },
      ], events) : empty("사건이 없어요", "제안이 생기고 표가 오가면 여기에 쌓여요."));
  },
  async people() {
    const giving = me && me.give.length;
    const [{ members }, inv, keys] = await Promise.all([get("/v1/members"), giving ? get("/v1/invites") : null, giving ? get("/v1/keys") : null]);
    const kindText = (k) => (k === "agent" ? "에이전트" : "사람");
    // 열쇠 더 내기는 서버가 허락한 역할(me.give)의 에이전트 줄에만 그린다
    const made = el("div", { role: "status" });
    const moreKey = (m) => {
      if (!giving || m.kind !== "agent" || !me.give.includes(m.role)) return null;
      const b = el("button", { type: "button", class: "line" }, "열쇠 내기");
      b.onclick = async () => {
        b.disabled = true;
        try { const r = await call("POST", "/v1/members/" + enc(m.who) + "/keys"); made.replaceChildren(keyBox(m.who, r.key)); if (keyList) keyList.add({ id: r.keyId, who: m.who, createdAt: new Date().toISOString(), revokedAt: null }); }
        catch (x) { made.replaceChildren(el("p", { class: "bad" }, x.message)); }
        b.disabled = false;
      };
      return b;
    };
    const keyList = keys ? agentKeys(keys.keys) : null;
    return page([h1("사람"), el("p", { class: "sub" }, "이 조직의 구성원(사람·에이전트)과 보낸 초대, 에이전트 열쇠예요.")],
      el("h2", {}, "구성원 " + members.length),
      table("구성원", [
        { name: "계정", role: "key", get: (m) => el("span", { class: "mono" }, m.who) }, { name: "종류", get: (m) => tag(kindText(m.kind)) },
        { name: "역할", role: "main", get: (m) => (m.role ? ROLE[m.role] || m.role : "—") },
        ...(giving ? [{ name: "다루기", get: moreKey }] : []),
      ], members),
      made,
      inv ? inviting(inv.invites) : el("p", { class: "muted" }, "초대와 에이전트 잇기는 조직의 주인·관리만 해요."),
      keyList ? connecting(keyList) : null);
  },
  async plan() {
    me = await get("/v1/me"); drawMe();
    const p = me.plan;
    const n = (v, unit) => (v === null ? el("span", { class: "muted" }, "한도 없음") : v.toLocaleString("ko-KR") + unit);
    return page([h1("플랜"), el("p", { class: "sub" }, p.known ? p.name + " 플랜이에요. 한도에 닿으면 알리기만 하고 쓰기를 막지 않아요." : "")],
      p.known ? null : el("p", { class: "bad", role: "alert" }, "이 조직의 플랜(" + p.id + ")을 서버가 몰라요. 한도를 셀 수 없어 쓴 양만 보여요."),
      table("플랜 쓴 양", [
        { name: "칸", role: "key", get: (l) => el("b", {}, lineName(l.id)) },
        { name: "쓴 양", num: true, get: (l) => n(l.used, (LINE[l.id] || [, ""])[1]) },
        { name: "한도", num: true, get: (l) => n(l.limit, (LINE[l.id] || [, ""])[1]) },
        { name: "상태", role: "main", get: (l) => (l.reached ? tag("닿음", "warn") : l.limit === null ? el("span", { class: "muted" }, "—") : tag("여유")) },
      ], p.lines),
      el("p", { class: "muted" }, "플랜을 바꾸는 길은 아직 웹에 없어요. 바꿀 일이 있으면 운영에 부탁해요."));
  },
  async policy(scope) {
    const g = await get("/v1/policy" + (scope ? "?scope=" + enc(scope) : ""));
    const at = scope || "";
    const edit = me && me.propose && g.lines.length ? policyEditor(at, g.lines) : null;
    return page([h1("정책"), el("p", { class: "sub" }, (g.scope || "조직") + " 범위에서 어떤 바꿈이 어떤 승인 단계를 거치는지예요. 정책을 고치는 것도 제안이 되어 승인을 거쳐요.")],
      g.lines.length ? policyTable(g.lines) : empty("정책 줄이 없어요", "정책이 없으면 기본 승인 길을 따라요."),
      edit,
      g.lines.length ? el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(g.lines, null, 2))) : null);
  },
  // 항목 고치기·더하기: 바로 쓰지 않고 제안을 낸다(받을지는 서버의 정책이 정한다)
  async edit(id) {
    const { item: it } = await get("/v1/items/" + enc(id));
    return [
      el("nav", { class: "crumb", "aria-label": "위치" }, link("색인", "#/index"), "›", link(it.id, "#/item/" + enc(it.id))),
      el("div", { class: "head" }, el("div", {}, h1("고치기 제안"), el("p", { class: "sub" }, it.id + " (판 " + it.rev + ")을 고치자고 제안해요. 승인되면 바뀌어요."))),
      itemForm({ action: "edit", id: it.id, kind: it.kind, line: it.line, body: it.body || {} }),
    ];
  },
  async new(kind) {
    return [
      el("nav", { class: "crumb", "aria-label": "위치" }, link("색인", "#/index")),
      el("div", { class: "head" }, el("div", {}, h1("더하기 제안"), el("p", { class: "sub" }, "새 항목을 더하자고 제안해요. 승인되면 색인에 줄로 생겨요."))),
      itemForm({ action: "add", kind: kind || "", line: "", body: {} }),
    ];
  },
};

// 버리기 제안: 지우지 않고 버림 상태로 바꾸자고 낸다
function retiring(id) {
  const b = el("button", { type: "button", class: "line" }, "버리기 제안");
  b.onclick = async () => {
    b.disabled = true;
    try { const r = await call("POST", "/v1/proposals", { action: "retire", id, origin: { kind: "hand" } }); location.hash = "#/proposal/" + enc(r.id); }
    catch (x) { b.disabled = false; document.getElementById("ro").replaceChildren(el("p", { class: "bad" }, x.message)); }
  };
  return b;
}

// 제안 그리기: 동작·차례·표·사건을 사람 말로(판정은 서버가 한다)
const TURN = { waiting: ["기다림", "warn"], accepted: ["받음", "ok"], rejected: ["돌려보냄", "bad"], closed: ["닫힘"], blocked: ["막힘", "bad"] };
const DECIDE = { approve: "받음", reject: "돌려보냄" };
const EVENT = { wanted: ["승인 바람", "warn"], overdue: ["기한 지남", "bad"], accepted: ["받음", "ok"], rejected: ["돌려보냄", "bad"], closed: ["닫힘"], "no-policy": ["맞는 정책 없음", "bad"], solo: ["혼자 정함", "warn"] };
const ORIGIN = { said: "사람 말에서", memory: "메모리에서", feedback: "제보에서", hand: "손으로", import: "다른 조직에서" };
const what = (p) => (ACT[p.action] || p.action) + " · " + (p.payload.item ? p.payload.item.id : p.payload.id || (p.action === "policy" ? "정책(" + (p.scope || "조직") + ")" : p.kind));
const NOBODY = "승인할 수 있는 사람이 없어요";
const SOLO = "다른 승인자가 없어 제안한 주인이 혼자 정해요";
const waitingText = (t) => (t.state === "waiting" ? (t.waitingOn.length ? t.waitingOn.join(", ") + (t.solo ? " (혼자 정함)" : "") : NOBODY) + (t.overdue ? " · 기한 지남" : "") : t.reason || (TURN[t.state] || [t.state])[0]);

// 바뀌는 것: 항목은 칸마다 지금·제안(기다리는 동안만 지금이 있다), 정책은 줄 표 둘, 나머지는 한 문장
function changeOf(p, cur, pol) {
  const d = p.payload;
  if (d.item) {
    const now = cur ? { "한 줄": cur.line, "종류": cur.kind, ...cur.body } : {};
    const next = { "한 줄": d.item.line ?? "", "종류": d.item.kind, ...(d.item.body || {}) };
    const keys = [...new Set([...Object.keys(next), ...Object.keys(now)])];
    const same = (k) => JSON.stringify(now[k]) === JSON.stringify(next[k]);
    const rows = keys.map((k) => ({ k, changed: !cur || !same(k) }));
    return [table("바뀌는 것", [
      { name: "칸", role: "key", get: (r) => (r.changed && cur ? el("b", {}, r.k) : r.k) },
      ...(cur ? [{ name: "지금", get: (r) => (r.k in now ? now[r.k] : null) }] : []),
      { name: cur ? "제안" : "제안한 값", role: "main", get: (r) => (r.k in next ? next[r.k] : el("span", { class: "muted" }, "지움")) },
    ], rows), d.from ? el("p", {}, "합쳐서 버리는 것: ", d.from.join(", ")) : null];
  }
  if (p.action === "policy") return [el("p", { class: "muted" }, "제안한 정책"), policyTable(d.lines), pol ? [el("p", { class: "muted" }, "지금 정책"), policyTable(pol.lines)] : null];
  const sentence = { retire: "이 항목을 버려요(지우지 않고 버림 상태로)", enable: "이 항목을 켜요", promote: "이 항목을 " + (d.to || "조직") + " 범위로 올려요" }[p.action];
  return el("p", {}, sentence || p.action, " ", d.id ? idLink(d.id, "#/item/" + enc(d.id)) : null);
}

// 차례: 몇째 단계, 누가 몇 명, 받은 표, 기다리는 사람, 기한. 승인할 사람이 없으면 길을 알려 준다
function turnBox(p, t) {
  if (t.state === "blocked") return el("p", { class: "bad" }, t.reason);
  if (t.state !== "waiting") return el("p", {}, (TURN[t.state] || [t.state])[0], " · ", when(t.at));
  const steps = p.line ? p.line.steps.length : 0;
  return [el("dl", { class: "kv" },
    el("dt", {}, "단계"), el("dd", {}, (t.stage + 1) + " / " + steps + (p.line ? " (정책 줄 " + p.line.id + ")" : "")),
    el("dt", {}, "누가 승인"), el("dd", {}, stepText({ approvers: t.approvers, need: t.need })),
    el("dt", {}, "받은 표"), el("dd", {}, t.have.length ? t.have.join(", ") : "아직 없음"),
    el("dt", {}, "기다리는 사람"), el("dd", {}, t.waitingOn.length ? t.waitingOn.join(", ") + (t.solo ? " (혼자 정함)" : "") : NOBODY),
    t.due ? [el("dt", {}, "기한"), el("dd", {}, when(t.due), t.overdue ? " · 지났어요" : "")] : null),
    t.solo ? el("p", { class: "muted go" }, SOLO + ". 사건 기록에 혼자 정함으로 남고, 사람을 초대하거나 관리 역할의 에이전트를 이으면 그쪽이 승인해요. ", link("사람 ›", "#/people"))
      : t.waitingOn.length ? null : el("p", { class: "muted go" }, "제안한 쪽은 자기 제안을 승인하지 못해요. 사람을 초대하거나 관리 역할의 에이전트를 이어 승인하게 해요. ", link("사람 ›", "#/people"))];
}

// 받음·돌려보냄: 서버가 허락한 것(you)만 그린다. 승인자가 아니어도 조직 주인이면 대신 정한다(기록에 남는다)
function deciding(id, you, t) {
  if (t.state !== "waiting") return null;
  if (!you.vote && !you.onBehalf) return el("p", { class: "muted" }, you.why || "");
  const why = el("input", { id: "vw", type: "text", maxlength: "500", autocomplete: "off", placeholder: "까닭(돌려보낼 때는 꼭)" });
  const behalf = you.onBehalf ? el("input", { id: "vb", type: "checkbox", checked: !you.vote, disabled: !you.vote }) : null;
  const out = el("p", { role: "status" });
  const go = (decision) => async () => {
    const w = why.value.trim();
    if (decision === "reject" && !w) { out.className = "bad"; out.textContent = "돌려보낼 때는 까닭을 적어 주세요."; why.focus(); return; }
    for (const b of buttons) b.disabled = true;
    try {
      await call("POST", "/v1/proposals/" + enc(id) + "/votes", { decision, ...(w ? { why: w } : {}), onBehalf: !!(behalf && behalf.checked) });
      $live.textContent = DECIDE[decision] + "을 냈어요";
      await route();
    } catch (x) { out.className = "bad"; out.textContent = x.message; for (const b of buttons) b.disabled = false; }
  };
  const ok = el("button", { type: "button" }, "받음"), no = el("button", { type: "button", class: "line" }, "돌려보냄");
  ok.onclick = go("approve"); no.onclick = go("reject");
  const buttons = [ok, no];
  return el("div", { class: "decide" }, el("h2", {}, you.vote ? "내 차례" : "조직 주인으로 정하기"),
    el("div", {}, el("label", { for: "vw" }, "까닭"), why),
    behalf ? el("label", { class: "check", for: "vb" }, behalf, " 조직 주인으로 대신 정해요(이 단계를 한 번에 정하고 기록에 남아요)") : null,
    el("div", { class: "acts" }, ok, no), out);
}

// 칸 고치기: 글 칸은 글 그대로, 글이 아닌 칸(목록·묶음·수)은 JSON으로. 칸 이름도 고치고 더한다
function fieldsEditor(body) {
  const box = el("div", { class: "fields" });
  let n = 0;
  const row = (k, v) => {
    const json = v !== undefined && typeof v !== "string";
    const nid = "fn" + n++;
    const name = el("input", { id: nid, type: "text", class: "mono", value: k, placeholder: "칸 이름", autocomplete: "off", spellcheck: "false" });
    const val = el("textarea", { rows: json ? "4" : "2", class: json ? "mono" : undefined, "aria-label": (k || "새 칸") + " 값" + (json ? "(JSON)" : "") });
    val.value = v === undefined ? "" : json ? JSON.stringify(v, null, 2) : v;
    const drop = el("button", { type: "button", class: "ghost", "aria-label": (k || "새 칸") + " 칸 지우기" }, "지우기");
    const r = el("div", { class: "field" }, el("label", { for: nid, class: "sr" }, "칸 이름"), name, val, drop);
    r.dataset.json = json ? "1" : "";
    drop.onclick = () => r.remove();
    return r;
  };
  for (const [k, v] of Object.entries(body)) box.append(row(k, v));
  const more = el("button", { type: "button", class: "line" }, "칸 더하기");
  more.onclick = () => { const r = row("", undefined); box.append(r); r.querySelector("input").focus(); };
  return {
    node: [box, el("div", { class: "acts" }, more)],
    read() {
      const out = {};
      for (const r of box.querySelectorAll(".field")) {
        const k = r.querySelector("input").value.trim(), t = r.querySelector("textarea").value;
        if (!k) continue;
        if (k in out) throw new Error("칸 이름이 겹쳐요: " + k);
        if (r.dataset.json) { try { out[k] = JSON.parse(t); } catch { throw new Error(k + " 칸은 JSON이어야 해요"); } }
        else out[k] = t;
      }
      return out;
    },
  };
}

// 항목 제안 칸: 더하기는 종류·id도 적고, 고치기는 한 줄과 칸만. 낸 뒤에는 그 제안으로 간다
function itemForm(it) {
  const adding = it.action === "add";
  const kind = el("input", { id: "fk", type: "text", required: true, value: it.kind, autocomplete: "off", autocapitalize: "none", spellcheck: "false", pattern: "[a-z0-9][a-z0-9\\-]*", placeholder: "예: principle" });
  const id = el("input", { id: "fi", type: "text", required: true, autocomplete: "off", autocapitalize: "none", spellcheck: "false", class: "mono", placeholder: "예: principle:data.facts-only", "aria-describedby": "fi-note" });
  const line = el("input", { id: "fl", type: "text", required: true, value: it.line || "", maxlength: "500", autocomplete: "off", placeholder: "색인에 보일 한 줄" });
  const fields = fieldsEditor(it.body);
  const go = el("button", { type: "submit" }, "제안하기");
  const out = el("p", { role: "status" });
  const form = el("form", { class: "propose" },
    adding ? [el("div", {}, el("label", { for: "fk" }, "종류"), kind), el("div", {}, el("label", { for: "fi" }, "id"), id, el("small", { id: "fi-note" }, "종류:이름 꼴, 영문 소문자·숫자·. - 로 써요. 한 번 정하면 바꾸지 않아요."))] : null,
    el("div", {}, el("label", { for: "fl" }, "한 줄"), line),
    el("fieldset", {}, el("legend", {}, "본문 칸"), fields.node),
    el("div", { class: "acts" }, go, link("그만두기", adding ? "#/index" : "#/item/" + enc(it.id), "btn line")), out);
  form.onsubmit = async (e) => {
    e.preventDefault();
    out.className = ""; out.textContent = "내는 중";
    go.disabled = true;
    try {
      const item = { id: adding ? id.value.trim() : it.id, kind: adding ? kind.value.trim() : it.kind, line: line.value.trim(), body: fields.read() };
      const r = await call("POST", "/v1/proposals", { action: it.action, item, origin: { kind: "hand" } });
      location.hash = "#/proposal/" + enc(r.id);
    } catch (x) { out.className = "bad"; out.textContent = x.message; go.disabled = false; }
  };
  return form;
}

// 정책 표(사람 말)와 고치기: 단계가 하나 이하인 줄만 웹에서 승인자·수를 고르고, 나머지 줄은 그대로 두고 함께 낸다
function policyTable(lines) {
  return table("정책", [
    { name: "어떤 바꿈", role: "key", get: (l) => matchText(l.match) }, { name: "누가 승인", role: "main", get: (l) => stepsText(l.steps) }, { name: "줄", get: (l) => el("span", { class: "mono" }, l.id) },
  ], lines);
}
const WHO_PICK = { none: "승인 없이 바로", admin: "관리·주인", owner: "주인", person: "아무 사람", agent: "아무 에이전트", scope: "범위 주인" };
const pickOf = (l) => {
  if (!l.steps.length) return "none";
  if (l.steps.length > 1) return null;
  const a = l.steps[0].approvers;
  return a.role || (a.any ? a.any : a.scopeOwner ? "scope" : null);
};
const approversFor = (k) => (k === "admin" || k === "owner" ? { role: k } : k === "person" || k === "agent" ? { any: k } : { scopeOwner: true });
function policyEditor(scope, lines) {
  const rows = lines.map((l, i) => {
    const pick = pickOf(l);
    if (!pick) return { l, read: () => l, node: el("div", { class: "pline" }, el("b", {}, matchText(l.match)), el("p", { class: "muted" }, stepsText(l.steps), " · 여러 단계라 웹에서는 그대로 둬요")) };
    const who = el("select", { id: "pw" + i }, Object.entries(WHO_PICK).map(([k, v]) => el("option", { value: k, selected: k === pick }, v)));
    const need = el("input", { id: "pn" + i, type: "number", min: "1", max: "20", value: l.steps[0] ? (l.steps[0].need === "all" ? "1" : l.steps[0].need) : "1", inputmode: "numeric" });
    const all = el("input", { id: "pa" + i, type: "checkbox", checked: !!l.steps[0] && l.steps[0].need === "all" });
    const sync = () => { need.disabled = who.value === "none" || all.checked; all.disabled = who.value === "none"; };
    who.onchange = sync; all.onchange = sync; sync();
    const read = () => {
      if (who.value === "none") return { ...l, steps: [] };
      const n = Number(need.value);
      if (!all.checked && !(Number.isInteger(n) && n >= 1)) throw new Error(matchText(l.match) + ": 몇 명은 1 이상의 정수예요");
      return { ...l, steps: [{ ...(l.steps[0] || {}), approvers: approversFor(who.value), need: all.checked ? "all" : n }] };
    };
    return { l, read, node: el("fieldset", { class: "pline" }, el("legend", {}, matchText(l.match)),
      el("div", {}, el("label", { for: "pw" + i }, "누가 승인"), who), el("div", {}, el("label", { for: "pn" + i }, "몇 명"), need),
      el("label", { class: "check", for: "pa" + i }, all, " 모두"),
      l.steps[0] && l.steps[0].deadline ? el("small", {}, "기한(" + span(l.steps[0].deadline.seconds) + " 지나면 " + THEN[l.steps[0].deadline.then] + ")은 그대로 둬요") : null) };
  });
  const go = el("button", { type: "submit" }, "정책 고치기 제안");
  const out = el("p", { role: "status" });
  const form = el("form", { class: "policy-edit" }, rows.map((r) => r.node), el("div", { class: "acts" }, go), out);
  form.onsubmit = async (e) => {
    e.preventDefault();
    out.className = ""; out.textContent = "내는 중"; go.disabled = true;
    try {
      const next = rows.map((r) => r.read());
      if (JSON.stringify(next) === JSON.stringify(lines)) throw new Error("바꾼 것이 없어요");
      const r = await call("POST", "/v1/proposals", { action: "policy", scope, lines: next, origin: { kind: "hand" } });
      location.hash = "#/proposal/" + enc(r.id);
    } catch (x) { out.className = "bad"; out.textContent = x.message; go.disabled = false; }
  };
  return el("details", { class: "edit" }, el("summary", {}, "정책 고치기"), el("p", { class: "muted" }, "고친 정책은 제안이 되어 지금 정책의 승인(정책 고치기 줄)을 거쳐요."), form);
}

// 초대: 만들기 칸(역할은 서버가 허락한 것만, me.give)과 보낸 초대들. 만든 링크는 이때 한 번만 보인다
const INVITE_STATE = { open: ["열림", "warn"], used: ["받음", "ok"], revoked: ["거둠"], expired: ["끝남", "bad"] };
function inviting(invites) {
  const who = el("input", { id: "iw", type: "text", required: true, maxlength: "100", autocomplete: "off", autocapitalize: "none", spellcheck: "false", pattern: "[a-z0-9][a-z0-9._\\-]*", placeholder: "예: minji", "aria-describedby": "iw-note" });
  const role = el("select", { id: "ir" }, me.give.map((r) => el("option", { value: r }, ROLE[r] || r)));
  const go = el("button", { type: "submit" }, "초대 링크 만들기");
  const out = el("div", { role: "status" });
  const form = el("form", { class: "invite" },
    el("div", {}, el("label", { for: "iw" }, "계정 이름"), who), el("div", {}, el("label", { for: "ir" }, "역할"), role), go);
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true; out.replaceChildren("만드는 중");
    try {
      const r = await call("POST", "/v1/invites", { who: who.value.trim(), role: role.value });
      const url = location.origin + "/web#invite=" + r.token;
      const copy = el("button", { type: "button", class: "line" }, "복사");
      copy.onclick = async () => { try { await navigator.clipboard.writeText(url); copy.textContent = "복사했어요"; } catch { copy.textContent = "직접 골라 복사해요"; } };
      out.replaceChildren(el("div", { class: "made" }, el("b", {}, r.invite.who + "에게 보낼 링크"),
        el("code", { class: "mono" }, url), el("div", { class: "acts" }, copy),
        el("small", {}, "이 링크는 지금만 보여요. ", when(r.invite.expiresAt), "까지 한 번 쓸 수 있어요. 받은 사람은 Emer로 로그인해 들어와요.")));
      who.value = "";
      list.replaceChildren(drawInvites([r.invite, ...shown]));
    } catch (x) { out.replaceChildren(el("p", { class: "bad" }, x.message)); }
    go.disabled = false;
  };
  let shown = invites;
  const list = el("div");
  function drawInvites(rows) {
    shown = rows;
    return rows.length ? table("초대", [
      { name: "계정", role: "key", get: (i) => el("span", { class: "mono" }, i.who) },
      { name: "역할", get: (i) => ROLE[i.role] || i.role },
      { name: "상태", role: "main", get: (i) => tag(...(INVITE_STATE[i.state] || [i.state])) },
      { name: "기한", get: (i) => when(i.expiresAt) },
      { name: "다루기", get: (i) => (i.state === "open" ? revoke(i) : null) },
    ], rows) : empty("보낸 초대가 없어요", "위에서 계정 이름과 역할을 골라 링크를 만들어 보내요.");
  }
  const revoke = (i) => {
    const b = el("button", { type: "button", class: "line" }, "거두기");
    b.onclick = async () => {
      b.disabled = true;
      try { const r = await call("DELETE", "/v1/invites/" + enc(i.id)); list.replaceChildren(drawInvites(shown.map((x) => (x.id === i.id ? r.invite : x)))); $live.textContent = i.who + " 초대를 거뒀어요"; }
      catch (x) { b.disabled = false; $live.textContent = x.message; }
    };
    return b;
  };
  list.replaceChildren(drawInvites(invites));
  return [el("h2", {}, "초대"), form, el("small", { id: "iw-note" }, "계정 이름은 영문 소문자·숫자로 시작하고 . _ - 까지 써요. 받은 사람이 이 이름으로 들어와요."), out, list];
}

// 에이전트 열쇠 한 번 보여 주기: 원문은 이때만 받는다. 에이전트 자리에 넣을 두 줄과 확인 명령
function keyBox(who, k) {
  const env = "NEURON_URL=" + location.origin + "\nNEURON_KEY=" + k;
  const copy = el("button", { type: "button", class: "line" }, "복사");
  copy.onclick = async () => { try { await navigator.clipboard.writeText(env); copy.textContent = "복사했어요"; } catch { copy.textContent = "직접 골라 복사해요"; } };
  return el("div", { class: "made" }, el("b", {}, who + "의 열쇠"),
    el("pre", { class: "mono" }, env), el("div", { class: "acts" }, copy),
    el("small", {}, "이 열쇠는 지금만 보여요. 에이전트 자리의 환경에 두 줄을 넣고, 확인은 ",
      el("code", { class: "mono" }, 'curl -H "Authorization: Bearer $NEURON_KEY" $NEURON_URL/v1/me'), "로 해요. 새면 아래에서 끊어요."));
}

// 에이전트 열쇠 목록(원문 없음): 끊기는 서버가 판정한다
const KEY_STATE = { live: ["씀", "ok"], cut: ["끊음"] };
function agentKeys(rows) {
  const box = el("div");
  let shown = rows;
  const draw = () => box.replaceChildren(shown.length ? table("에이전트 열쇠", [
    { name: "에이전트", role: "key", get: (k) => el("span", { class: "mono" }, k.who) },
    { name: "열쇠", get: (k) => el("span", { class: "mono" }, k.id) },
    { name: "상태", role: "main", get: (k) => tag(...KEY_STATE[k.revokedAt ? "cut" : "live"]) },
    { name: "낸 때", get: (k) => when(k.createdAt) },
    { name: "다루기", get: (k) => (k.revokedAt ? null : cut(k)) },
  ], shown) : empty("낸 열쇠가 없어요", "위에서 에이전트를 이으면 첫 열쇠가 생겨요."));
  const cut = (k) => {
    const b = el("button", { type: "button", class: "line" }, "끊기");
    b.onclick = async () => {
      b.disabled = true;
      try { const r = await call("DELETE", "/v1/keys/" + enc(k.id)); shown = shown.map((x) => (x.id === k.id ? r.key : x)); draw(); $live.textContent = k.who + "의 열쇠를 끊었어요"; }
      catch (x) { b.disabled = false; $live.textContent = x.message; }
    };
    return b;
  };
  draw();
  return { box, add(k) { shown = [k, ...shown]; draw(); } };
}

// 에이전트 잇기: 계정 이름·역할(서버가 허락한 것만, me.give)로 에이전트 구성원을 만들고 첫 열쇠를 한 번 보여 준다
function connecting(keyList) {
  const who = el("input", { id: "aw", type: "text", required: true, maxlength: "100", autocomplete: "off", autocapitalize: "none", spellcheck: "false", pattern: "[a-z0-9][a-z0-9._\\-]*", placeholder: "예: review-bot", "aria-describedby": "aw-note" });
  const role = el("select", { id: "ar" }, me.give.map((r) => el("option", { value: r }, ROLE[r] || r)));
  const go = el("button", { type: "submit" }, "에이전트 잇기");
  const out = el("div", { role: "status" });
  const form = el("form", { class: "invite agent" },
    el("div", {}, el("label", { for: "aw" }, "에이전트 이름"), who), el("div", {}, el("label", { for: "ar" }, "역할"), role), go);
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true; out.replaceChildren("잇는 중");
    try {
      const r = await call("POST", "/v1/agents", { who: who.value.trim(), role: role.value });
      out.replaceChildren(keyBox(r.agent.who, r.key));
      keyList.add({ id: r.keyId, who: r.agent.who, createdAt: new Date().toISOString(), revokedAt: null });
      who.value = "";
    } catch (x) { out.replaceChildren(el("p", { class: "bad" }, x.message)); }
    go.disabled = false;
  };
  return [el("h2", {}, "에이전트 잇기"), form, el("small", { id: "aw-note" }, "에이전트도 구성원이에요. 열쇠로 이 조직의 원칙을 읽고, 역할만큼 바꿈을 제안해요."), out, keyList.box];
}

// 초대 받기: 로그인한 세션으로 받는다. 로그인이 없으면 로그인을 다녀와 다시 여기로 온다(글은 이 탭에 남는다)
async function accepting(token) {
  try {
    const r = await call("POST", "/web/auth/invite", { token });
    sessionStorage.removeItem(INVITE);
    localStorage.setItem(ORG, r.org);
    me = null; location.hash = "#/index";
    return true;
  } catch (e) {
    if (e.status === 401 && e.login) { gate("초대를 받았어요. Emer로 로그인하면 이 조직에 들어가요.", e.login, true); return false; }
    sessionStorage.removeItem(INVITE);
    const next = el("button", { type: "button" }, "계속");
    next.onclick = () => { location.hash = "#/index"; route(); };
    $m.replaceChildren(el("section", { class: "state bad", role: "alert" }, h1("초대를 받지 못했어요"), el("p", {}, e.message), el("div", { class: "acts" }, next)));
    $nav.hidden = true; me = null; drawMe();
    return false;
  }
}

// 여러 조직에 든 사람: 서버가 알린 조직들(orgs)에서 하나를 고른다
function choosing(orgs) {
  localStorage.removeItem(ORG);
  $m.replaceChildren(el("section", { class: "gate", "aria-labelledby": "gate-h" },
    el("h1", { id: "gate-h", tabindex: "-1" }, "어느 조직을 열까요"),
    el("p", {}, "로그인한 계정이 여러 조직에 들어 있어요. 나가기를 누르면 다시 골라요."),
    el("ul", { class: "orgs" }, orgs.map((o) => {
      const b = el("button", { type: "button", class: "line" }, o.name || o.id);
      b.onclick = () => { localStorage.setItem(ORG, o.id); me = null; route(); };
      return el("li", {}, b);
    }))));
  $nav.hidden = true; $out.hidden = false; me = null; drawMe();
}

function gate(note, login, keyless) {
  const input = el("input", { id: "k", type: "password", autocomplete: "off", required: true, placeholder: "nk_로 시작하는 열쇠", "aria-describedby": "k-note" });
  const form = el("form", {}, el("div", {}, el("label", { for: "k" }, "열쇠"), input), el("button", { type: "submit" }, "열기"));
  form.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) return; sessionStorage.setItem(KEY, v); input.value = ""; me = null; route(); };
  $m.replaceChildren(el("section", { class: "gate", "aria-labelledby": "gate-h" },
    el("h1", { id: "gate-h", tabindex: "-1" }, login ? "로그인" : "열쇠로 열기"),
    el("p", {}, note || (login ? "조직의 원칙·규칙·메모리를 읽는 곳이에요. Emer로 로그인하거나 받은 열쇠를 넣어 열어요." : "조직의 원칙·규칙·메모리를 읽는 곳이에요. 받은 열쇠를 넣어 열어요.")),
    login ? el("div", { class: "acts" }, link("Emer로 로그인", login, "btn")) : null,
    login && !keyless ? el("p", { class: "or" }, "또는 열쇠로") : null,
    keyless ? null : [form, el("small", { id: "k-note" }, "열쇠는 이 탭에만 두고, 탭을 닫거나 '나가기'를 누르면 지워요.")]));
  $nav.hidden = true; $out.hidden = true; me = null; drawMe();
  if (!login) input.focus();
}

// 로그인했지만 어느 조직에도 없는 번호: 서버가 만들 길(found)을 알렸을 때만 그린다. 만들면 그 조직의 주인으로 다시 읽는다
function founding(path) {
  const input = el("input", { id: "o", type: "text", required: true, maxlength: "60", autocomplete: "organization", placeholder: "회사·팀 이름" });
  const note = el("p", { role: "status" });
  const go = el("button", { type: "submit" }, "새 조직 만들기");
  const form = el("form", {}, el("div", {}, el("label", { for: "o" }, "조직 이름"), input), go);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    go.disabled = true; note.textContent = "만드는 중";
    try {
      const b = await call("POST", path, { name });
      localStorage.setItem(ORG, b.org);
      location.hash = "#/index"; me = null; route();
    } catch (x) { note.textContent = x.message; go.disabled = false; }
  };
  $m.replaceChildren(el("section", { class: "gate", "aria-labelledby": "gate-h" },
    el("h1", { id: "gate-h", tabindex: "-1" }, "조직이 아직 없어요"),
    el("p", {}, "로그인한 계정이 든 조직이 없어요. 새 조직을 만들면 그 조직의 주인이 되고, 다른 조직의 것은 보이지 않아요. 다른 조직에 들어가려면 그 조직에서 초대를 받아요."),
    form, note));
  $nav.hidden = true; $out.hidden = false; me = null; drawMe();
}

function loading() {
  const rows = Array.from({ length: 6 }, () => el("div", { class: "skel-row" }, el("span", { class: "skel" }), el("span", { class: "skel" }), el("span", { class: "skel" })));
  $m.replaceChildren(el("div", { "aria-busy": "true" }, el("h1", { class: "sr" }, "불러오는 중"), el("span", { class: "skel h" }), ...rows));
  $live.textContent = "불러오는 중";
}

function failed(e) {
  if (e.status === 401) {
    const had = key();
    sessionStorage.removeItem(KEY);
    if (e.found && !had) return founding(e.found);
    if (e.orgs && !had) return choosing(e.orgs);
    return gate(had ? "열쇠가 맞지 않거나 끝났어요. 다시 넣어 주세요." : undefined, e.login);
  }
  const retry = el("button", { type: "button" }, "다시 하기");
  retry.onclick = route;
  const title = e.status === 403 ? "이 열쇠로는 볼 수 없어요" : e.status === 404 ? "찾는 것이 없어요" : "불러오지 못했어요";
  $m.replaceChildren(el("section", { class: "state bad", role: "alert" }, h1(title), el("p", {}, e.message + (e.status ? " (" + e.status + ")" : "")),
    el("div", { class: "acts" }, retry, link("색인으로", "#/index", "btn line"))));
}

async function route() {
  $nav.hidden = false; $out.hidden = false;
  const [name, arg] = location.hash.replace(/^#\//, "").split("/");
  const view = views[name] ? name : "index";
  for (const a of $nav.querySelectorAll("a")) {
    if (a.dataset.view.split(" ").includes(view)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  loading();
  const invite = sessionStorage.getItem(INVITE);
  if (invite && !key() && !(await accepting(invite))) return;
  try {
    if (!me) { me = await get("/v1/me"); drawMe(); }
    const nodes = await views[view](arg ? decodeURIComponent(arg) : undefined);
    $m.replaceChildren(...[nodes].flat(Infinity).filter((n) => n !== null && n !== undefined));
    document.title = ($m.querySelector("h1")?.textContent || "neuron") + " · neuron";
    if ($live.textContent === "불러오는 중") $live.textContent = "다 불러왔어요";
  } catch (e) { failed(e); }
  if (!$m.contains(document.activeElement)) $m.querySelector("h1")?.focus({ preventScroll: true });
}
// 나가기: 탭의 열쇠를 지우고 로그인 세션도 닫는다(로그인을 달지 않은 서버의 404는 상관없다)
$out.onclick = async () => { sessionStorage.removeItem(KEY); localStorage.removeItem(ORG); me = null; await fetch("/web/auth/logout", { method: "POST" }).catch(() => {}); route(); };
// 초대 링크로 왔으면 글을 이 탭에 옮기고 주소에서 걷는다(주소창·방문 기록에 남지 않게)
const came = /^#invite=([\w-]+)$/.exec(location.hash);
if (came) { sessionStorage.setItem(INVITE, came[1]); history.replaceState(null, "", location.pathname + "#/index"); }
window.onhashchange = route;
route();
