/**
 * 작업 문서 쓰기(원천 포트만): 묶음 아래에 만들고, 덧붙이고, 끝낸 것을 쓴 글에서 읽고, 묶음 밖 문서에는 덧붙이지 않는다
 * @intent rule:neuron.worklog-bundle@2
 */
import { describe, expect, it } from "vitest";
import { memorySource } from "../adapters/memory-source";
import { findWork, noteWork, startWork, workDone } from "./work-docs";

const NOW = new Date("2026-12-01T09:00:00Z");

describe("작업 문서(원천 포트)", () => {
  it("묶음 아래에 부탁 하나로 만들고, 한 일·결과·끝냄을 덧붙이면 찾기가 끝냄으로 읽는다", async () => {
    const src = memorySource(["bundle"]);
    const made = await startWork(src, "bundle", "로그인 고치기", "사용자가 막힘", NOW);
    if (!made.ok) throw new Error(made.error);
    const open = await findWork(src, "bundle", "로그인");
    expect(open.ok && open.docs.map((d) => workDone(d.body))).toEqual([false]);
    expect(await noteWork(src, "bundle", made.id, "토큰 기한을 고쳤어요", ["https://example.com/pr/9"], NOW, true)).toMatchObject({ ok: true });
    const found = await findWork(src, "bundle", undefined);
    if (!found.ok) throw new Error(found.error);
    expect(found.docs).toHaveLength(1);
    expect(found.docs[0]!.title).toBe("로그인 고치기");
    expect(found.docs[0]!.body).toBe("부탁: 로그인 고치기\n까닭: 사용자가 막힘\n시작: 2026-12-01T09:00Z\n\n## 한 일\n\n### 2026-12-01T09:00Z\n토큰 기한을 고쳤어요\n- 결과: https://example.com/pr/9\n- 끝냄");
    expect(workDone(found.docs[0]!.body)).toBe(true);
    const none = await findWork(src, "bundle", "없는 말");
    expect(none.ok && none.docs).toEqual([]);
  });

  it("묶음 아래에 없는 문서에는 덧붙이지 않는다", async () => {
    const src = memorySource(["bundle", "other"]);
    const elsewhere = await src.addDoc("other", "남의 문서", "");
    if (!elsewhere.ok) throw new Error(elsewhere.error);
    const r = await noteWork(src, "bundle", elsewhere.id, "덧붙임", [], NOW);
    expect(r.ok).toBe(false);
  });
});
