/** 메모리 들이기는 제 칸만 바꾼다: 다른 들이기가 책·행에 더한 칸(문서 머리의 제목·판, 행 글·판)을 다시 들여도 지우지 않는다 @intent principle:data.no-loss@2 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>, owner: Awaited<ReturnType<typeof engine.open>>["owner"];
beforeAll(async () => {
  const p = await engine.open();
  owner = p.owner;
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-a");
  close = p.close;
});
afterAll(async () => { await close(); });

it("다시 들여도 책의 제목·더한 칸과 행의 더한 칸은 그대로, 제 칸(소개·값·차례)은 새 값", async () => {
  const c = { org: "org-a" };
  await d.importMemory(c, "book-1", "소개", [{ id: "m-1", title: "사실 하나", values: { 상태: "쓰는 중" } }]);
  await d.putItem(c, { id: "book-1", kind: "memory-book", line: "메모리", body: { intro: "소개", revision: 3 }, scope: "book-1" });
  const row = await d.getItem(c, "m-1");
  if (!row.ok) throw new Error("행이 없어요");
  await d.putItem(c, { id: "m-1", kind: "memory", line: "사실 하나", body: { ...row.item.body, revision: 2 }, scope: "book-1" });
  await d.importMemory(c, "book-1", "새 소개", [{ id: "m-1", title: "사실 하나", values: { 상태: "대체됨" } }]);
  const book = await d.getItem(c, "book-1"), m = await d.getItem(c, "m-1");
  expect(book.ok && book.item).toMatchObject({ line: "메모리", body: { intro: "새 소개", revision: 3 } });
  expect(m.ok && m.item).toMatchObject({ body: { values: { 상태: "대체됨" }, order: 0, revision: 2 } });
});

it("범위를 말하지 않는 쓰기는 있던 범위를 두고, 범위가 빈 같은 id는 메모리 들이기가 책 범위로 거둔다", async () => {
  const c = { org: "org-a" };
  await d.importMemory(c, "book-2", "소개", [{ id: "m-2", title: "둘", values: {} }]);
  await d.putItem(c, { id: "m-2", kind: "memory", line: "둘", body: { values: {} } });
  const kept = await d.getItem(c, "m-2");
  expect(kept.ok && kept.item.scope).toBe("book-2");
  await d.putItem(c, { id: "m-3", kind: "memory", line: "셋", body: { values: {} } });
  await d.importMemory(c, "book-2", "소개", [{ id: "m-2", title: "둘", values: {} }, { id: "m-3", title: "셋", values: {} }]);
  const adopted = await d.getItem(c, "m-3");
  expect(adopted.ok && adopted.item.scope).toBe("book-2");
  await d.putItem(c, { id: "m-4", kind: "memory", line: "넷", body: {}, scope: "book-x" });
  await expect(d.importMemory(c, "book-2", "소개", [{ id: "m-4", title: "넷", values: {} }])).rejects.toThrow("다른 범위");
});

/** 번호 책(대화마다 나눈 기억): 한 번호의 책끼리, 다른 번호의 책과 섞이지 않는다 @intent principle:code.server-judges@1 principle:data.no-loss@2 */
it("범위 열쇠와 번호 확인표는 제 책만 읽고 쓰고, 번호 책은 첫 사실에 생기며 대체는 지우지 않는다", async () => {
  const org = "org-a", n = "1436578f8e609129", other = "92edc15be0a56b01", ca = "aaaaaaaaaaaaaaaaaaaa", cb = "bbbbbbbbbbbbbbbbbbbb";
  const mine = `number:${n}.${ca}`, mine2 = `number:${n}.${cb}`, theirs = `number:${other}.${ca}`;
  const npc = { org, who: "npc", number: n, conv: ca };
  // 아직 쓰지 않은 번호 책은 빈 책
  expect(await d.memorySection(npc, mine)).toMatchObject({ ok: true, count: 0, text: "" });
  const a = await d.addFact(npc, mine, "이름은 미나");
  if (!a.ok) throw new Error(a.reason);
  expect(await d.addFact({ ...npc, conv: cb }, mine2, "다른 사람: 이름은 준")).toMatchObject({ ok: true });
  const b = await d.addFact(npc, mine, "좋아하는 것: 해파리", undefined);
  if (!b.ok) throw new Error(b.reason);
  const r = await d.addFact(npc, mine, "좋아하는 것: 문어", b.id);
  expect(r.ok).toBe(true);
  const got = await d.memorySection(npc, mine);
  expect(got.ok && got.text).toContain("이름은 미나");
  expect(got.ok && got.text).toContain("문어");
  expect(got.ok && got.text).not.toContain("해파리");
  expect(got.ok && got.text).not.toContain("준");
  // 대체한 사실은 행으로 남는다
  const old = await d.getItem({ org }, b.id);
  expect(old.ok && old.item.body).toMatchObject({ values: { 상태: "대체됨" } });
  expect(await d.addFact(npc, mine, "또", b.id)).toMatchObject({ ok: false });
  // 색인 줄의 짧은 id(행 꼬리 f-…)로도 대체한다: 줄에 실린 것으로 고를 수 있어야 세션이 바꾼다
  if (!r.ok) throw new Error(r.reason);
  const tag = r.id.slice(r.id.lastIndexOf(":") + 1);
  expect(tag).toMatch(/^f-[0-9a-f]+$/);
  const seen = await d.memorySection(npc, mine);
  expect(seen.ok && seen.text).toContain(`문어 (`);
  expect(seen.ok && seen.text).toContain(tag);
  expect(await d.addFact(npc, mine, "좋아하는 것: 고래", tag)).toMatchObject({ ok: true });
  const after = await d.memorySection(npc, mine);
  expect(after.ok && after.text).not.toContain("문어");
  // 같은 번호라도 번호 단위 표(conv 없음)나 다른 대화의 표로는 닿지 않는다
  expect(await d.memorySection({ org, who: "npc", number: n }, mine)).toMatchObject({ ok: false, reason: expect.stringContaining("conv") });
  expect(await d.addFact({ org, who: "npc", number: n }, mine, "몰래")).toMatchObject({ ok: false });
  expect(await d.memorySection({ ...npc, conv: cb }, mine)).toMatchObject({ ok: false });
  await expect(d.importMemory({ ...npc, conv: cb }, mine, "", [])).rejects.toThrow("conv");
  // 다른 번호의 책, 모양이 틀린 번호 책은 막힌다
  expect(await d.memorySection(npc, theirs)).toMatchObject({ ok: false });
  expect(await d.addFact(npc, theirs, "몰래")).toMatchObject({ ok: false });
  expect(await d.memorySection(npc, `number:${n}`)).toMatchObject({ ok: false });
  expect(await d.memorySection(npc, `number:${n}.npc-mina`)).toMatchObject({ ok: false });
  await expect(d.importMemory(npc, theirs, "", [])).rejects.toThrow("그 번호만");
  // 확인표 없는 구성원 열쇠도 번호 책에는 못 닿고, 서비스 열쇠는 닿는다
  expect(await d.memorySection({ org, who: "someone" }, mine)).toMatchObject({ ok: false });
  expect(await d.memorySection({ org }, mine)).toMatchObject({ ok: true, count: 4 });
  // 범위 열쇠는 제 범위의 책만
  expect(await d.memorySection({ org, scope: "book-1" }, "book-1")).toMatchObject({ ok: true });
  expect(await d.memorySection({ org, scope: "book-1" }, "book-2")).toMatchObject({ ok: false });
  expect(await d.memoryLifecycle({ org, scope: "book-1" }, "book-2")).toMatchObject({ ok: false });
});

