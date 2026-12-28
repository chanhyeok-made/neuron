/**
 * 키 받는 곳(순수): init이 설정 키로 만든 프로젝트 키를 값이 화면·파일에 남지 않게 넘기는 계약.
 * 세션을 띄운 쪽(자리)이 env 하나로 "키를 표준 입력으로 받는 명령"을 주면, init은 키 파일 대신 그 명령에 넘기고 받은 keyRef만 알린다.
 * 틀은 부르는 모양만 알고, 어느 env인지는 조립이 고른 자리 구현(KeySinkPlace, 우리 조직은 setup/adapters/seat-key-sink)이 정한다.
 * 받는 쪽이 키를 어디에 두는지(키체인·금고)는 모른다(rule:neuron.abstract-first).
 * 계약 모양은 자리를 띄우는 쪽(자리)과 맞췄다(전화 대화 89796e1b8b6f6faa63ca 차례 3, 2026-11-12):
 * `"$<env>" <이름>`, 값은 표준 입력(끝 줄바꿈 없이), 답은 표준 출력 JSON 한 줄 `{"ok":true,"keyRef":…}`(종료 0) 또는 `{"ok":false,"why":…}`(종료 0 아님).
 * 이름이 이미 있으면 받는 쪽이 덮지 않고 실패한다.
 * @intent rule:neuron.one-click@1 principle:data.fail-loudly@1
 */

/** 키 받는 곳의 자리: 받는 명령의 경로를 담는 env 이름(자리가 세션에 준다). 열쇠를 받는 길은 전화기가 아니라 자리의 계약이다 */
export type KeySinkPlace = { readonly env: string };
/** 받는 쪽이 받는 이름의 모양 */
export const SINK_NAME = /^[a-z0-9-]{1,64}$/;
/** 받는 이름의 앞(`dna-source-<프로젝트 이름>`): 받는 쪽(자리)이 같은 이름을 미리 적는다 */
export const SINK_PREFIX = "dna-source-";
const PREFIX = SINK_PREFIX;

/** 프로젝트 이름 → 받는 곳의 이름(`dna-source-<이름>`). 소문자로, 모양 밖의 글자는 '-'로. 모양에 맞출 수 없으면 null(짐작하지 않는다) */
export function sinkNameOf(project: string): string | null {
  const slug = project.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const name = `${PREFIX}${slug}`;
  return slug && SINK_NAME.test(name) ? name : null;
}

/** 받는 명령의 답 읽기: 종료 0이고 JSON 한 줄이 ok·keyRef를 말할 때만 받았다고 본다. 나머지는 모두 못 받은 것(까닭과 함께) */
export function sinkAnswerOf(code: number | null, stdout: string, error?: string): { ok: true; keyRef: string } | { ok: false; error: string } {
  if (code === null) return { ok: false, error: `받는 명령을 돌리지 못했어요${error ? `(${error})` : ""}` };
  const line = stdout.trim().split("\n").filter(Boolean).at(-1) ?? "";
  const answer = parsed(line);
  if (code === 0 && answer?.ok === true && typeof answer.keyRef === "string" && answer.keyRef) return { ok: true, keyRef: answer.keyRef };
  const why = typeof answer?.why === "string" ? answer.why : answer ? "답에 keyRef가 없어요" : `답이 JSON이 아니에요: ${line.slice(0, 200)}`;
  return { ok: false, error: `받는 명령이 받지 않았어요(종료 ${code}): ${why}` };
}

type Answer = { ok?: unknown; keyRef?: unknown; why?: unknown };
function parsed(line: string): Answer | null {
  try {
    const v: unknown = JSON.parse(line);
    return v && typeof v === "object" ? (v as Answer) : null;
  } catch { return null; }
}
