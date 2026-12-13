/**
 * 시험 전에 웹 화면을 묶는다(server/web/dist): 서버(server/src/web.ts)가 띄울 때 묶은 파일을 읽으므로, 묶지 않으면 서버 시험이 분명히 멈춘다.
 * 시험마다 기억해 돌리는 대신 시험 문 한 곳에서 묶는다.
 * @intent principle:meta.check-over-memory@1
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export default function setup(): void {
  execFileSync(process.execPath, [join(import.meta.dirname, "node_modules/tsx/dist/cli.mjs"), join(import.meta.dirname, "server/scripts/build-web.ts")], { stdio: "ignore" });
}
