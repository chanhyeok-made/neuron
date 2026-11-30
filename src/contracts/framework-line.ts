/**
 * 틀·끼울 자리·우리 층의 선(순수): 세 낱말과 낱말마다의 판정 물음, 틀이 지키는 한 줄의 정본은 여기 한 곳이다.
 * 조직 조각(setup/modules/org.ts)의 계약 검토 다섯째 물음과 바깥 글(docs/framework-line.md)의 판정 물음 표가 모두 여기서 나온다(시험이 글자째 맞대 본다).
 * 다른 저장소는 그 글을 가리켜 쓴다: 선을 제품마다 따로 쓰면 어긋나서 한 곳에 둔다(조정 2026-11-18, 대화 db1ba94f22412fb1663d 차례 4).
 * @intent principle:meta.one-source@3 principle:meta.layers@4
 */

/** 낱말 하나: 이름(word)과 그것이라고 가르는 물음의 짧은 뜻(meaning) */
export type LineWord = { readonly id: "frame" | "slot" | "ours"; readonly word: string; readonly meaning: string };

export const LINE_WORDS: readonly LineWord[] = [
  { id: "frame", word: "틀", meaning: "우리 조직·제품·사람을 몰라도 뜻이 있음" },
  { id: "slot", word: "끼울 자리", meaning: "다른 구현으로 갈아 끼움" },
  { id: "ours", word: "우리 층", meaning: "우리가 고른 값·취향·실험" },
];

/** 틀이 지키는 한 줄 */
export const LINE_RULE = "틀은 우리 층의 이름을 부르지 않아요";

/** 한 줄 물음(늘 싣는 글에 넣는 모양): "틀(…)인가 끼울 자리(…)인가 우리 층(…)인가(…)" */
export const lineQuestion = (): string => `${LINE_WORDS.map((w) => `${w.word}(${w.meaning})인가`).join(" ")}(${LINE_RULE})`;

/** 바깥 글에 싣는 판정 물음 표(Markdown) */
export const lineTable = (): string =>
  ["| 낱말 | 그것이라고 가르는 물음 |", "| :-- | :-- |", ...LINE_WORDS.map((w) => `| ${w.word} | ${w.meaning} |`), "", `한 줄: ${LINE_RULE}.`].join("\n");
