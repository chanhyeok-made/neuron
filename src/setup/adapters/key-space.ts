/**
 * 원천 키가 가리키는 공간을 알 때 쓰는 바깥(어댑터): 기기 임시 폴더에 둔 파일 읽고 쓰기, 키의 해시, 원천에 키 자신을 묻기.
 * 묻는 요청과 답 → 공간은 원천 종류가 고른 길(KeyProbe, 조립 지점이 넘긴다)이고 보내기는 같은 종류의 원천 길(SourceWire.send), 파일 이름은 계약(contracts/session-config)이 하고, 조립 지점(app.ts keySpaceFor)이 잇는다. 훅 스크립트(domain/script keySpaceRuntime)와 같은 파일·같은 판단을 쓴다
 * @intent principle:code.ports-adapters@1
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SESSION_DIR } from "../domain/agent-cli";
import type { KeyProbe, SourceWire } from "../../contracts/source";
import type { SourceSpace } from "../domain/source-schema";

export const keySpaceDir = (): string => join(tmpdir(), SESSION_DIR);
export const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");
export const readKept = (path: string): string | null => { try { return readFileSync(path, "utf8"); } catch { return null; } };
/** 키의 공간을 둔다(600). 못 두면 다음에 다시 묻기만 한다 */
export const keep = (path: string, text: string): void => { try { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text, { mode: 0o600 }); } catch {} };
/** 원천에 키 자신을 물어 키가 가리키는 공간을 안다: 공간 또는 까닭(연결이 안 되면 그 까닭). 묻는 길(probe)과 보내는 길(wire)은 조립 지점이 원천 종류로 골라 넘긴다 */
export async function askKeySpace(origin: string, key: string, probe: KeyProbe, wire: SourceWire): Promise<{ kind: "ok"; space: SourceSpace } | { kind: "bad"; reason: string }> {
  // 보내기는 같은 종류의 원천 길이 한다(키를 어떤 머리글로 붙이나도 그 길만 안다)
  const r = await wire.send({ where: origin, key, conf: {} }, probe.call, 8000);
  return probe.homeOfAnswer(r);
}
