/**
 * 웹 읽기 껍데기(걸음 3): 같은 서버가 화면의 글·스크립트·꾸밈만 열쇠 없이 내준다. 껍데기에는 데이터가 없다.
 * 데이터는 화면이 사람이 넣은 열쇠로 이미 있는 GET /v1/*만 불러 받는다: API는 하나, 판단은 서버(문·DB)에 있고 화면은 그리기만 한다.
 * 열쇠는 탭의 sessionStorage에만 두고 주소에 싣지 않는다. 받은 글은 모두 React 글로 넣는다(항목 글이 스크립트가 되지 않게, CSP도 같은 뜻).
 * 화면은 server/web/src(React·Astryx·Hairline)를 묶은 server/web/dist/app.js·app.css다(npm run build:web, server/scripts/build-web.ts).
 * @intent principle:code.one-api@1 principle:code.server-judges@1
 */
import { readFileSync, readdirSync } from "node:fs";
import type { ServerResponse } from "node:http";

/**
 * 화면 파일은 server/web/에 있다(원본 server/src와 묶음 server/dist가 같은 깊이라 "../web/"이 둘 다 맞다). 묶은 스크립트·꾸밈은 그 아래 dist/.
 * emer.tokens.css는 brander 정본(brand/emer/tokens/emer.tokens.css, main 53c3182)의 사본이다: 손으로 고치지 않고 brander가 바뀜을 알리면 갈아 끼운다(대화 b6b70410e98a174c0770 차례 28)
 * 쪽은 나눠 부르는 조각(dist/chunks/*.js)이다: 띄울 때 그 폴더의 파일 이름을 그대로 길로 올린다(이름은 묶음이 지은 것이라 바깥 값이 길을 고르지 않는다).
 * 서버를 띄울 때 한 번 읽는다: 파일이 없으면(묶지 않았으면) 띄우기에서 분명히 멈춘다(principle:data.fail-loudly)
 */
const DIR = new URL("../web/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, DIR), "utf8");
const HTML = "text/html; charset=utf-8", JS = "text/javascript; charset=utf-8";
const FILES: Record<string, { type: string; body: string }> = (() => {
  const page = read("index.html");
  const chunks = readdirSync(new URL("dist/chunks/", DIR)).filter((n) => n.endsWith(".js"))
    .map((n) => [`/web/chunks/${n}`, { type: JS, body: read(`dist/chunks/${n}`) }] as const);
  return {
    ...Object.fromEntries(chunks),
    "/web": { type: HTML, body: page },
    "/web/": { type: HTML, body: page },
    "/web/app.js": { type: JS, body: read("dist/app.js") },
    "/web/app.css": { type: "text/css; charset=utf-8", body: read("dist/app.css") },
    "/web/emer.tokens.css": { type: "text/css; charset=utf-8", body: read("emer.tokens.css") },
  };
})();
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
