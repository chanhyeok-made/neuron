/** @intent principle:meta.lean-context@2 principle:code.same-check@1 */
import { describe, expect, it } from "vitest";
import { MEMORY_FIELDS, MEMORY_STATES } from "../../contracts/memory";
import { renderIntents } from "../../intent/rows";
import { VOCAB_FIELDS } from "../../contracts/vocab";
import { shelfSection } from "./shelf";
import { vocabOf } from "./vocab";

const S = "bcaae1db-8261-494f-8c9a-d3bcc3fc3a37";
const DOC = renderIntents("", [
  { id: "rule:ops.tag-deploy", kind: "rule", title: "배포는 태그로만", rev: 2, text: "손으로 올리지 않아요. 태그가 배포를 일으켜요.", links: [], attrs: { "한 줄": "태그가 배포를 일으킨다", "적용 조건": "배포" } },
  { id: "rule:ops.vault", kind: "rule", title: "키는 금고에서", rev: 1, text: "키를 파일에 두지 않아요.", links: [] },
  { id: "rule:ops.old", kind: "rule", title: "옛 규칙", rev: 1, text: "안 써요.", links: [], attrs: { "상태": "안 씀" } },
]);
const mem = (id: string, title: string, when?: string, opens?: string, date = "2026-11-22") => ({ id, title, values: { [MEMORY_FIELDS.date]: date, [MEMORY_FIELDS.state]: MEMORY_STATES.live, ...(when ? { [MEMORY_FIELDS.when]: when } : {}), ...(opens ? { [MEMORY_FIELDS.opens]: opens } : {}) } });
const base = { shelf: { id: S, name: "운영 배움" }, docs: [{ topic: "shelf-rules", body: DOC }], show: "node .dna/agent.mjs show <id>", showRow: "dna shelf show \"운영 배움\"" };