/** 상대 책: 같은 상대면 대화가 바뀌어도 이어지고, 다른 상대·peer 없는 표로는 닿지 않는다 @intent principle:code.server-judges@1 */
it("상대 책(number:<번호>.peer.<상대>)은 그 상대를 실은 확인표만 닿고, 대화가 바뀌어도 같은 책이다", async () => {
  const org = "org-a", n = "1436578f8e609129", p = "0a0a0a0a0a0a0a0a", q = "0b0b0b0b0b0b0b0b", ca = "cccccccccccccccccccc", cb = "dddddddddddddddddddd";
  const book = `number:${n}.peer.${p}`;
  const first = { org, who: "npc", number: n, conv: ca, peer: p };
  expect(await d.addFact(first, book, "이름은 소라")).toMatchObject({ ok: true });
  // 같은 상대가 새 대화를 열어도 같은 책을 읽는다
  const again = await d.memorySection({ ...first, conv: cb }, book);
  expect(again.ok && again.text).toContain("이름은 소라");
  // 다른 상대, peer 없는 표(대화로만 좁힘), 번호 단위 표로는 닿지 않는다
  expect(await d.memorySection({ ...first, peer: q }, book)).toMatchObject({ ok: false, reason: expect.stringContaining("peer") });
  expect(await d.memorySection({ org, who: "npc", number: n, conv: ca }, book)).toMatchObject({ ok: false });
  expect(await d.addFact({ org, who: "npc", number: n }, book, "몰래")).toMatchObject({ ok: false });
  // 다른 번호가 같은 상대를 실어도 남의 책이다
  expect(await d.memorySection({ ...first, number: q }, book)).toMatchObject({ ok: false });
  expect(await d.memorySection(first, `number:${n}.peer.xyz`)).toMatchObject({ ok: false });
});

