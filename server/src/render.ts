/**
 * 서버 그리기 달기(걸음 2 ②): 입구를 열어(조직 값·조립) 꾸러미의 그리기 쓰임새를 가져와, HTTP 문에 다는 그리기 포트(Renderer)를 만든다.
 * 사본 폴더(intents/·skills/)는 받은 묶음 길과 서버 꾸러미 옛 길을 나란히 돌린다(fill.ts). 판(package.json)은 늘 서버 꾸러미다.
 * 조직 값은 프로세스 전역이라 입구를 연 뒤에야 그리기 코드를 가져온다(동적 import). 꾸러미 파일·판·도구는 이 꾸러미 뿌리(server의 위)에서 읽는다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { pickedEntry } from "./door-entry";
import { fillDraw, type FillMode } from "./fill";
import type { Renderer } from "./http";

/** 꾸러미 뿌리: server/src(시험·파일 꼴)와 server/dist(묶음) 모두 두 겹 위 */
export const PACKAGE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

const sha256Hex = (t: string) => createHash("sha256").update(t).digest("hex");

/** mode: 사본 파일을 어느 길로 채운 그림을 줄까(fill.ts). 기본은 옛 길(서버 꾸러미)을 주고 받은 묶음 길과 견주기만 한다 */
export async function openRenderer(root: string = PACKAGE_ROOT, mode: FillMode = "package"): Promise<Renderer> {
  const { openEntry } = await import("../../src/frame");
  await openEntry(await pickedEntry(root));
  const [{ renderOn, orgPrint, packageVersion }, { ORG }, { bundledFiles, tools }] = await Promise.all([
    import("../../src/setup/use-cases/render-on"), import("../../src/contracts/org"), import("../../src/app"),
  ]);
  const bundled = bundledFiles(root), version = packageVersion(bundled), org = orgPrint(ORG, sha256Hex), own = tools();
  return (req, items, links, files) => fillDraw(mode, files, bundled, (b) => renderOn(req, { items, links, bundled: b, version, org, tools: own, hash: sha256Hex }));
}
