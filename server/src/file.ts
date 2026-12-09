/**
 * 파일 하나 꼴 입구(걸음 2 견줌): 폴더 하나(PGlite)에 같은 마이그레이션·같은 문을 열어 이 기기(127.0.0.1)에서만 받는다.
 * 서비스 꼴(main.ts serve)과 같은 문·같은 HTTP·같은 그리기(POST /v1/renders)라, 자리는 주소만 바꿔(NEURON_SERVICE_URL, --key-env) 같은 render sync·render diff를 돌린다.
 * 열쇠 원문은 NEURON_KEY로 받아 해시만 둔다. 같은 폴더를 다시 열면 이미 있는 열쇠는 그대로 쓴다(데이터가 남는 것이 이 꼴의 뜻이다).
 * 이미지 묶음(build:server)에는 넣지 않는다: PGlite는 wasm 파일을 제 꾸러미에서 읽어 한 파일로 묶이지 않는다
 * 돌리기: `NEURON_KEY=<32자 넘는 원문> PORT=8090 npx tsx server/src/file.ts <폴더>`
 * @intent principle:code.one-engine@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import { pathToFileURL } from "node:url";
import { door } from "./door";
import { httpServer, type Renderer } from "./http";
import { migrate } from "./migrate";
import { openPglite } from "./pglite";

/** 파일 하나 꼴의 조직: 기기 하나에 조직 하나 */
export const FILE_ORG = "local";

/** 폴더를 열어 마이그레이션하고, 열쇠가 처음이면 조직과 서비스 열쇠를 둔 뒤 HTTP 문을 만든다(듣기는 부르는 쪽이). render를 주면 그리기(POST /v1/renders)도 받는다 */
export async function openFile(dir: string, raw: string, render?: Renderer): Promise<{ server: Server; ran: string[]; issued: boolean; close(): Promise<void> }> {
  const p = await openPglite(dir);
  const ran = await migrate(p.owner);
  const sql = await p.asRole();
  const d = door(sql);
  const known = await d.callerOfKey(raw);
  if (!known) {
    await d.createOrg(FILE_ORG);
    await d.issueKey({ org: FILE_ORG }, `local-${randomBytes(4).toString("hex")}`, raw);
  }
  return { server: httpServer(d, undefined, render), ran, issued: !known, close: () => sql.close() };
}

async function main(dir: string | undefined): Promise<void> {
  if (!dir) throw new Error("file <폴더> (열쇠 원문은 NEURON_KEY, 포트는 PORT 기본 8090)");
  const raw = process.env.NEURON_KEY;
  if (!raw) throw new Error("NEURON_KEY가 없어요: 이 폴더에 들 열쇠 원문을 줘요(해시만 저장해요)");
  const { openRenderer } = await import("./render");
  const f = await openFile(dir, raw, await openRenderer());
  const port = Number(process.env.PORT ?? 8090);
  await new Promise<void>((ok) => f.server.listen(port, "127.0.0.1", ok));
  console.log(`neuron 파일 하나 꼴: ${dir}${f.ran.length ? ` (마이그레이션 ${f.ran.join(", ")})` : ""}${f.issued ? " · 열쇠를 등록했어요" : ""} · http://127.0.0.1:${port}에서 받아요`);
  process.once("SIGTERM", () => { f.server.close(() => { void f.close().then(() => process.exit(0)); }); });
  process.once("SIGINT", () => { f.server.close(() => { void f.close().then(() => process.exit(0)); }); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch((e: unknown) => {
    console.error(`neuron: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
