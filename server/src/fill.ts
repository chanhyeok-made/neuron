/**
 * 그리기의 사본 파일 채우기(공개 묶음 3): 사본 폴더(intents/·skills/)를 서버 꾸러미에서 채우는 옛 길과, 받은 묶음(제 파일 항목·받는 줄의 판 사본)에서 채우는 새 길을 나란히 돌린다.
 * 새 길이 있는 조직은 두 그림을 견주어 같음·다름·못 읽음을 세고, 새 길이 없는 조직은 옛 길로 그린 것(package)을 센다.
 * 운영 그림의 원천은 모드가 정한다: package(기본)는 늘 옛 길 그림을 주고 견주기만 한다. bundles는 새 길이 있는 조직에 새 길 그림을 준다.
 * 옛 길을 걷는 때는 날짜가 아니라 조건이다(조정 결정, 대화 63f5be317c5ed412f6fe 차례 306·329). 셋이 다 참일 때 bundledFiles와 이 옛 길을 걷는다:
 * 1. 운영의 모든 조직에 받는 줄이나 제 파일 항목이 있다. 제 파일 항목으로 세는 것은 틀 묶음을 내는 조직(swdid) 하나뿐이고, 다른 조직은 받는 줄이 있어야 한다
 *    (제 항목이 있다고 받는 줄 없는 조직이 빠져나가지 않게).
 * 2. 틀 묶음 맞추기 일(neuron-image.yml의 frame-sync: 항목 맞추기 → 틀 묶음 내기 → render diff --server)이 연속 3판 초록이다.
 * 3. 그 세 판 가운데 첫 판이 배포된 날부터 render_fills의 package·differs·unread 합이 0이다.
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:code.pure-largest@1
 */
import { COPIES_DIRS } from "../../src/contracts/org-shape";
import type { RenderResponse } from "../../src/contracts/render";
import type { RenderFiles } from "./bundle";

/** 세는 갈래: package 옛 길로만 그림(새 길 없음) · same 두 길 같음 · differs 두 길 다름 · unread 새 길에 못 읽은 것 */
export const FILLS = ["package", "same", "differs", "unread"] as const;
export type Fill = (typeof FILLS)[number];
export const FILL_MODES = ["package", "bundles"] as const;
export type FillMode = (typeof FILL_MODES)[number];

/** 모드 값(배포 값): 비우면 package. 모르는 값은 짐작하지 않고 서버가 뜨지 않는다 */
export function fillModeOf(raw: string | undefined): FillMode {
  if (raw === undefined || raw === "") return "package";
  if ((FILL_MODES as readonly string[]).includes(raw)) return raw as FillMode;
  throw new Error(`그리기 채우기 모드는 ${FILL_MODES.join("·")} 가운데 하나예요: ${raw}`);
}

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

/** 두 길로 그려 견주고, 모드대로 줄 그림과 센 갈래를 낸다(그리는 함수는 부르는 쪽이 넣는다) */
export function fillDraw(mode: FillMode, files: RenderFiles, pkg: Bundled, draw: (b: Bundled) => RenderResponse): { response: RenderResponse; fill: Fill } {
  const old = draw(pkg);
  if (files.sources === 0) return { response: old, fill: "package" };
  if (files.unread.length) return { response: mode === "bundles" ? { ok: false, unread: files.unread } : old, fill: "unread" };
  const neu = draw(filesBundled(files.files, pkg));
  return { response: mode === "bundles" ? neu : old, fill: JSON.stringify(old) === JSON.stringify(neu) ? "same" : "differs" };
}
