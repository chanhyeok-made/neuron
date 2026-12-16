/**
 * 그리기의 사본 파일 채우기(공개 묶음 3): 사본 폴더(intents/·skills/)는 받은 묶음(제 파일 항목·받는 줄의 판 사본)에서만 채운다.
 * 사본 폴더를 서버 꾸러미에서 채우던 옛 길(bundledFiles)은 걷었다: 조정이 정한 세 조건(대화 63f5be317c5ed412f6fe 차례 306·329)이 찼다
 * (모든 조직에 받는 줄이나 제 파일 항목, frame-sync 연속 초록 12판, 12-15부터 render_fills가 same뿐. 대화 d4a72a7c7c855cd6ca5a 차례 14).
 * 받은 묶음이 없거나 못 읽은 것이 있으면 꾸러미로 짐작해 그리지 않고 unread로 알리고 센다.
 * 판(package.json) 같은 꾸러미 자신의 파일은 늘 서버 꾸러미에서 읽는다.
 * @intent principle:data.fail-loudly@1 principle:code.pure-largest@1
 */
import { COPIES_DIRS } from "../../src/contracts/org-shape";
import type { RenderResponse } from "../../src/contracts/render";
import type { RenderFiles } from "./bundle";

/** render_fills의 갈래(표의 check와 같다): package·same·differs는 옛 길과 나란히 돌던 때의 기록이고, 지금은 unread만 센다 */
export const FILLS = ["package", "same", "differs", "unread"] as const;
export type Fill = (typeof FILLS)[number];

/** 받은 묶음이 없는 조직에 주는 까닭 */
export const NO_BUNDLE = "이 조직은 받은 묶음이 없어요: 받는 줄을 두거나 제 파일 항목을 넣어요";

/** 꾸러미 파일 포트 꼴(읽기·목록) */
export type Bundled = { read: (p: string) => string | null; list?: (d: string) => string[] };

const inCopies = (p: string) => COPIES_DIRS.some((d) => p === d || p.startsWith(`${d}/`));

/** 사본 폴더는 묶음 파일에서, 나머지(package.json 등 꾸러미 자신)는 서버 꾸러미에서 읽는 포트 */
export function filesBundled(files: Readonly<Record<string, string>>, pkg: Bundled): Bundled {
  return {
    read: (p) => (inCopies(p) ? files[p] ?? null : pkg.read(p)),
    list: (d) => (inCopies(d) ? Object.keys(files).filter((f) => f.startsWith(`${d.replace(/\/$/, "")}/`)).sort() : pkg.list?.(d) ?? []),
  };
}

/** 받은 묶음으로 그린다. 묶음이 없거나 못 읽은 것이 있으면 그리지 않고 unread로 센다(fill이 null이면 셀 것 없음, 그리는 함수는 부르는 쪽이 넣는다) */
export function fillDraw(files: RenderFiles, pkg: Bundled, draw: (b: Bundled) => RenderResponse): { response: RenderResponse; fill: Fill | null } {
  if (files.sources === 0) return { response: { ok: false, unread: [NO_BUNDLE] }, fill: "unread" };
  if (files.unread.length) return { response: { ok: false, unread: files.unread }, fill: "unread" };
  return { response: draw(filesBundled(files.files, pkg)), fill: null };
}
