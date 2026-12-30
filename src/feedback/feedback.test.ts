import { expect, test } from "vitest";
import { FEEDBACK_FIELDS, FEEDBACK_SCHEMA, reportProblems, reportRow } from "../contracts/feedback";
import type { FeedbackInbox } from "./ports";
import { createdIso, openReports, renderReport, renderReports, reportLeak, reportRowOf, sameOpenReports, sendFeedback, setFeedbackState, settleReport } from "./use-cases";

const ok = { title: "의견 보내기 버튼이 안 눌려요", kind: "bug" as const, from: "vaultly 앱", by: "user-42", link: "https://vaultly.example/settings" };
const INBOX = "00000000-0000-4000-8000-000000000001";

test("제목·종류·보낸 곳이 있어야 하고, 링크는 https", () => {
  expect(reportProblems(ok)).toEqual([]);
  expect(reportProblems({ ...ok, title: " " }).length).toBe(1);
  expect(reportProblems({ ...ok, kind: "rant" as never }).length).toBe(1);
  expect(reportProblems({ ...ok, from: "" }).length).toBe(1);
  expect(reportProblems({ ...ok, link: "http://x" }).length).toBe(1);
});

// @intent rule:neuron.session-project@1
test("작업 요청은 주인이 맥락 없이도 판단하게 부모 일 링크와 본문(무엇·왜·끝난 기준)이 있어야 한다", () => {
  const req = { title: "제보함 키 권한 더하기", kind: "request" as const, from: "acme-org/acme-dna", link: "https://claude.ai/code/x", body: "무엇: ...\n왜: ...\n끝난 기준: ..." };
  expect(reportProblems(req)).toEqual([]);
  expect(reportProblems({ ...req, link: undefined })).toEqual(["작업 요청에는 이 일(부모 일)의 링크가 있어야 해요"]);
  expect(reportProblems({ ...req, body: " " })).toEqual(["작업 요청에는 무엇·왜·끝난 기준을 본문에 적어요"]);
  expect(reportRow(req).values.종류).toBe("작업 요청");
});

test("행은 칸 이름으로 값을 싣고 상태는 늘 새로로 시작한다(스키마에 있는 칸만)", () => {
  const row = reportRow(ok);
  expect(row).toEqual({ title: ok.title, body: "", values: { 종류: "버그", 상태: "새로", "보낸 곳": "vaultly 앱", "보낸 사람": "user-42", 링크: ok.link } });
  for (const name of Object.keys(row.values)) expect(FEEDBACK_SCHEMA.map((f) => f.name)).toContain(name);
  expect(reportRow({ title: "t", kind: "wish", from: "o/r" }).values).not.toHaveProperty(FEEDBACK_FIELDS.by);
});

test("받는 함에 그대로 내고, 몸이 틀리거나 함·키가 없으면 보내지 않는다", async () => {
  const sent: [string, unknown][] = [];
  const port: FeedbackInbox = { add: async (inbox, row) => { sent.push([inbox, row]); return { ok: true, id: "row-1" }; } };
  expect(await sendFeedback(port, INBOX, ok)).toEqual({ ok: true, id: "row-1" });
  expect(sent).toEqual([[INBOX, reportRow(ok)]]);
  expect((await sendFeedback(port, undefined, ok)).ok).toBe(false);
  expect((await sendFeedback(port, INBOX, { ...ok, kind: undefined })).ok).toBe(false);
  expect((await sendFeedback(null, INBOX, ok)).ok).toBe(false);
  expect(sent.length).toBe(1);
  const denied = await sendFeedback({ add: async () => ({ ok: false, error: "HTTP 403 connection_denied" }) }, INBOX, ok);
  expect(denied).toMatchObject({ ok: false, problems: [expect.stringMatching(/403.*키 권한에 제보함 쓰기를 더해요/)] });
  const scoped = await setFeedbackState({ add: async () => ({ ok: true, id: "r" }), setValues: async () => ({ ok: false, error: 'HTTP 403 {"error":"key_scope"}' }) }, "r1", "looking");
  expect(scoped).toMatchObject({ ok: false, error: expect.stringContaining("다른 권한으로 돌아가지 말고") });
});

test("상태 바꾸기: 상태 칸만 계약의 이름으로 보내고, 고치기를 모르는 받는 함은 까닭을 돌려준다", async () => {
  const sent: [string, Record<string, string>][] = [];
  const port: FeedbackInbox = { add: async () => ({ ok: true, id: "r" }), setValues: async (row, values) => { sent.push([row, values]); return { ok: true }; } };
  expect(await setFeedbackState(port, "r1", "fixed")).toEqual({ ok: true });
  expect(sent).toEqual([["r1", { [FEEDBACK_FIELDS.state]: "고침" }]]);
  expect((await setFeedbackState({ add: port.add }, "r1", "fixed")).ok).toBe(false);
  expect((await setFeedbackState(null, "r1", "fixed")).ok).toBe(false);
});

const row = (id: string, state: string, extra: Record<string, string> = {}) => ({ id, title: `제보 ${id}`, body: "본문", values: { [FEEDBACK_FIELDS.kind]: "버그", [FEEDBACK_FIELDS.state]: state, [FEEDBACK_FIELDS.from]: "o/r", ...extra } });

