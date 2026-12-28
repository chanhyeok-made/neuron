/**
 * init 자취(InitTrails)를 이 기기의 파일로: <기기 홈>/init/<프로젝트 이름>.json. 저장소 밖이라 init이 멈춰 저장소를 되돌려도 남는다.
 * 비밀은 싣지 않는다(키는 둔 곳만, use-cases/init-source). 읽지 못하는 자취는 짐작하지 않고 던진다(지우고 다시 돌리라고 알리게)
 * @intent rule:neuron.one-click@1 principle:data.fail-loudly@1
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { InitTrail, InitTrails } from "../ports";

/** 파일 이름에 쓸 수 없는 글자는 _로(프로젝트 이름은 package.json name이라 @범위/이름 꼴일 수 있다) */
const fileOf = (dir: string, name: string) => join(dir, `${name.replace(/[^\p{L}\p{N}._-]+/gu, "_")}.json`);

export function initTrailsAt(dir: string): InitTrails {
  return {
    read(name) {
      let text: string;
      try { text = readFileSync(fileOf(dir, name), "utf8"); } catch { return null; }
      try { return JSON.parse(text) as InitTrail; } catch { throw new Error(`init 자취 ${fileOf(dir, name)}를 읽지 못했어요: 그 파일을 보고 지운 뒤 다시 init해요`); }
    },
    write(name, t) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(fileOf(dir, name), `${JSON.stringify(t, null, 2)}\n`, { mode: 0o600 });
    },
    clear(name) { rmSync(fileOf(dir, name), { force: true }); },
    where: (name) => fileOf(dir, name),
  };
}
