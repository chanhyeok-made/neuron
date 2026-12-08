/** 세 꼴이 같은 결과를 내야 하는 시나리오. 꼴이 갖지 않은 것(여러 조직·로그인)을 바라는 시나리오는 그 꼴에서 돌지 않는다 */
import { randomBytes } from "node:crypto";
import { MEMORY_FIELDS as F, MEMORY_KINDS, MEMORY_STATES, type MemoryRow, memoryIndex } from "../../src/contracts/memory";
import { APPROVAL_SCENARIOS } from "./approval";
import type { Client, Opened } from "./forms";

export type Scenario = { name: string; needs?: "multiOrg" | "login"; run(o: Opened, expect: Expect): Promise<void> };
type Expect = { eq(a: unknown, b: unknown, what: string): void };
const uid = () => `t-${randomBytes(4).toString("hex")}`;

export const SCENARIOS: readonly Scenario[] = [
  {
    name: "항목을 쓰고 읽으면 쓴 그대로이고, 다시 쓰면 판이 오른다",
    async run(o, x) {
      const c = await o.org("org-a");
      const id = `rule:${uid()}`;
      x.eq((await c.put({ id, kind: "rule", line: "한 줄", body: { text: "전문" } })).item?.rev, 1, "첫 판");
      const g = await c.get(id);
      x.eq(g.ok && g.item, { id, kind: "rule", line: "한 줄", body: { text: "전문" }, scope: null, rev: 1 }, "읽은 값");
      x.eq((await c.put({ id, kind: "rule", line: "고친 줄" })).item?.rev, 2, "다시 쓴 판");
      x.eq((await c.list()).some((i) => i.id === id), true, "목록에 있음");
    },
  },
  {
    name: "조직 A 열쇠로 B의 행을 읽지도 덮지도 못한다(막힘으로 답한다)",
    needs: "multiOrg",
    async run(o, x) {
      const a: Client = await o.org("org-a"), b: Client = await o.org("org-b");
      const id = `rule:${uid()}`;
      await a.put({ id, kind: "rule", line: "A의 것" });
      const seen = await b.get(id);
      x.eq([seen.status, seen.ok], [403, false], "B가 A의 항목을 읽음");
      x.eq((await b.list()).some((i) => i.id === id), false, "B의 목록에 A의 항목");
      await b.put({ id, kind: "rule", line: "B가 쓴 것" });
      const still = await a.get(id);
      x.eq(still.ok && [still.item.line, still.item.rev], ["A의 것", 1], "B가 같은 id로 쓴 뒤 A의 항목");
    },
  },
  {
    name: "메모리를 id 그대로 들이면 수가 같고, 새 길이 그린 절이 지금 길의 절과 같다(다시 들이면 판이 오르지 않는다)",
    async run(o, x) {
      const c = await o.org("org-a");
      const book = `${randomBytes(4).toString("hex")}-0000-4000-8000-000000000000`;
      const id = (n: number) => `${n}${randomBytes(3).toString("hex")}0-1111-4111-8111-111111111111`;
      const [f1, f2, f3, b1, r1] = [1, 2, 3, 4, 5].map(id) as [string, string, string, string, string];
      const rows: MemoryRow[] = [
        { id: f1, title: "묶인 사실", values: { [F.date]: "2026-11-01", [F.state]: MEMORY_STATES.live } },
        { id: r1, title: "바뀐 사실", values: { [F.date]: "2026-11-02", [F.state]: MEMORY_STATES.replaced } },
        { id: f2, title: "짐작한 사실", values: { [F.date]: "2026-11-03", [F.state]: MEMORY_STATES.live, [F.check]: "짐작" } },
        { id: b1, title: "주제 요약", values: { [F.date]: "2026-11-04", [F.state]: MEMORY_STATES.live, [F.kind]: MEMORY_KINDS.bundle, [F.members]: [f1] } },
        { id: f3, title: "생성시각만 있는 사실", values: { [F.created]: "2026-11-05T01:02:03Z", [F.state]: MEMORY_STATES.live } },
      ];
      const intro = "같이 보는 사실이에요.";
      const got = await c.importMemory(book, intro, rows);
      x.eq([got.status, got.added, got.count], [200, rows.length, rows.length], "들인 수 = 원천 수");
      const now = memoryIndex(intro, rows).text;
      const drawn = await c.memorySection(book);
      x.eq([drawn.status, drawn.text], [200, now], "새 길의 절 = 지금 절");
      const again = await c.importMemory(book, intro, rows);
      x.eq([again.added, again.changed, again.same], [0, 0, rows.length], "다시 들이면 그대로");
      x.eq((await c.get(f1)).ok && (await c.get(f1) as { item: { rev: number } }).item.rev, 1, "판이 그대로");
      const moved = [rows[0]!, rows[1]!, { ...rows[2]!, values: { ...rows[2]!.values, [F.state]: MEMORY_STATES.replaced } }, rows[3]!, rows[4]!];
      x.eq((await c.importMemory(book, intro, moved)).changed, 1, "대체된 행 하나만 바뀜");
      x.eq((await c.memorySection(book)).text, memoryIndex(intro, moved).text, "대체한 뒤에도 같음");
    },
  },
  {
    name: "메모리 책은 다른 조직 열쇠로 그리지 못한다",
    needs: "multiOrg",
    async run(o, x) {
      const a = await o.org("org-a"), b = await o.org("org-b");
      const book = `${randomBytes(4).toString("hex")}-2222-4222-8222-222222222222`;
      await a.importMemory(book, "A의 책", []);
      x.eq((await b.memorySection(book)).status, 403, "B가 A의 책을 그림");
    },
  },
  {
    name: "색인은 종류를 모르고 같은 길로, 본문 없이 한 줄·출처·상태만 준다(전문은 항목 하나로 읽는다)",
    async run(o, x) {
      const c = await o.org("org-a");
      const k1 = `k${randomBytes(3).toString("hex")}`, k2 = `k${randomBytes(3).toString("hex")}`;
      const source = { repo: "acme/kit", commit: "abc123", path: "skills/one/SKILL.md", license: "MIT", copyright: "Copyright (c) 2026 Acme" };
      await c.put({ id: `${k1}:b`, kind: k1, line: "둘째", body: { text: "전문 B", source } });
      await c.put({ id: `${k1}:a`, kind: k1, line: "첫째", body: { text: "전문 A", state: "off" } });
      await c.put({ id: `${k2}:a`, kind: k2, line: "다른 종류" });
      const got = await c.index(k1);
      x.eq([got.status, got.lines], [200, [
        { id: `${k1}:a`, kind: k1, line: "첫째", rev: 1, source: null, state: "off" },
        { id: `${k1}:b`, kind: k1, line: "둘째", rev: 1, source, state: null },
      ]], "한 종류의 색인");
      const all = (await c.index()).lines ?? [];
      x.eq([k1, k2].map((k) => all.filter((l) => l.kind === k).length), [2, 1], "종류 없이 부르면 모든 종류");
      const full = await c.get(`${k1}:b`);
      x.eq(full.ok && full.item.body, { text: "전문 B", source }, "전문");
    },
  },
  {
    name: "색인에 다른 조직의 항목이 실리지 않는다",
    needs: "multiOrg",
    async run(o, x) {
      const a = await o.org("org-a"), b = await o.org("org-b");
      const k = `k${randomBytes(3).toString("hex")}`;
      await a.put({ id: `${k}:a`, kind: k, line: "A의 것" });
      x.eq((await b.index(k)).lines, [], "B의 색인에 A의 항목");
    },
  },
  {
    name: "관계 줄은 항목에서 나가는 것을 통째로 바꾸고, 쓴 차례로 읽히며, 같은 것을 다시 쓰면 그대로다(기대는 판까지)",
    async run(o, x) {
      const c = await o.org("org-a");
      const a = `rule:${uid()}`, b = `principle:${uid()}`;
      await c.put({ id: a, kind: "rule", line: "규칙" });
      const two = [{ name: "구체화하는 원칙", to: b, rev: 2 }, { name: "걸리는 개념", to: "concept:consumer", rev: null }];
      const r1 = await c.putLinks(a, two);
      x.eq([r1.status, r1.ok && [r1.added, r1.removed, r1.count]], [200, [2, 0, 2]], "처음 쓴 줄");
      x.eq((await c.links(a)).map((l) => [l.name, l.to, l.rev]), [["구체화하는 원칙", b, 2], ["걸리는 개념", "concept:consumer", null]], "읽은 줄(쓴 차례)");
      const again = await c.putLinks(a, two);
      x.eq(again.ok && [again.added, again.removed], [0, 0], "다시 쓰면 그대로");
      const swapped = await c.putLinks(a, [two[1]!, two[0]!]);
      x.eq(swapped.ok && [swapped.added, swapped.removed], [0, 0], "차례만 바꿈: 더하거나 빼지 않음");
      x.eq((await c.links(a)).map((l) => l.to), ["concept:consumer", b], "바꾼 차례로 읽음");
      const r2 = await c.putLinks(a, [{ name: "구체화하는 원칙", to: b, rev: 3 }]);
      x.eq(r2.ok && [r2.added, r2.removed, r2.count], [0, 1, 1], "판이 바뀐 줄 하나, 빠진 줄 하나");
      x.eq((await c.links(a)).map((l) => l.rev), [3], "기대는 판이 오름");
      x.eq((await c.putLinks(`rule:${uid()}`, two)).status, 403, "없는 항목에 줄을 닮");
    },
  },
  {
    name: "다른 조직 항목에는 관계 줄을 달지도 읽지도 못한다",
    needs: "multiOrg",
    async run(o, x) {
      const a = await o.org("org-a"), b = await o.org("org-b");
      const id = `rule:${uid()}`;
      await a.put({ id, kind: "rule", line: "A의 것" });
      await a.putLinks(id, [{ name: "기대는 것", to: "principle:x", rev: 1 }]);
      x.eq((await b.putLinks(id, [])).status, 403, "B가 A의 항목 줄을 바꿈");
      x.eq(await b.links(id), [], "B가 A의 줄을 읽음");
      x.eq((await a.links(id)).length, 1, "A의 줄은 그대로");
    },
  },
  {
    name: "열쇠가 틀리면 막는다",
    needs: "login",
    async run(o, x) {
      const r = await o.withKey!("nk_wrong").get("rule:x");
      x.eq(r.status, 401, "틀린 열쇠");
    },
  },
  ...APPROVAL_SCENARIOS,
];
