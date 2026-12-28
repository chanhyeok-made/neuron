/**
 * 만든 판 표시(순수): neuron이 만든 커밋 파일 머리에 그 글을 만든 neuron 판을 적는다(2026-11-09 결정: CI·세션은 늘 최신 판).
 * 만드는 쪽은 글에 자리표(NEURON_STAMP)를 두고, 계획이 돌고 있는 판으로 채운다. 판만 다르고 글이 같으면 지난 글을 그대로 둔다(판마다 파일이 바뀌지 않게).
 * check는 옛 판이 만든 파일이 지금 판의 글과 다르면 새 판이 바꾼 것으로 알리기만 하고, 같은 판인데 다르면 손으로 고친 것으로 막는다.
 * 판 표시가 없는 파일(없는 파일·JSON 사본)은 저장소의 실행기(자리 표시)에 적힌 판으로 가른다(use-cases/terraform checkProject).
 * @intent principle:data.facts-only@3 principle:data.fail-loudly@1
 */

/** 만드는 글에 두는 자리표: 계획이 " (neuron X.Y.Z)"로, 판을 모르면 빈 글로 채운다 */
export const NEURON_STAMP = "@@dna-stamp@@";
const MARK = / \(dna (\d+\.\d+\.\d+(?:-[\w.]+)?)\)/;

export const stampText = (text: string, version: string | null): string => text.split(NEURON_STAMP).join(version ? ` (dna ${version})` : "");
/** 파일에 적힌 만든 판(없으면 null) */
export const stampedVersion = (text: string | null): string | null => (text === null ? null : MARK.exec(text)?.[1] ?? null);
const unstamped = (text: string) => text.replace(new RegExp(MARK.source, "g"), "");
/** 판 표시만 다르고 글은 같다 */
export const sameUnstamped = (a: string, b: string): boolean => unstamped(a) === unstamped(b);

const parts = (v: string) => v.split("-")[0]!.split(".").map(Number);
/** a가 b보다 옛 판이다 */
export const olderThan = (a: string, b: string): boolean => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! < y[i]!; return false; };
