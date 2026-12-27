/**
 * 시험 전에 형을 지운 글(dist/plain.json)을 짓는다: 명령을 띄우는 시험은 과정마다 모듈 300여 개의 형을 다시 지웠다.
 * 지문이 다른 것만 새로 짓고, 시험 도중 고친 파일은 로더가 그 자리에서 지운다(bin/strip.mjs)
 * @intent principle:code.only-changed@1
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export default function setup(): void {
  execFileSync(process.execPath, [join(import.meta.dirname, "bin/strip.mjs")], { stdio: "ignore" });
}
