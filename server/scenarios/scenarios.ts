/** 세 꼴이 같은 결과를 내야 하는 시나리오. 꼴이 갖지 않은 것(여러 조직·로그인)을 바라는 시나리오는 그 꼴에서 돌지 않는다 */
import { randomBytes } from "node:crypto";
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
    name: "열쇠가 틀리면 막는다",
    needs: "login",
    async run(o, x) {
      const r = await o.withKey!("nk_wrong").get("rule:x");
      x.eq(r.status, 401, "틀린 열쇠");
    },
  },
];