/**
 * 공용 항목 길(항목 읽기·쓰기·목록·색인·관계·내보내기·묶음·제안)도 번호 책 행에는 메모리 길과 같은 판정(itemAccess→memoryAccess)을 쓴다:
 * 범위 밖 쪽은 읽기에서 빠지고 쓰기는 막히며 막힌 쓰기는 아무것도 바꾸지 않고, 그 대화로 좁힌 표는 그대로 읽고 쓴다
 * @intent principle:code.same-check@1 principle:code.server-judges@1
 */
it("공용 항목 길은 번호 책 행을 그 대화로 좁힌 표·서비스 열쇠에만 보이고 쓰게 한다", async () => {
  const org = "org-c", n = "1436578f8e609129", ca = "cccccccccccccccccccccccc".slice(0, 20), cb = "dddddddddddddddddddd";
  await d.createOrg(org);
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  const book = `number:${n}.${ca}`, other = `number:${n}.${cb}`;
  const mine = { org, who: "npc", number: n, conv: ca }, wrong = { org, who: "npc", number: n, conv: cb }, bare = { org, who: "npc", number: n }, member = { org, who: "npc" };
  const f = await d.addFact(mine, book, "이름은 미나");
  if (!f.ok) throw new Error(f.reason);
  await d.addFact(wrong, other, "이름은 준");
  await d.putItem({ org }, { id: "doc-1", kind: "doc", line: "공용 글" });
  await d.putLinks({ org }, "doc-1", [{ name: "about", to: f.id, rev: null }]);
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const listJson = async (c: typeof mine | typeof bare | typeof member) => ids(JSON.parse((await d.listItemsJson(c)).text));

  for (const c of [wrong, bare, member]) {
    // 읽기: 빠지고(없는 행과 같게), 목록·색인·관계·내보내기에도 없다
    expect(await d.getItem(c, f.id)).toEqual({ ok: false, blocked: true });
    expect(await d.getItem(c, book)).toEqual({ ok: false, blocked: true });
    expect(ids(await d.listItems(c))).not.toContain(f.id);
    expect(await listJson(c)).not.toContain(f.id);
    expect(ids(await d.index(c))).not.toContain(book);
    expect((await d.links(c)).map((l) => l.to)).not.toContain(f.id);
    const ex = await d.exportOrg(c);
    if (!ex.ok) throw new Error(ex.reason);
    expect(JSON.stringify(ex.export)).not.toContain("미나");
    // 쓰기: 막히고 행·바뀐 기록·관계가 그대로다
    const before = await d.exportOrg({ org });
    await expect(d.putItem(c, { id: f.id, kind: "memory", line: "몰래" })).rejects.toThrow(/번호 책/);
    await expect(d.putItem(c, { id: "sneak", kind: "memory", line: "몰래", scope: book })).rejects.toThrow(/번호 책/);
    await expect(d.putItem(c, { id: `${book}:f-sneak`, kind: "memory", line: "몰래" })).rejects.toThrow(/번호 책/);
    expect(await d.putLinks(c, f.id, [])).toMatchObject({ ok: false });
    // 보이는 줄만 바꾸는 쓰기는 되고, 보이지 않는 줄은 지우지 않는다
    expect(await d.putLinks(c, "doc-1", [])).toMatchObject({ ok: true, removed: 0 });
    expect(await d.putLinks(c, "doc-1", [{ name: "x", to: f.id, rev: null }])).toMatchObject({ ok: false });
    expect(await d.propose(c, { action: "retire", id: f.id, origin: { kind: "hand" } })).toMatchObject({ ok: false, reason: expect.stringContaining("번호 책") });
    expect(await d.propose(c, { action: "add", item: { id: "sneak2", kind: "memory", line: "몰래" }, scope: book, origin: { kind: "hand" } })).toMatchObject({ ok: false });
    expect(await d.publishBundle(c, "pub", { pick: { ids: [f.id] }, note: "x" })).toMatchObject({ ok: false });
    const after = await d.exportOrg({ org });
    if (!before.ok || !after.ok) throw new Error("내보내기 실패");
    const tables = (e: typeof before.export) => JSON.stringify({ ...e, at: null });
    expect(tables(after.export)).toBe(tables(before.export));
  }

  // 그 대화로 좁힌 표는 공용 길로도 제 책을 읽고 쓴다(남의 대화 책은 여전히 빠진다)
  const got = await d.getItem(mine, f.id);
  expect(got.ok && got.item.line).toBe("이름은 미나");
  expect(await listJson(mine)).toEqual(expect.arrayContaining([book, f.id]));
  expect(await listJson(mine)).not.toContain(other);
  expect(ids(await d.index(mine))).toContain(book);
  expect((await d.links(mine)).map((l) => l.to)).toContain(f.id);
  const put = await d.putItem(mine, { id: f.id, kind: "memory", line: "이름은 미나(확인)" });
  expect(put).toMatchObject({ line: "이름은 미나(확인)", scope: book });
  // 서비스 열쇠는 모두 본다
  expect(await listJson({ org } as typeof mine)).toEqual(expect.arrayContaining([book, f.id, other]));
  // 목록 글 사본은 볼 수 있는 책 목록으로 나눈다: 책이 없는 대화들은 대화가 달라도 같은 사본 하나를 받고(대화마다 10MB를 새로 짓지 않게), 제 책이 있는 대화만 따로다
  const none = { org, who: "npc", number: n, conv: "abababababababababab" };
  const shared = await d.listItemsJson(bare);
  expect(await d.listItemsJson(none)).toBe(shared);
  expect(await d.listItemsJson(member)).toBe(shared);
  expect(await d.listItemsJson(mine)).not.toBe(shared);
});

