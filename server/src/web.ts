/**
 * 웹 읽기 껍데기(걸음 3 임시 길): 같은 서버가 화면의 글·스크립트·꾸밈만 열쇠 없이 내준다. 껍데기에는 데이터가 없다.
 * 데이터는 화면이 사람이 넣은 열쇠로 이미 있는 GET /v1/*만 불러 받는다: API는 하나, 판단은 서버(문·DB)에 있고 화면은 그리기만 한다.
 * 열쇠는 탭의 sessionStorage에만 두고 주소에 싣지 않는다. 받은 글은 모두 textContent로 넣는다(항목 글이 스크립트가 되지 않게, CSP도 같은 뜻).
 * Emer 로그인(걸음 2.5)이 오면 열쇠 넣기만 로그인으로 갈아 끼운다.
 * @intent principle:code.one-api@1 principle:code.server-judges@1
 */
import type { ServerResponse } from "node:http";

const PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>neuron</title><link rel="stylesheet" href="/web/app.css"></head>
<body>
<header><b>neuron</b>
<nav><a href="#/index">색인</a><a href="#/proposals">제안</a><a href="#/events">사건</a><a href="#/policy">정책</a></nav>
<form id="key"><input id="k" type="password" placeholder="열쇠" autocomplete="off"><button>열기</button><button type="button" id="out">닫기</button></form>
</header>
<main id="m"></main>
<script src="/web/app.js"></script>
</body></html>
`;

const CSS = `body{font:14px/1.5 system-ui,sans-serif;margin:0;color:#222;background:#fafafa}
header{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;padding:.5rem 1rem;background:#fff;border-bottom:1px solid #ddd}
nav a{margin-right:.75rem}main{padding:1rem}table{border-collapse:collapse;width:100%;background:#fff}
td,th{border:1px solid #e3e3e3;padding:.3rem .5rem;text-align:left;vertical-align:top}th{background:#f2f2f2}
pre{background:#fff;border:1px solid #e3e3e3;padding:.5rem;overflow:auto;white-space:pre-wrap}.err{color:#b00}.dim{color:#777}
@media (prefers-color-scheme:dark){body{background:#151515;color:#ddd}header,table,pre{background:#1e1e1e;border-color:#333}td,th{border-color:#333}th{background:#262626}a{color:#8ab4f8}}
`;

/** 화면 스크립트: 길(#/…)마다 GET 하나나 둘을 부르고 표로 그린다. 판정은 하지 않는다 */
const JS = `"use strict";
const $m = document.getElementById("m"), KEY = "neuron-key";
const key = () => sessionStorage.getItem(KEY);
document.getElementById("key").onsubmit = (e) => { e.preventDefault(); const v = document.getElementById("k").value.trim(); if (v) sessionStorage.setItem(KEY, v); document.getElementById("k").value = ""; route(); };
document.getElementById("out").onclick = () => { sessionStorage.removeItem(KEY); route(); };
const el = (tag, text, attrs) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = String(text); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };
const link = (text, href) => el("a", text, { href });
const json = (v) => el("pre", JSON.stringify(v, null, 2));
function table(head, rows) {
  const t = el("table"), h = el("tr");
  for (const c of head) h.append(el("th", c));
  t.append(h);
  for (const r of rows) { const tr = el("tr"); for (const c of r) { const td = el("td"); td.append(c instanceof Node ? c : document.createTextNode(c === null || c === undefined ? "" : typeof c === "object" ? JSON.stringify(c) : String(c))); tr.append(td); } t.append(tr); }
  return t;
}
async function get(path) {
  const r = await fetch(path, { headers: { authorization: "Bearer " + key() } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status + " " + (body.error || (body.reason ? body.reason : "막혔어요")));
  return body;
}
const show = (...nodes) => { $m.replaceChildren(...nodes); };
const enc = encodeURIComponent;
const views = {
  async index(kind) {
    const { lines } = await get("/v1/index" + (kind ? "?kind=" + enc(kind) : ""));
    show(el("h2", "색인" + (kind ? " · " + kind : "")), el("p", "에이전트가 늘 받는 줄이에요(본문은 항목을 눌러 봐요). " + lines.length + "줄", { class: "dim" }),
      table(["id", "종류", "한 줄", "판", "상태", "출처"], lines.map((l) => [link(l.id, "#/item/" + enc(l.id)), link(l.kind, "#/index/" + enc(l.kind)), l.line, l.rev, l.state, l.source])));
  },
  async item(id) {
    const [g, out, all] = await Promise.all([get("/v1/items/" + enc(id)), get("/v1/links/" + enc(id)), get("/v1/links")]);
    const it = g.item, inn = all.links.filter((l) => l.to === id);
    show(el("h2", it.id), table(["종류", "한 줄", "판", "범위"], [[it.kind, it.line, it.rev, it.scope]]),
      el("h3", "본문"), json(it.body),
      el("h3", "나가는 관계"), table(["이름", "어디로", "판"], out.links.map((l) => [l.name, link(l.to, "#/item/" + enc(l.to)), l.rev])),
      el("h3", "들어오는 관계"), table(["어디서", "이름", "판"], inn.map((l) => [link(l.from, "#/item/" + enc(l.from)), l.name, l.rev])));
  },
  async proposals() {
    const { proposals } = await get("/v1/proposals");
    show(el("h2", "제안"), table(["id", "동작", "종류", "범위", "누가", "상태", "누구 차례"], proposals.map(({ proposal: p, turn: t }) =>
      [link(p.id, "#/proposal/" + enc(p.id)), p.action, p.kind, p.scope, p.by, t.state, t.state === "waiting" ? t.waitingOn.join(", ") + (t.overdue ? " (늦음)" : "") : t.reason || ""])));
  },
  async proposal(id) {
    const g = await get("/v1/proposals/" + enc(id));
    show(el("h2", "제안 " + id), el("h3", "차례"), json(g.turn), el("h3", "표"), table(["단계", "누가", "결정", "까닭", "대신", "때"], g.votes.map((v) => [v.stage, v.who, v.decision, v.why, v.onBehalf ? "예" : "", v.at])),
      el("h3", "제안"), json(g.proposal), link("이 제안의 사건", "#/events/" + enc(id)));
  },
  async events(proposal) {
    const { events } = await get("/v1/events" + (proposal ? "?proposal=" + enc(proposal) : ""));
    show(el("h2", "사건" + (proposal ? " · " + proposal : "")), table(["차례", "종류", "제안", "단계", "때", "값"], events.map((e) => [e.seq, e.kind, link(e.proposal, "#/proposal/" + enc(e.proposal)), e.stage, e.at, e.data])));
  },
  async policy(scope) {
    const g = await get("/v1/policy" + (scope ? "?scope=" + enc(scope) : ""));
    show(el("h2", "정책 · " + (g.scope || "조직")), table(["줄", "맞춤", "단계"], g.lines.map((l) => [l.id, l.match, l.steps])));
  },
};
async function route() {
  if (!key()) return show(el("p", "열쇠를 넣어 열어요. 열쇠는 이 탭에만 두고 닫으면 지워요."));
  const [name, arg] = location.hash.replace(/^#\\//, "").split("/");
  const v = views[name] || views.index;
  show(el("p", "읽는 중…", { class: "dim" }));
  try { await v(arg ? decodeURIComponent(arg) : undefined); } catch (e) { show(el("p", e.message, { class: "err" })); }
}
window.onhashchange = route;
route();
`;

const FILES: Record<string, { type: string; body: string }> = {
  "/web": { type: "text/html; charset=utf-8", body: PAGE },
  "/web/": { type: "text/html; charset=utf-8", body: PAGE },
  "/web/app.js": { type: "text/javascript; charset=utf-8", body: JS },
  "/web/app.css": { type: "text/css; charset=utf-8", body: CSS },
};
/** 껍데기 길이면 내주고 true, 아니면 false(그 길은 API가 받는다). GET·HEAD만 */
export function serveWeb(path: string, method: string | undefined, res: ServerResponse): boolean {
  const f = FILES[path];
  if (!f || (method !== "GET" && method !== "HEAD")) return false;
  res.writeHead(200, {
    "content-type": f.type,
    "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "no-cache",
  });
  res.end(method === "HEAD" ? undefined : f.body);
  return true;
}
