/**
 * 선언의 가져오기 맞추기(순수): 가져오기 이름은 값(범위·제품)에서 지으니, 범위를 바꾼 판이 오면 새 판 받기(update)가 선언의 가져오기 줄을 지금 이름(DECLARATION_IMPORT)으로 고친다.
 * 여러 번 돌려도 같다(고친 뒤엔 할 것이 없다). 선언 파일이 둘이면 어느 쪽이 정본인지 모르니 짐작하지 않고 둘 다 대며 멈춘다
 * @intent principle:data.fail-loudly@1 principle:meta.one-source@3
 */
import { DECLARATION_FILES } from "../../contracts/declaration";
import { PRODUCT } from "../../contracts/neuron-package";
import { DECLARATION_IMPORT } from "./pin";

export type DeclarationMove =
  | { kind: "none" }
  | { kind: "write"; path: string; text: string; rewrites: readonly string[] }
  | { kind: "conflict"; error: string };

/** 선언의 가져오기 줄에서 이 꾸러미를 가리키는 이름: "@<범위>/<제품>", "<제품>"(속 경로 /… 는 그대로 둔다) */
const SPECIFIER = new RegExp(`(\\bfrom\\s*|\\bimport\\s*\\(?\\s*)(["'])((?:@[\\w.-]+\\/)?${PRODUCT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(\\/[^"']*)?\\2`, "g");

/**
 * 0.355.0까지의 판이 읽던 메모리 길 칸(session.memory.appendPath·readPath): 이 판의 선언 모양에 없어, 남아 있으면 선언의 타입 검사가 선다. init이 적던 모양(문서 칸 뒤 두 칸)만 걷는다
 * @until 2027-01-31 두 칸이 남은 선언이 없으면 이 줄도 걷는다
 */
const OLD_MEMORY_PATHS = /(\bdoc:\s*"[^"]*"),\s*appendPath:\s*"[^"]*"(?:,\s*readPath:\s*"[^"]*")?/g;

/**
 * 선언 글의 가져오기 이름을 지금 이름으로(바꿀 것이 없으면 같은 글). rewrites는 고친 가져오기 이름 하나씩 "전 → 뒤":
 * 이름은 범위를 가리지 않고 끝 이름(제품)으로 고르니, 남의 꾸러미가 같은 끝 이름이면 그것도 바뀐다. 조용히 바꾸지 않게 새 판 받기 본문에 보인다(조정 대화 6cd37f173d0708d046e1 차례 52)
 */
export function rewriteDeclaration(text: string): { text: string; rewrites: string[] } {
  const rewrites: string[] = [];
  const next = text.replace(SPECIFIER, (all, lead: string, q: string, name: string, sub: string | undefined) => {
    if (name === DECLARATION_IMPORT) return all;
    const to = `${DECLARATION_IMPORT}${sub ?? ""}`;
    rewrites.push(`'${name}${sub ?? ""}' → '${to}'`);
    return `${lead}${q}${to}${q}`;
  }).replace(OLD_MEMORY_PATHS, (_all, doc: string) => {
    rewrites.push("session.memory의 옛 칸(appendPath·readPath) → 걷음");
    return doc;
  });
  return { text: next, rewrites };
}

/** 이 자리의 선언을 어떻게 고치나: read는 경로 → 글(없으면 null) */
export function rescopeDeclaration(read: (path: string) => string | null): DeclarationMove {
  const present = DECLARATION_FILES.filter((f) => read(f) !== null);
  if (present.length > 1) return { kind: "conflict", error: `선언 파일이 ${present.length}개예요(${present.join("·")}): 어느 쪽이 정본인지 몰라 고치지 않아요. 하나만 남기고 지워요` };
  const path = present[0];
  if (!path) return { kind: "none" };
  const text = read(path)!;
  const next = rewriteDeclaration(text);
  return next.text === text ? { kind: "none" } : { kind: "write", path, text: next.text, rewrites: next.rewrites };
}