/**
 * 파생 사본과 지연 쓰기도 같은 판정이다: 내보내기의 관계 바뀐 기록, 그리기 파일 입력, 제안(접수·적용 때·보기·제안함·내보내기).
 * 번호 책 행은 제안으로 바꾸지 않고(메모리 길로만), 수명 쓸기의 버리기 제안만 승인자가 행 id로 정한다(몸은 id만 보인다).
 * 기다리는 제안이 경계를 넘는 길(공용 행을 책으로 옮기기·거두기)은 막히고, 그래도 넘었으면 적용하지 않고 닫는다
 * @intent principle:code.same-check@1 principle:code.server-judges@1
 */
it("번호 책 행은 관계 기록·그리기 파일·제안에서도 그 대화로 좁힌 표·서비스 열쇠에만 닿는다", async () => {
  const org = "org-d", n = "2436578f8e609129", ca = "eeeeeeeeeeeeeeeeeeee", cb = "ffffffffffffffffffff";
  await d.createOrg(org);
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  await d.putMember({ org }, "boss", "person", [{ scope: "", role: "admin" }]);
  const book = `number:${n}.${ca}`, fid = `${book}:f-old`;
  const mine = { org, who: "npc", number: n, conv: ca }, wrong = { org, who: "npc", number: n, conv: cb }, member = { org, who: "npc" }, boss = { org, who: "boss" };
  await d.importMemory(mine, book, "소개", [{ id: fid, title: "이름은 미나", values: { 날짜: "2000-01-01" } }]);
  await d.putItem(mine, { id: `${book}:file`, kind: "file", line: "비밀 파일", body: { path: "skills/secret.md", text: "미나의 파일" } });
  await d.putItem({ org }, { id: "doc-1", kind: "doc", line: "공용 글" });
  await d.putLinks({ org }, "doc-1", [{ name: "about", to: fid, rev: null }]);
  await d.putLinks({ org }, "doc-1", []);
  const json = async (c: typeof mine | typeof member) => { const e = await d.exportOrg(c); if (!e.ok) throw new Error(e.reason); return JSON.stringify({ ...e.export, at: null }); };

  // (a) 관계를 바꾼 기록의 줄 목록에도 볼 수 없는 행 id가 없다(서비스 열쇠 내보내기엔 그대로 있다)
  for (const c of [wrong, member]) expect(await json(c)).not.toContain(fid);
  expect(await json({ org } as typeof member)).toContain(fid);
  // (b) 그리기 파일 입력에 남의 대화 책 파일이 없고, 그 대화로 좁힌 표에는 있다
  for (const c of [wrong, member]) expect(JSON.stringify(await d.renderFiles(c))).not.toContain("미나의 파일");
  expect((await d.renderFiles(mine)).files["skills/secret.md"]).toBe("미나의 파일");

  // (c) 접수: 번호 책 행·범위에 닿는 제안은 누구도(그 대화 표도) 내지 않는다
  const before = await json({ org } as typeof member);
  for (const c of [mine, wrong, member]) {
    expect(await d.propose(c, { action: "edit", item: { id: fid, kind: "memory", line: "바꿈" }, origin: { kind: "hand" } })).toMatchObject({ ok: false, reason: expect.stringContaining("제안으로") });
    expect(await d.propose(c, { action: "add", item: { id: "x-1", kind: "memory", line: "몰래" }, scope: book, origin: { kind: "hand" } })).toMatchObject({ ok: false });
  }
  // 경계 넘기(기다리는 제안이 건너가는 길): 공용 행을 책으로 옮기거나 거두지 못하고, 막힌 쓰기는 아무것도 바꾸지 않는다
  await d.putItem({ org }, { id: "doc-2", kind: "doc", line: "공용 둘" });
  await d.putItem(mine, { id: "m-in", kind: "note", line: "책 안 행", scope: book });
  const pend = await d.propose(member, { action: "edit", item: { id: "doc-2", kind: "doc", line: "제안한 글" }, origin: { kind: "hand" } });
  if (!pend.ok) throw new Error(pend.reason);
  const held = await json({ org } as typeof member);
  await expect(d.putItem(mine, { id: "doc-2", kind: "doc", line: "내 기억", scope: book })).rejects.toThrow(/번호 책/);
  await expect(d.putItem({ org }, { id: "m-in", kind: "note", line: "밖으로", scope: "" })).rejects.toThrow(/번호 책/);
  await expect(d.importMemory(mine, book, "소개", [{ id: "doc-2", title: "거둠", values: {} }])).rejects.toThrow(/번호 책/);
  expect(await json({ org } as typeof member)).toBe(held);
  expect(before).not.toBe(held);
  // 적용 때: 그래도 행이 책으로 넘어갔으면(여기선 DB로 바로 옮겨 흉내) 받아도 적용하지 않고 닫는다
  await owner.tx(async (s) => {
    await s.query("select set_config('neuron.org', $1, true)", [org]);
    expect(await s.query("update items set scope_id = $1 where org_id = $2 and id = 'doc-2' returning id", [book, org])).toHaveLength(1);
  });
  expect(await d.vote(boss, pend.id, { decision: "approve" })).toMatchObject({ ok: true, turn: { state: "closed" } });
  expect(await d.proposal(boss, pend.id)).toMatchObject({ ok: true, turn: { state: "closed" } });
  const kept = await d.getItem(mine, "doc-2");
  expect(kept.ok && [kept.item.line, kept.item.scope]).toEqual(["공용 둘", book]);
  expect(await d.events({ org }, 0, pend.id)).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "closed", data: { reason: expect.stringContaining("번호 책") } })]));

  // 승인자 예외: 수명 쓸기의 버리기 제안은 승인자에게 행 id만 보이고(글·값은 없다), 받으면 그 책 행을 버린다
  await d.putItem({ org }, { id: "lifecycle:memory", kind: "lifecycle", line: "메모리 수명", body: { ttlDays: 10, propose: true } });
  await d.lifecycleSweep();
  const [life] = (await d.proposals(boss)).filter((x) => x.proposal.by === "neuron-lifecycle");
  if (!life) throw new Error("수명 제안이 없어요");
  expect(life.proposal.payload).toEqual({ id: fid });
  expect(JSON.stringify(await d.proposals(boss))).not.toContain("미나");
  expect(await d.vote(boss, life.proposal.id, { decision: "approve" })).toMatchObject({ ok: true, turn: { state: "accepted" } });
  const gone = await d.getItem(mine, fid);
  expect(gone.ok && gone.item.body.state).toBe("retired");
  for (const c of [wrong, member]) expect(await json(c)).not.toContain("미나");
});

