"use strict";
// neuron 웹 화면: 길(#/…)마다 GET /v1/*를 부르고 그리기만 한다. 판정은 서버가 한다.
// 받은 글은 모두 textContent로 넣는다(항목 글이 스크립트가 되지 않게, CSP도 같은 뜻).
// 열쇠는 이 탭의 sessionStorage에만 두고 주소에 싣지 않는다. 열쇠가 없으면 로그인 세션 쿠키(HttpOnly)로 부른다.
// 로그인 단추는 서버가 401에 로그인 길(login)을 알렸을 때만 그린다.
// 여러 조직에 든 사람은 고른 조직 id를 이 브라우저(localStorage)에 두고 neuron-org 머리로 싣는다(비밀이 아니다).
// 초대 글(#invite=…)은 주소에서 곧 걷어 이 탭에만 두고, 로그인을 다녀와서 받는다.
const KEY = "neuron-key", ORG = "neuron-org", INVITE = "neuron-invite";
const $m = document.getElementById("m"), $live = document.getElementById("live");
const $nav = document.getElementById("nav"), $out = document.getElementById("out"), $me = document.getElementById("me");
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
function drawMe() {
  $me.hidden = !me;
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
    return page([h1("색인"), el("p", { class: "sub" }, "에이전트가 늘 받는 줄이에요. 줄을 누르면 본문과 관계를 봐요.")],
      me && me.first.some((s) => !s.done) ? firstPath(me.first) : null,
      all.length ? el("div", { class: "tools" },
        el("div", { class: "find" }, el("label", { for: "find" }, "찾기"), find),
        el("nav", { class: "filters", "aria-label": "종류" }, chip("모두", all.length, "#/index", !kind), kinds.map((k) => chip(k, all.filter((l) => l.kind === k).length, "#/index/" + enc(k), k === kind)))) : null,
      body);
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
        el("div", { class: "meta" }, el("span", { class: "mono" }, it.id), el("span", { class: "tag" }, [it.kind, "판 " + it.rev, it.scope ? "범위 " + it.scope : null].filter(Boolean).join(" · "))))),
      section("본문", fields.length, el("dl", { class: "kv" }, fields.map(([k, v]) => [el("dt", {}, k), el("dd", {}, text(v))])), false),
      section("나가는 관계", out.links.length, rel(out.links, (l) => l.to)),
      section("들어오는 관계", inn.length, rel(inn, (l) => l.from)),
      el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(it, null, 2))),
    ];
  },
  async proposals() {
    const { proposals } = await get("/v1/proposals");
    const tone = (s) => (s === "waiting" ? "warn" : s === "applied" || s === "approved" ? "ok" : s === "rejected" || s === "blocked" ? "bad" : undefined);
    return page([h1("제안"), el("p", { class: "sub" }, "원천을 바꾸려는 제안과 지금 누구 차례인지예요.")],
      proposals.length ? table("제안", [
        { name: "id", role: "key", get: (x) => idLink(x.proposal.id, "#/proposal/" + enc(x.proposal.id)) },
        { name: "동작", get: (x) => x.proposal.action },
        { name: "종류", get: (x) => tag(x.proposal.kind) },
        { name: "누가", get: (x) => x.proposal.by },
        { name: "상태", get: (x) => tag(x.turn.state, tone(x.turn.state)) },
        { name: "누구 차례", get: (x) => (x.turn.state === "waiting" ? x.turn.waitingOn.join(", ") + (x.turn.overdue ? " · 늦음" : "") : x.turn.reason || "") },
      ], proposals, true) : empty("열린 제안이 없어요", "에이전트나 사람이 원천을 바꾸자고 하면 여기에 차례와 함께 보여요."));
  },
  async proposal(id) {
    const g = await get("/v1/proposals/" + enc(id));
    const p = g.proposal, t = g.turn;
    return [
      el("nav", { class: "crumb", "aria-label": "위치" }, link("제안", "#/proposals")),
      el("div", { class: "head" }, el("div", {}, h1(p.action + " · " + p.kind), el("div", { class: "meta" }, el("span", { class: "mono" }, p.id), tag(t.state), el("span", {}, "누가 " + p.by), when(p.createdAt)))),
      el("h2", {}, "차례"),
      el("dl", { class: "kv" }, Object.entries(t).map(([k, v]) => [el("dt", {}, k), el("dd", {}, text(v))])),
      el("h2", {}, "표 " + g.votes.length),
      g.votes.length ? table("표", [
        { name: "단계", get: (v) => v.stage }, { name: "누가", get: (v) => v.who }, { name: "결정", get: (v) => tag(v.decision, v.decision === "approve" ? "ok" : "bad") },
        { name: "까닭", role: "main", get: (v) => v.why }, { name: "때", get: (v) => when(v.at) },
      ], g.votes) : el("p", { class: "muted" }, "아직 표가 없어요"),
      el("p", {}, link("이 제안의 사건 보기", "#/events/" + enc(id))),
      el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(p, null, 2))),
    ];
  },
  async events(proposal) {
    const { events } = await get("/v1/events" + (proposal ? "?proposal=" + enc(proposal) : ""));
    return page([h1("사건"), el("p", { class: "sub" }, proposal ? "제안 " + proposal + "에 일어난 일이에요." : "제안과 판정에 일어난 일을 차례대로 남겨요.")],
      events.length ? table("사건", [
        { name: "차례", num: true, get: (e) => e.seq }, { name: "종류", role: "main", get: (e) => tag(e.kind) },
        { name: "제안", get: (e) => (e.proposal ? idLink(e.proposal, "#/proposal/" + enc(e.proposal)) : null) },
        { name: "단계", get: (e) => e.stage }, { name: "때", get: (e) => when(e.at) },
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
  async policy(scope) {
    const g = await get("/v1/policy" + (scope ? "?scope=" + enc(scope) : ""));
    return page([h1("정책"), el("p", { class: "sub" }, (g.scope || "조직") + " 범위에서 어떤 바꿈이 어떤 승인 단계를 거치는지예요.")],
      g.lines.length ? table("정책", [
        { name: "어떤 바꿈", role: "key", get: (l) => matchText(l.match) }, { name: "누가 승인", role: "main", get: (l) => stepsText(l.steps) }, { name: "줄", get: (l) => l.id },
      ], g.lines) : empty("정책 줄이 없어요", "정책이 없으면 기본 승인 길을 따라요."),
      g.lines.length ? el("details", {}, el("summary", {}, "받은 그대로 보기(JSON)"), el("pre", {}, JSON.stringify(g.lines, null, 2))) : null);
  },
};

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
