/**
 * 선언 옮기기(순수): 새 판 받기(update)가 옛 이름 선언(<옛 제품>.config.*)을 지금 이름(<제품>.config.*)으로 옮기고, 가져오기 줄을 지금 이름(DECLARATION_IMPORT)으로 고친다.
 * 확장자는 그대로(.ts → .ts, .mts → .mts): ESM으로 읽히는 길이 저장소마다 이미 맞다. 여러 번 돌려도 같다(옮긴 뒤엔 할 것이 없다).
 * 가져오기 이름은 값(범위·제품)에서 짓으니, 범위를 바꾼 판이 오면 지금 이름 선언의 가져오기 줄도 같은 길로 다시 고친다.
 * 옛 이름과 지금 이름 선언이 함께 있으면 어느 쪽이 정본인지 모르니 짐작하지 않고 둘 다 대며 멈춘다.
 * 손으로 쓴 다른 파일의 옛 이름은 고치지 않고 센다(oldUses*): 새 판 받기 본문의 "옛 이름 가져오기 N곳" 줄(조정 대화 6cd37f173d0708d046e1 차례 45)
 * @intent principle:data.fail-loudly@1 principle:code.api-compat@3 principle:meta.one-source@3
 */
import { DECLARATION_FILE, DECLARATION_FILE_MTS, DECLARATION_FILES, FORMER_DECLARATION_FILES } from "../../contracts/declaration";
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT } from "../../contracts/dna-package";
import { DECLARATION_IMPORT, FORMER_LAUNCH_PACKAGE } from "./pin";
import { PLACE_DIRS } from "../../contracts/place";

export type DeclarationMove =
  | { kind: "none" }
  | { kind: "write"; from: string; to: string; text: string; rewrites: readonly string[] }
  | { kind: "conflict"; error: string };

export const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 손 쓰임을 셀 때 빼는 곳(git 경로 지정): 자리 폴더, 뿌리 package.json·잠금, 선언, dna가 만든 파일(다음 apply가 고친다). 옛 이름·옛 자리 길 셈이 같이 쓴다 */
export const ownPathspecs = (made: readonly string[]): string[] => [...PLACE_DIRS.map((d) => `:(exclude)${d}`), ":(exclude)package.json", ":(exclude)package-lock.json", ...[...DECLARATION_FILES, ...made].map((f) => `:(exclude)${f}`)];
/** 제품 이름(지금·옛): 범위가 어느 것이든 "@<범위>/<제품>"과 범위 없는 "<제품>" */
const PRODUCTS = [PRODUCT, ...(FORMER_PRODUCT ? [FORMER_PRODUCT] : [])].map(escape).join("|");
/** 선언의 가져오기 줄에서 dna 꾸러미를 가리키는 이름: 옛 별칭, "@<범위>/<제품>", "<제품>"(속 경로 /… 는 그대로 둔다) */
const SPECIFIER = new RegExp(`(\\bfrom\\s*|\\bimport\\s*\\(?\\s*)(["'])(${escape(DNA_PACKAGE)}|(?:@[\\w.-]+\\/)?(?:${PRODUCTS}))(\\/[^"']*)?\\2`, "g");

/**
 * 선언 글의 가져오기 이름과 문 이름을 지금 이름으로(바꿀 것이 없으면 같은 글). rewrites는 고친 가져오기 이름 하나씩 "전 → 뒤":
 * 이름은 범위를 가리지 않고 끝 이름(제품·옛 제품)으로 고르니, 남의 꾸러미가 같은 끝 이름이면 그것도 바뀐다. 조용히 바꾸지 않게 새 판 받기 본문에 보인다(조정 대화 6cd37f173d0708d046e1 차례 52)
 */
export function rewriteDeclaration(text: string): { text: string; rewrites: string[] } {
  const rewrites: string[] = [];
  const next = text
    .replace(SPECIFIER, (all, lead: string, q: string, name: string, sub: string | undefined) => {
      const to = `${DECLARATION_IMPORT}${sub ?? ""}`;
      if (name !== DECLARATION_IMPORT) rewrites.push(`'${name}${sub ?? ""}' → '${to}'`);
      return name === DECLARATION_IMPORT ? all : `${lead}${q}${to}${q}`;
    })
    .replace(/\bdefineDna(With)?\b/g, (_m, w: string | undefined) => `defineConfig${w ?? ""}`);
  return { text: next, rewrites };
}

/** 옛 이름 선언의 지금 이름(확장자 그대로) */
const renamed = (from: string) => (from.endsWith(".mts") ? DECLARATION_FILE_MTS : DECLARATION_FILE);