test("처리할 제보: 새로·보는 중만(all이면 모두), 들어온 차례대로", () => {
  const rows = [row("a", "새로"), row("b", "고침"), row("c", "보는 중", { [FEEDBACK_FIELDS.link]: "https://x/1" }), row("d", "안 함")];
  expect(openReports(rows).map((r) => r.id)).toEqual(["a", "c"]);
  expect(openReports(rows, true).map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  expect(openReports(rows)[1]).toEqual({ id: "c", title: "제보 c", kind: "버그", state: "보는 중", from: "o/r", link: "https://x/1", body: "본문" });
  expect(renderReports(openReports(rows))).toContain("- [새로] 제보 a (버그, o/r) 행 a");
  expect(renderReports([])).toBe("처리할 제보가 없어요");
  // 목록에는 본문을 싣지 않는다(본문은 show로)
  expect(renderReports(openReports(rows))).not.toContain("본문");
  expect(renderReports(openReports(rows))).toContain("node .neuron/neuron.mjs feedback show");
  // 들어온 날은 원천이 적는 생성시각(ISO)의 날짜만
  const at = openReports([row("e", "새로", { [FEEDBACK_FIELDS.created]: "2026-11-06T18:20:45.000Z" })]);
  expect(renderReports(at)).toContain("- [새로] 제보 e (버그, o/r, 2026-11-06) 행 e");
  expect(renderReport(at, "e")).toEqual({ ok: true, text: expect.stringContaining("들어온 날 2026-11-06") });
});

test("제보 하나 자세히: 본문 전체, 앞부분 id로도 찾되 여럿에 맞으면 거절", () => {
  const rows = openReports([row("abcdef01", "새로"), row("abcdef02", "고침"), { ...row("zz", "새로"), body: "긴 ".repeat(300) }], true);
  const one = renderReport(rows, "abcdef01");
  expect(one.ok && one.text).toContain("본문");
  expect(renderReport(rows, "zz").ok && (renderReport(rows, "zz") as { text: string }).text.length).toBeGreaterThan(600);
  expect(renderReport(rows, "abcdef").ok).toBe(false);
  expect(renderReport(rows, "nope").ok).toBe(false);
});

test("처리 적기: 상태 칸만 바꾸고, 고친 곳·까닭은 본문 끝에 덧붙인다(링크 칸은 제보자 것 그대로), 링크는 https만", async () => {
  const sent: Record<string, string>[] = [];
  const appended: [string, string][] = [];
  const port: FeedbackInbox = { add: async () => ({ ok: true, id: "x" }), setValues: async (_r, v) => { sent.push(v); return { ok: true }; }, appendBody: async (r, t) => { appended.push([r, t]); return { ok: true }; } };
  const on = "2026-11-16";
  expect(await settleReport(port, "r1", "fixed", { link: "https://github.com/o/r/pull/1", notes: " 판 1.2.3 ", on })).toEqual({ ok: true });
  expect(sent[0]).toEqual({ [FEEDBACK_FIELDS.state]: "고침" });
  expect(appended).toEqual([["r1", "2026-11-16 고침: https://github.com/o/r/pull/1 · 판 1.2.3"]]);
  // 덧붙일 것이 없으면 상태만
  expect(await settleReport(port, "r2", "looking", { on })).toEqual({ ok: true });
  expect(appended.length).toBe(1);
  expect(await settleReport(port, "r1", "dropped", { link: "ftp://x", on })).toEqual({ ok: false, error: "고친 곳(--link)은 https 주소나 change:<바뀐 기록 행 id>예요" });
  expect(appended.length).toBe(1);
  // PR 없이 원천 규칙만 고쳤으면 바뀐 기록 행을 고친 곳으로 남긴다
  expect(await settleReport(port, "r3", "fixed", { link: "change:c758ac62-ba70-4e70-adc7-d86cfdcb56a5", on })).toEqual({ ok: true });
  expect(appended[1]).toEqual(["r3", "2026-11-16 고침: change:c758ac62-ba70-4e70-adc7-d86cfdcb56a5"]);
  expect(await settleReport(port, "r3", "fixed", { link: "change:c758ac62", on })).toMatchObject({ ok: false });
  expect(await settleReport(null, "r1", "fixed", { on })).toEqual({ ok: false, error: "원천 키가 없거나 받는 함이 행 고치기를 몰라요" });
});

test("처리 적기: 고친 곳·까닭을 못 남기면 상태도 바꾸지 않는다(말없이 버리지 않는다)", async () => {
  const sent: Record<string, string>[] = [];
  const setValues = async (_r: string, v: Record<string, string>) => { sent.push(v); return { ok: true as const }; };
  const on = "2026-11-16";
  const noAppend = await settleReport({ add: async () => ({ ok: true, id: "x" }), setValues }, "r1", "fixed", { notes: "까닭", on });
  expect(noAppend).toMatchObject({ ok: false, error: expect.stringContaining("상태도 바꾸지 않았어요") });
  const failed = await settleReport({ add: async () => ({ ok: true, id: "x" }), setValues, appendBody: async () => ({ ok: false, error: "HTTP 403" }) }, "r1", "fixed", { link: "https://x/1", on });
  expect(failed).toMatchObject({ ok: false, error: expect.stringContaining("HTTP 403") });
  expect(sent).toEqual([]);
});

test("지시 글의 제보 구간은 내는 법 한 줄만, 처리·창구는 npx dna feedback 안내에", async () => {
  const { feedbackModule } = await import("../setup/modules/feedback");
  const { FEEDBACK_HELP } = await import("../contracts/feedback");
  const inbox = "022cab59-b3ee-4386-a407-ea93d649c7ea";
  const out = feedbackModule.contribute!({ project: { name: "svc" }, feedback: { inbox } } as never, {} as never) as { setup: { sections: { body: string }[] } };
  const body = out.setup.sections[0]!.body;
  expect(body.split("\n")).toHaveLength(2);
  expect(body).toContain("`node .neuron/neuron.mjs feedback`이 방법을 알려줘요");
  expect(body).not.toContain("feedback list");
  const help = FEEDBACK_HELP.join("\n");
  for (const w of ["feedback list", "feedback show", "feedback set", "sendFeedback"]) expect(help).toContain(w);
});

test("dna가 내는 행의 짝: 같은 제목·보낸 곳의 열린 행만(닫힌 것·다른 저장소는 아님)", () => {
  const rows = [row("a", "새로"), { ...row("b", "보는 중"), title: "제보 a" }, { ...row("c", "고침"), title: "제보 a" }, { ...row("d", "새로", { [FEEDBACK_FIELDS.from]: "o/x" }), title: "제보 a" }];
  expect(sameOpenReports(rows, "제보 a", "o/r")).toEqual(["a", "b"]);
  expect(sameOpenReports(rows, "제보 z", "o/r")).toEqual([]);
});

test("버그를 고침으로 닫으면 샌 규칙을 함께 받아 샌 줄을 짓고, 규칙이 없으면 닫지 않는다", () => {
  const row = (kind: string) => ({ id: "dc1d9b01-2593-4afb-95fa-a8c194fa7631", title: "판 겹침", body: "", values: { [FEEDBACK_FIELDS.kind]: kind, [FEEDBACK_FIELDS.created]: "2026-11-16 03:12:00.5+00" } });
  const pr = "https://github.com/o/r/pull/537";
  expect(reportLeak(row("버그"), "fixed", { rule: "principle:meta.check-over-memory", cause: "ignored", link: pr, fixedAt: "2026-11-17T09:00Z" }, { open: true })).toEqual({
    ok: true,
    leak: { rule: "principle:meta.check-over-memory", cause: "ignored", at: "2026-11-16T03:12:00.500Z", ref: "feedback:dc1d9b01-2593-4afb-95fa-a8c194fa7631", fixed: pr, fixedAt: "2026-11-17T09:00Z" },
  });
  const noRule = reportLeak(row("버그"), "fixed", { link: pr }, { open: true });
  expect(noRule.ok).toBe(false);
  expect(!noRule.ok && noRule.error).toContain("--rule <규칙 id> --cause");
  expect(reportLeak(row("버그"), "fixed", { rule: "unknown", cause: "missing" }, { open: true })).toEqual({ ok: false, error: "샌 줄의 반영한 곳이 없어요: --link <고친 PR|change:<바뀐 기록 행 id>>를 함께 줘요" });
  // 버그가 아닌 것, 고침이 아닌 상태는 규칙 없이 닫는다(고침이 아닌데 규칙을 주면 틀린 것)
  expect(reportLeak(row("바람"), "fixed", { link: pr }, { open: true })).toEqual({ ok: true, leak: null });
  expect(reportLeak(row("버그"), "dropped", {}, { open: true })).toEqual({ ok: true, leak: null });
  expect(reportLeak(row("버그"), "looking", { rule: "unknown" }, { open: true }).ok).toBe(false);
  // 새 제보를 받지 않는 함의 옛 버그 행: 규칙 없이도 고침으로 닫히고, 규칙을 주면 그대로 적는다
  expect(reportLeak(row("버그"), "fixed", {}, { open: false })).toEqual({ ok: true, leak: null });
  expect(reportLeak(row("버그"), "fixed", { rule: "unknown", cause: "missing", link: pr }, { open: false })).toMatchObject({ ok: true, leak: { rule: "unknown", cause: "missing" } });
});

test("제보 행은 id 앞부분으로도 찾고, 생성시각은 원천의 꼴도 읽는다", () => {
  const rows = [{ id: "abcdef12-0", title: "", body: "", values: {} }, { id: "abcdef99-0", title: "", body: "", values: {} }];
  expect(reportRowOf(rows, "abcdef12")?.id).toBe("abcdef12-0");
  expect(reportRowOf(rows, "abcdef")).toBeNull();
  expect(createdIso("2026-11-16T03:12:00Z")).toBe("2026-11-16T03:12:00.000Z");
  expect(createdIso("모름")).toBeUndefined();
});
