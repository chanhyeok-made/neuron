/**
 * 함수를 스크립트에 옮겨 실을 글로 만든다(순수): 돌아가는 글만 남기고 주석과, 형을 지운 자리의 빈칸을 걷는다.
 * 까닭: 꾸러미 로더(bin/load.mjs)는 형만 지워 주석이 함수 글(Function.prototype.toString)에 남는다. 그대로 실으면 만든 파일이 커지고,
 * 주석에 적은 우리 대화 id가 다른 조직의 저장소로 간다(2026-12-27 new-org.e2e가 잡음, 전화 대화 541f668c652b1c260997 차례 55).
 * 정규식인지 나눗셈인지는 바로 앞 낱말로 가른다. 꾸러미의 모든 원본에서 뜻이 안 바뀌는지는 fn-text.test.ts가 esbuild 출력으로 견준다
 * @intent principle:code.pure-largest@1 principle:code.one-implementation@1
 */
const TOKEN = /(\s+)|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\[\s\S])*"|'(?:[^'\\\n]|\\[\s\S])*')|([\p{ID_Start}$_#][\p{ID_Continue}$]*|\d[\w.]*)|([\s\S])/uy;
const REGEX = /\/(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/\w*/uy;
const TEMPLATE = /(?:[^`\\$]|\\[\s\S]|\$(?!\{))*(`|\$\{)/uy;
/** 이 낱말 뒤의 `/`는 정규식의 시작이다(값이 아니다) */
const BEFORE_VALUE = new Set(["return", "typeof", "case", "in", "of", "do", "else", "void", "delete", "throw", "new", "await", "yield", "instanceof"]);

export function codeOnly(text: string): string {
  let out = "", at = 0, last = "";
  /** 열린 중괄호: true는 템플릿의 `${`(닫히면 템플릿으로 돌아간다) */
  const braces: boolean[] = [];
  const take = (re: RegExp): RegExpExecArray => {
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m) throw new Error(`옮길 함수의 글을 읽지 못했어요: ${text.slice(at, at + 40)}`);
    at = re.lastIndex;
    return m;
  };
  const template = () => { const m = take(TEMPLATE); out += m[0]; if (m[1] === "`") last = "`"; else { braces.push(true); last = "{"; } };
  /** 걷은 자리의 빈칸: 줄이 바뀌었으면 줄바꿈과 마지막 줄의 들여쓰기, 아니면 빈칸 하나(낱말이 붙지 않게) */
  let gap = "";
  while (at < text.length) {
    const from = at, [all, space, comment, , word, other] = take(TOKEN);
    if (space !== undefined || comment !== undefined) { gap += comment === undefined ? all : comment.includes("\n") ? "\n" : " "; continue; }
    if (gap) { const line = gap.lastIndexOf("\n"); out += line < 0 ? " " : gap.slice(line); gap = ""; }
    if (other === "/" && !(/[)\]}`"'\w$]$/u.test(last) && !BEFORE_VALUE.has(last))) { at = from; out += take(REGEX)[0]; last = ")"; continue; }
    out += all;
    last = word ?? all;
    if (other === "`") template();
    else if (other === "{") braces.push(false);
    else if (other === "}" && braces.pop()) template();
  }
  return out;
}

/** 스크립트에 옮겨 실을 함수 글 */
export const fnText = (f: unknown): string => codeOnly(String(f));
