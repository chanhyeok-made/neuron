/**
 * 서버 입구: 이미지 하나에 인자로 일을 고른다. 접속 주소는 DATABASE_URL 하나(누구로 접속하나는 주소가 정한다).
 * - migrate: 표 주인 주소로 마이그레이션을 돌리고 끝난다(배포의 앞 컨테이너)
 * - serve: 앱 역할(neuron_app) 주소로 HTTP 문을 연다(PORT, 기본 8080). SIGTERM이면 받은 요청을 마치고 닫는다
 * - issue-key <조직> <열쇠 id>: 앱 역할 주소로 조직을 (없으면) 만들고 열쇠를 내 원문을 한 번 찍는다(파드 안에서 운영자가 부른다. 가입 길이 생기기 전까지)
 * @intent principle:data.fail-loudly@1
 */
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import { openPostgres } from "./postgres";

async function main(cmd: string | undefined, args: string[]): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없어요");
  if (cmd === "migrate") {
    const owner = openPostgres(url, { max: 1 });
    try {
      const ran = await migrate(owner);
      console.log(ran.length ? `neuron: 마이그레이션 ${ran.join(", ")}` : "neuron: 돌릴 마이그레이션이 없어요");
    } finally {
      await owner.close();
    }
    return;
  }
  if (cmd === "serve") {
    const sql = openPostgres(url);
    const server = httpServer(door(sql));
    const port = Number(process.env.PORT ?? 8080);
    await new Promise<void>((ok) => server.listen(port, ok));
    console.log(`neuron: ${port}에서 받아요`);
    process.once("SIGTERM", () => { server.close(() => { void sql.close().then(() => process.exit(0)); }); });
    return;
  }
  if (cmd === "issue-key") {
    const [org, id] = args;
    if (!org || !id) throw new Error("issue-key <조직> <열쇠 id>");
    const sql = openPostgres(url, { max: 1 });
    try {
      const d = door(sql);
      await d.createOrg(org);
      console.log(await d.issueKey({ org }, id));
    } finally {
      await sql.close();
    }
    return;
  }
  throw new Error(`모르는 일이에요: ${cmd ?? "(없음)"} — migrate, serve, issue-key`);
}

main(process.argv[2], process.argv.slice(3)).catch((e: unknown) => {
  console.error(`neuron: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