it("적용 때 번호 책 행을 바꾸는 제안은 수명 쓸기가 낸 버리기만 받는다: 예전에 받아 둔 바깥 제안은 보호 행을 바꾸지 않고 닫힌다", async () => {
  const org = "org-e", n = "2436578f8e609129", ca = "eeeeeeeeeeeeeeeeeeee";
  await d.createOrg(org);
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  await d.putMember({ org }, "boss", "person", [{ scope: "", role: "admin" }]);
  const book = `number:${n}.${ca}`, fid = `${book}:f-old`, member = { org, who: "npc" }, boss = { org, who: "boss" }, mine = { org, who: "npc", number: n, conv: ca };
  const fid2 = `${book}:f-old2`;
  await d.importMemory(mine, book, "소개", [{ id: fid, title: "이름은 미나", values: { 날짜: "2000-01-01" } }, { id: fid2, title: "이름은 두나", values: { 날짜: "2000-01-01" } }]);
  // 예전에(접수 막기 전) 저장된 바깥 제안을 흉내: 공용 행에 낸 버리기 제안을 저장소에서 그 책 행으로 돌린다. 하나는 수명 쓸기의 꼬리표·출처까지 베꼈다
  await d.putItem({ org }, { id: "doc-x", kind: "doc", line: "공용" });
  const forged: string[] = [];
  for (const look of [{ tags: [], origin: { kind: "hand" as const } }, { tags: ["lifecycle"], origin: { kind: "memory" as const, ref: `lifecycle:memory#${book}@2000-01-01` } }]) {
    const p = await d.propose(member, { action: "retire", id: "doc-x", ...look });
    if (!p.ok) throw new Error(p.reason);
    forged.push(p.id);
  }
  await owner.tx(async (s) => {
    // 제안 표는 앱 역할이 고치지 못한다(덧붙이기만): 이 트랜잭션만 주인 역할로
    await s.query("set local role none");
    await s.query("select set_config('neuron.org', $1, true)", [org]);
    expect(await s.query("update proposals set scope = $1, payload = $2 where org_id = $3 and id = any($4) returning id", [book, JSON.stringify({ id: fid }), org, forged])).toHaveLength(2);
    // 이전 판은 계정명 neuron-lifecycle도 막지 않았다: 꼬리표·출처를 베낀 제안은 계정명까지 같게 저장돼 있을 수 있다(낸 쪽 표시 maker는 없다)
    expect(await s.query("update proposals set by = 'neuron-lifecycle' where org_id = $1 and id = $2 and maker is null returning id", [org, forged[1]])).toHaveLength(1);
  });
  const changesOf = async (id: string) => (await owner.tx(async (s) => {
    await s.query("set local role none");
    return s.query<{ n: number }>("select count(*)::int as n from item_changes where org_id = $1 and item_id = $2", [org, id]);
  }))[0]!.n;
  const before = await changesOf(fid);
  for (const id of forged) expect(await d.vote(boss, id, { decision: "approve" })).toMatchObject({ ok: true, turn: { state: "closed" } });
  const kept = await d.getItem(mine, fid);
  expect(kept.ok && kept.item.body.state).toBeUndefined();
  expect(await changesOf(fid)).toBe(before);
  // 바깥 열쇠는 수명 쓸기의 이름으로 내지 못한다
  expect(await d.propose({ org, who: "neuron-lifecycle" }, { action: "retire", id: "doc-x", origin: { kind: "hand" } })).toMatchObject({ ok: false, reason: expect.stringContaining("수명 쓸기") });
  // 서버의 수명 쓸기가 낸 버리기는 그대로 받아 적용한다. 낸 쪽 표시 없는 옛 제안은 '이미 냄'으로 세지 않아 fid에도 다시 낸다
  await d.putItem({ org }, { id: "lifecycle:memory", kind: "lifecycle", line: "메모리 수명", body: { ttlDays: 10, propose: true } });
  await d.lifecycleSweep();
  const life = (await d.proposals(boss)).filter((x) => x.proposal.by === "neuron-lifecycle" && !forged.includes(x.proposal.id));
  expect(life.map((x) => x.proposal.payload).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))).toEqual([{ id: fid }, { id: fid2 }]);
  for (const x of life) expect(await d.vote(boss, x.proposal.id, { decision: "approve" })).toMatchObject({ ok: true, turn: { state: "accepted" } });
  for (const id of [fid, fid2]) {
    const gone = await d.getItem(mine, id);
    expect(gone.ok && gone.item.body.state).toBe("retired");
  }
});