/** 이 자리의 선언을 어떻게 옮기나: read는 경로 → 글(없으면 null) */
export function moveDeclaration(read: (path: string) => string | null): DeclarationMove {
  const present = DECLARATION_FILES.filter((f) => read(f) !== null);
  const old = present.filter((f) => FORMER_DECLARATION_FILES.includes(f));
  const now = present.filter((f) => !FORMER_DECLARATION_FILES.includes(f));
  if (old.length && now.length) return { kind: "conflict", error: `선언이 옛 이름과 지금 이름으로 함께 있어요(${[...now, ...old].join("·")}): 어느 쪽이 정본인지 몰라 옮기지 않아요. 하나만 남기고 지워요` };
  if (present.length > 1) return { kind: "conflict", error: `선언 파일이 ${present.length}개예요(${present.join("·")}): 어느 쪽이 정본인지 몰라 옮기지 않아요. 하나만 남기고 지워요` };
  const from = present[0];
  if (!from) return { kind: "none" };
  const text = read(from)!;
  const to = old.length ? renamed(from) : from;
  const next = rewriteDeclaration(text);
  return to === from && next.text === text ? { kind: "none" } : { kind: "write", from, to, text: next.text, rewrites: next.rewrites };
}

/**
 * 손으로 쓴 옛 이름 쓰임을 찾는 git grep 인자(ERE): 가져오는 꼴(from·import·require·mock)이나 의존성 칸 이름으로 쓴 따옴표 안 옛 별칭·옛 제품 꾸러미 이름(속 경로·-core 같은 꼬리 포함), node_modules 아래 옛 이름 자리, 옛 선언 파일 이름, 확장자 없이 옛 선언을 가져오는 길.
 * dna가 고치는 것(자리 폴더 .neuron/·.dna/, 뿌리 package.json·package-lock.json, 선언, made: dna가 만든 파일 목록 .dna/made.json의 paths)은 빼고 센다. 옛 이름이 없으면(겹쳐 내기를 걷은 뒤) null
 */
export function oldUsesArgs(made: readonly string[] = []): string[] | null {
  if (!FORMER_PRODUCT) return null;
  const packages = [escape(DNA_PACKAGE), ...(FORMER_LAUNCH_PACKAGE ? [`${escape(FORMER_LAUNCH_PACKAGE)}(-[a-z]+)?`] : [])].join("|");
  const files = FORMER_DECLARATION_FILES.map(escape).join("|");
  // 확장자 없이 옛 선언을 가져오는 길("../../dna.config"): TS가 흔히 쓰는 꼴이라 선언을 옮기면 이것부터 깨진다(2026-11-23 한 소비 저장소, 새 판 받기 22번)
  const stem = escape(`${FORMER_PRODUCT}.config`);
  return [
    "grep", "-n", "-I", "-E",
    // 따옴표 안 꾸러미 이름은 가져오는 꼴(from·import·require·mock 부름)이나 의존성 칸 이름(뒤에 :)일 때만: 데이터 속 같은 글(사례 기록의 project: "<이름>")은 가져오기가 아니다(대화 6cf2773488445090d16f 차례 1)
    "-e", `(\\bfrom|\\bimport|\\brequire|\\.mock)[[:space:]]*\\(?[[:space:]]*["'\`](${packages})(/[^"'\`]*)?["'\`]`,
    "-e", `["'\`](${packages})(/[^"'\`]*)?["'\`][[:space:]]*:`,
    "-e", `node_modules/(${packages})([/"'\`]|$)`,
    "-e", `(^|[^[:alnum:]_.-])(${files})`,
    "-e", `["'\`][^"'\`]*/${stem}["'\`]`,
    "--", ".", ...ownPathspecs(made),
  ];
}

/** git grep 출력(경로:줄:글)을 파일마다 센다. 출력이 그 모양이 아니면(git이 실패) null */
export function countOldUses(out: string): { total: number; files: { path: string; lines: number }[] } | null {
  const lines = out.split("\n").filter((l) => l.trim());
  const by = new Map<string, number>();
  for (const l of lines) {
    const m = /^(.+?):(\d+):/.exec(l);
    if (!m) return null;
    by.set(m[1]!, (by.get(m[1]!) ?? 0) + 1);
  }
  return { total: lines.length, files: [...by].map(([path, n]) => ({ path, lines: n })).sort((a, b) => a.path.localeCompare(b.path)) };
}

/** 새 판 받기 본문의 한 줄: "옛 이름 가져오기 N곳(파일 목록)"(조정이 이 줄을 읽어 센다. 말을 바꾸면 조정에 알린다) */
export function oldUsesLine(counted: { total: number; files: readonly { path: string; lines: number }[] } | null, why?: string): string {
  if (!counted) return `옛 이름 가져오기를 세지 못했어요${why ? `: ${why}` : ""}`;
  if (!counted.total) return "옛 이름 가져오기 0곳";
  const list = counted.files.map((f) => `${f.path} ${f.lines}`).join(", ");
  return `옛 이름 가져오기 ${counted.total}곳(${list}): 2026-12-31까지 지금 이름(${DECLARATION_IMPORT}·${DECLARATION_FILE})으로 고쳐요. 그날부터 옛 이름 꾸러미를 더 내지 않아요`;
}
