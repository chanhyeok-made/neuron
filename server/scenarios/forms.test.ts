/** 같은 시나리오를 세 꼴에서 돌린다(설계 판 2 7절의 시험 기준). 서비스 꼴은 주소·열쇠가 있을 때만 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FORMS, type Opened } from "./forms";
import { SCENARIOS } from "./scenarios";

describe.each(FORMS.map((f) => [f.name, f] as const))("꼴 %s", (_name, form) => {
  let opened: Opened | undefined;
  const pending = form.open();
  beforeAll(async () => { opened = await pending; });
  afterAll(async () => { await opened?.close(); });
  for (const s of SCENARIOS) {
    const runs = pending !== undefined && (!s.needs || form[s.needs]);
    it.runIf(runs)(s.name, async () => {
      await s.run(opened!, { eq: (a, b, what) => expect(a, what).toEqual(b) });
    });
  }
});