it("내보내기의 바뀐 기록은 그때 사본이 번호 책에 있었으면, 지금 행이 책 밖이어도 그 책을 볼 수 있는 쪽만 받는다", async () => {
  const org = "org-f", n = "2436578f8e609129", ca = "eeeeeeeeeeeeeeeeeeee";
  await d.createOrg(org);
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  const book = `number:${n}.${ca}`, mine = { org, who: "npc", number: n, conv: ca }, member = { org, who: "npc" };
  await d.importMemory(mine, book, "소개", []);
  await d.putItem(mine, { id: "h-1", kind: "note", line: "책 안 비밀", scope: book });
  // 지금은 책 밖(저장소에서 옮겨 흉내: 문의 쓰기는 책 밖으로 옮기지 않는다)
  await owner.tx(async (s) => {
    await s.query("select set_config('neuron.org', $1, true)", [org]);
    await s.query("update items set scope_id = null, line = '공용' where org_id = $1 and id = 'h-1'", [org]);
  });
  const json = async (c: typeof member) => { const e = await d.exportOrg(c); if (!e.ok) throw new Error(e.reason); return JSON.stringify(e.export); };
  const pub = await json(member);
  expect(pub).toContain("h-1");
  expect(pub).not.toContain("책 안 비밀");
  expect(await json({ org } as typeof member)).toContain("책 안 비밀");
});

