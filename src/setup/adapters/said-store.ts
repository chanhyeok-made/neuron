/**
 * 사람 말 판정 파일(SaidStore)을 이 기기의 neuron 자리 아래 폴더에: 대화마다 파일 하나와 시작한 때 파일(contracts/said SAID_DIR·SAID_SINCE_FILE). 끝 훅(.dna/agent.mjs)이 같은 자리를 읽고 쓴다.
 * 판정 파일은 알림을 줄이는 곳이고 정본이 아니다(정본은 대화의 판정 글과 said.settled)
 * @intent principle:code.ports-adapters@1
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SaidStore } from "../ports";

/** dir: 판정 폴더(절대 경로), sinceFile: 그 안의 시작한 때 파일 이름. 조립 지점이 기기 neuron 자리와 contracts/said의 이름으로 준다 */
export function saidStoreAt(dir: string, sinceFile: string): SaidStore {
  const file = (conv: string) => join(dir, `${conv.replace(/[^A-Za-z0-9]/g, "")}.json`);
  const read = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
  return {
    read: (conv) => read(file(conv)),
    write: (conv, text) => { mkdirSync(dir, { recursive: true }); writeFileSync(file(conv), text); },
    since: () => read(join(dir, sinceFile))?.trim() || null,
  };
}