describe("선반 절(받는 줄의 깊이로 그리기)", () => {
  it("태그 줄은 전문, 나머지는 id만, 안 씀은 없고, 메모리는 깊이대로 세며 까닭이 실린 것마다 붙는다", () => {
    const r = shelfSection({ ...base, memory: { doc: "M", rows: [mem("m1aaaaaaaa", "배포 전 floor", "배포"), mem("m2bbbbbbbb", "키는 한 달")] }, lines: [{ shelf: S, depth: "index", why: "운영" }, { shelf: S, depth: "full", tags: ["배포"] }] });
    expect(r.problems).toEqual([]);
    expect(r.items).toEqual([
      { id: "rule:ops.tag-deploy", from: "shelf-rules", how: "full", depth: "full", why: `${S}:full; 태그=배포` },
      { id: "rule:ops.vault", from: "shelf-rules", how: "index", depth: "index", why: "운영" },
    ]);
    expect(r.body).toContain("#### 배포는 태그로만\n`rule:ops.tag-deploy` · 판 2\n\n손으로 올리지 않아요. 태그가 배포를 일으켜요.");
    expect(r.body).toContain("- 부를 때 읽는 것: `rule:ops.vault`");
    expect(r.body).not.toContain("rule:ops.old");
    expect(r.body).toContain("- 배포 전 floor (2026-11-22, m1aaaaaa)");
    expect(r.body).toContain("선반 메모리 1줄은 이 세션에 싣지 않았어요");
    expect(r.memory).toEqual([{ depth: "full", count: 1, why: `${S}:full; 태그=배포` }, { depth: "index", count: 1, why: "운영" }]);
  });
  it("한 줄 깊이는 굵은 제목과 한 줄, none이나 맞는 줄이 없으면 아무것도 싣지 않는다", () => {
    const r = shelfSection({ ...base, lines: [{ shelf: S, depth: "line" }] });
    expect(r.body).toContain("- **배포는 태그로만** 태그가 배포를 일으킨다 `rule:ops.tag-deploy`");
    expect(shelfSection({ ...base, lines: [{ shelf: S, depth: "none" }] })).toEqual({ body: "", items: [], memory: [], problems: [] });
    expect(shelfSection({ ...base, lines: [] }).body).toBe("");
  });
  it("같은 좁기의 줄이 다른 깊이를 주면 그 항목은 싣지 않고 문제로 낸다", () => {
    const r = shelfSection({ ...base, lines: [{ shelf: S, depth: "full", tags: ["배포"] }, { shelf: S, depth: "line", tags: ["배포", "키"] }] });
    expect(r.problems).toEqual([expect.stringContaining("rule:ops.tag-deploy")]);
  });
  it("ref 깊이: 메모리는 열 때와 무엇 앞머리, 읽는 명령만 최근 것부터 싣고, 의도는 굵은 머리와 id", () => {
    const long = "SwiftUI에서 끝없이 도는 애니메이션은 메인 스레드를 써서 저전력 모드에서 타이핑·스크롤을 끊는다";
    const r = shelfSection({ ...base, memory: { doc: "M", rows: [mem("m1aaaaaaaa", "옛 배움", "ios", undefined, "2026-11-01"), mem("m2bbbbbbbb", long, "ios", "타이핑·스크롤이 끊길 때 / 반복 애니메이션을 지을 때", "2026-12-19")] }, lines: [{ shelf: S, depth: "ref", tags: ["ios", "배포"] }] });
    expect(r.problems).toEqual([]);
    expect(r.body).toContain("- **배포는 태그로만** `rule:ops.tag-deploy`");
    expect(r.body).toContain(`선반 배움(열 때가 맞으면 끝의 명령으로 전문을 읽어요):\n- 열 때: 타이핑·스크롤이 끊길 때 / 반복 애니메이션을 지을 때 → ${long.slice(0, 40)}… \`dna shelf show "운영 배움" m2bbbbbb\`\n- 옛 배움 \`dna shelf show "운영 배움" m1aaaaaa\``);
    expect(r.body).not.toContain("스크롤을 끊는다");
    expect(r.memory).toEqual([{ depth: "ref", count: 2, why: `${S}:ref; 태그=ios, 배포` }]);
  });
  it("ref 메모리 줄이 상한을 넘으면 최근 것만 싣고 넘친 줄 수와 다 보는 명령을 적는다", () => {
    const rows = Array.from({ length: 40 }, (_, k) => mem(`m${String(k).padStart(2, "0")}aaaaaaa`, `배움 ${k} `.padEnd(60, "가"), undefined, "열 때 한 줄이 여기 있어요", `2026-12-${String(k % 28 + 1).padStart(2, "0")}`));
    const r = shelfSection({ ...base, memory: { doc: "M", rows }, lines: [{ shelf: S, depth: "ref" }] });
    const shown = r.body.split("\n").filter((l) => l.startsWith("- 열 때:")).length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(40);
    expect(r.body).toContain(`- ${40 - shown}줄 더: \`dna shelf show "운영 배움"\``);
  });
  it("넘친 줄이 모두 태그로 고른 것이면 그 태그로 거른 목록을 가리킨다", () => {
    const rows = Array.from({ length: 40 }, (_, k) => mem(`m${String(k).padStart(2, "0")}aaaaaaa`, `배움 ${k} `.padEnd(60, "가"), k % 2 ? "배포" : "열쇠", "열 때 한 줄이 여기 있어요"));
    const r = shelfSection({ ...base, memory: { doc: "M", rows: [...rows, mem("z1aaaaaaa", "고르지 않은 배움", "ios")] }, lines: [{ shelf: S, depth: "ref", tags: ["배포", "열쇠"] }] });
    expect(r.body).toMatch(/줄 더: `dna shelf show "운영 배움" --when "배포, 열쇠"`/);
  });
  it("line 메모리 줄이 상한을 넘으면 최근 것부터 싣고 넘친 줄은 ref 줄로 내린다", () => {
    const rows = Array.from({ length: 80 }, (_, k) => mem(`m${String(k).padStart(2, "0")}aaaaaaa`, `배움 ${k} `.padEnd(60, "가"), undefined, undefined, `2026-${k < 40 ? "11" : "12"}-${String(k % 28 + 1).padStart(2, "0")}`));
    const r = shelfSection({ ...base, memory: { doc: "M", rows }, lines: [{ shelf: S, depth: "line" }] });
    const full = r.body.split("\n").filter((l) => /^- 배움 \d+ .*\(2026-/.test(l));
    expect(full.length).toBeGreaterThan(0);
    expect(full.length).toBeLessThan(80);
    expect(full[0]).toContain("(2026-12-");
    expect(r.body).toContain("선반 배움(열 때가 맞으면");
    expect(r.body.length).toBeLessThan(6_000);
  });
  it("분류 표가 있으면 위 낱말 줄(태그=성능)이 아래 낱말(렌더링) 배움에 맞고, 같은 말 줄(태그=느림)도 이름으로 읽는다", () => {
    const { vocab } = vocabOf([
      { id: "w1", title: "성능", values: { [VOCAB_FIELDS.axis]: "관심", [VOCAB_FIELDS.same]: "느림" } },
      { id: "w2", title: "렌더링", values: { [VOCAB_FIELDS.axis]: "관심", [VOCAB_FIELDS.parent]: ["w1"] } },
    ]);
    const memory = { doc: "M", rows: [mem("m1aaaaaaaa", "반복 애니메이션은 렌더 서버로", "렌더링", "끊길 때")] };
    for (const tag of ["성능", "느림"]) {
      const r = shelfSection({ ...base, docs: [], memory, lines: [{ shelf: S, depth: "ref", tags: [tag] }], vocab });
      expect(r.body).toContain("- 열 때: 끊길 때 → 반복 애니메이션은 렌더 서버로");
    }
    // 표가 없으면 글자 그대로 맞댄다(지금까지와 같다)
    expect(shelfSection({ ...base, docs: [], memory, lines: [{ shelf: S, depth: "ref", tags: ["성능"] }] }).body).toBe("");
  });
});