/** 맥락은 기억과 다른 종류로 짝 책에 쌓인다: 기억 색인에 섞이지 않고, 같은 판정으로 막고, 최근 것부터 싣는다 @intent concept:context@1 concept:memory@1 */
it("맥락 줄은 기억 색인에 실리지 않고, 남의 번호 책에는 못 쓰며, 최근 맥락은 새 줄부터 준다", async () => {
  const org = "org-a", n = "1436578f8e609129", ca = "cccccccccccccccccccc";
  const npc = { org, who: "npc", number: n, conv: ca }, book = `number:${n}.${ca}`;
  expect(await d.addContext(npc, book, "2026-12-17 미나와 해파리 이야기, 다음에 사진을 보여 주기로 하고 끝남")).toMatchObject({ ok: true });
  expect(await d.addContext(npc, book, "미나가 수족관에 다녀왔다고 함")).toMatchObject({ ok: true });
  expect(await d.addContext({ ...npc, conv: "dddddddddddddddddddd" }, book, "남의 책")).toMatchObject({ ok: false });
  expect(await d.addContext(npc, book, "두\n줄")).toMatchObject({ ok: false });
  expect(await d.memorySection(npc, book)).toMatchObject({ ok: true, count: 0 });
  const got = await d.contextSection(npc, book);
  if (!got.ok) throw new Error("못 읽었어요");
  expect(got.count).toBe(2);
  expect(got).toMatchObject({ shown: 2, hidden: 0, old: 0 });
  expect(got.text.split("\n").map((l) => l.slice(13)).sort()).toEqual(["2026-12-17 미나와 해파리 이야기, 다음에 사진을 보여 주기로 하고 끝남", "미나가 수족관에 다녀왔다고 함"]);
});
