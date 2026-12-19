/** @intent principle:meta.one-source@3 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { ProjectRecord } from "../../contracts/project";
import { changedReads, ownSharedParts, readerGaps, readerKeyDocs, readTarget, type SeenDoc, sharedPartsOf } from "./shared-rules";

const mailbox: ProjectRecord = { id: "PM", name: "post-box", home: "HM" };
const orchard: ProjectRecord = { id: "PS", name: "orchard", home: "HS" };
const reader = (reads: string[], name = "review"): ProjectRecord => ({ id: `P-${name}`, name, home: `H-${name}`, ...(reads.length ? { reads } : {}) });
const all = (self: ProjectRecord) => [self, mailbox, orchard];
const doc = (id: string, parent: string, part: SeenDoc["part"], access = "read"): SeenDoc => ({ id, title: id, access, parent, ...(part ? { part } : {}) });
const mailboxRules = [doc("m-rules", "HM", "rules"), doc("m-context", "HM", "context"), doc("m-spec", "HM", "spec")];

describe("남의 프로젝트 규칙 읽기(판정)", () => {
  it("칸에 있는 프로젝트만 대상이 되고, 없거나 자신이면 원천에 묻기 전에 실패한다", () => {
    const self = reader(["PM"]);
    expect(readTarget(self, all(self), "post-box")).toEqual({ ok: true, project: mailbox });
    expect(readTarget(self, all(self), "PM")).toEqual({ ok: true, project: mailbox });
    expect(readTarget(self, all(self), "orchard")).toMatchObject({ ok: false, error: expect.stringContaining("\"읽는 프로젝트\"에 orchard가 없어요") });
    expect(readTarget(self, all(self), "nope")).toMatchObject({ ok: false });
    expect(readTarget(self, all(self), "review")).toMatchObject({ ok: false, error: expect.stringContaining("자신") });
  });
  it("읽을 부분은 그 .dna 아래 규칙 쪽 부분뿐이고(메모리·제보·작업 기록은 빼고) 규칙부터 차례로", () => {
    const seen = [doc("m-spec", "HM", "spec"), doc("m-memory", "HM", "memory"), doc("m-rules", "HM", "rules"), doc("s-rules", "HS", "rules")];
    expect(sharedPartsOf(mailbox, seen).map((d) => d.id)).toEqual(["m-rules", "m-spec"]);
  });
  it("키가 칸과 맞으면 어긋남이 없다", () => {
    const self = reader(["PM"]);
    expect(readerGaps(self, all(self), mailboxRules)).toEqual({ missing: [], extra: [] });
  });
  it("칸에 더했는데 키를 아직 다시 받지 않았으면 규칙이 빠진 것이다(맥락·스펙은 대상에 없을 수 있어 빠졌다고 하지 않는다: 대상의 필수 부분은 그 저장소 check가 본다)", () => {
    const self = reader(["PM", "PS"]);
    expect(readerGaps(self, all(self), mailboxRules).missing).toEqual(["orchard의 rules 읽기"]);
    expect(readerGaps(self, all(self), [doc("m-rules", "HM", "rules"), doc("m-spec", "HM", "spec")]).missing).toEqual(["orchard의 rules 읽기"]);
  });
  it("칸에서 뺐는데 키가 아직 읽으면 묻지 않아도 넓은 쪽 어긋남으로 보인다", () => {
    const self = reader([]);
    expect(readerGaps(self, all(self), mailboxRules).extra).toEqual([
      "post-box의 m-rules(read): \"읽는 프로젝트\"에 없어요",
      "post-box의 m-context(read): \"읽는 프로젝트\"에 없어요",
      "post-box의 m-spec(read): \"읽는 프로젝트\"에 없어요",
    ]);
    // 키마다 받은 문서가 없는 원천(byKey false)은 보이는 것이 조직 판정이라 넘치는 것을 세지 않는다
    expect(readerGaps(self, all(self), mailboxRules, false).extra).toEqual([]);
  });
  it("규칙 쪽이 아닌 부분(메모리)을 읽거나 읽기보다 넓게 받으면 넘치는 것, 넣기(남의 받은함)는 읽지 못하는 권한이라 세지 않는다", () => {
    const self = reader(["PM"]);
    const seen = [...mailboxRules.slice(0, 2), doc("m-memory", "HM", "memory"), doc("m-spec", "HM", "spec", "write"), doc("s-inbox", "HS", "feedback", "append"), doc("other", "H-unknown", "rules")];
    expect(readerGaps(self, all(self), seen).extra).toEqual(["post-box의 m-memory(read): 규칙 쪽 부분이 아니에요", "post-box의 m-spec: 읽기만 받아요(지금 write)"]);
  });
  it("이름을 모른다: 둘째로 읽는 쪽도 칸만 채우면 같은 길이다", () => {
    const speedo = reader(["PM"], "speedo");
    expect(readTarget(speedo, all(speedo), "post-box")).toEqual({ ok: true, project: mailbox });
    expect(readerGaps(speedo, all(speedo), mailboxRules)).toEqual({ missing: [], extra: [] });
  });
  describe("키에 줄 문서(readerKeyDocs)", () => {
    const self = reader(["PM"]);
    const given = [{ project: "post-box", part: "rules", ref: "r" }, { project: "PM", part: "context", ref: "c" }, { project: "post-box", part: "spec", ref: "s" }];
    it("칸에 있는 프로젝트의 규칙 쪽 부분에 읽기만", () => {
      expect(readerKeyDocs(self, all(self), given)).toEqual({ ok: true, docs: [{ id: "r", access: "read" }, { id: "c", access: "read" }, { id: "s", access: "read" }], later: [] });
    });
    it("규칙 쪽이 아닌 부분(메모리)은 몸을 내지 않는다", () => {
      expect(readerKeyDocs(self, all(self), [...given, { project: "post-box", part: "memory", ref: "m" }])).toMatchObject({ ok: false, error: expect.stringContaining("memory는 규칙 쪽 부분이 아니에요") });
    });
    it("칸에 없는 프로젝트의 부분은 몸을 내지 않는다", () => {
      expect(readerKeyDocs(self, all(self), [...given, { project: "orchard", part: "rules", ref: "x" }])).toMatchObject({ ok: false, error: expect.stringContaining("\"읽는 프로젝트\"에 orchard가 없어요") });
    });
    it("대상은 하나씩 따로: 맥락이 없는 대상(규칙·스펙만)도 받고, 줄을 못 준 대상은 빼고 몸을 내되 later로 알린다", () => {
      const two = reader(["PM", "PS"]);
      const noContext = [{ project: "post-box", part: "rules", ref: "r" }, { project: "post-box", part: "spec", ref: "s" }];
      expect(readerKeyDocs(two, all(two), noContext)).toEqual({ ok: true, docs: [{ id: "r", access: "read" }, { id: "s", access: "read" }], later: ["orchard(rules id 없음)"] });
      expect(readerKeyDocs(two, all(two), [])).toEqual({ ok: true, docs: [], later: ["post-box(rules id 없음)", "orchard(rules id 없음)"] });
    });
    it("어느 이름도 모른다: 둘째로 읽는 쪽도 칸만 채우면 같은 판정", () => {
      const speedo = reader(["PM"], "speedo");
      expect(readerKeyDocs(speedo, all(speedo), given)).toMatchObject({ ok: true });
    });
  });
});

describe("내가 내놓는 규칙 쪽 부분(ownSharedParts)", () => {
  it("선언이 건 부분 가운데 규칙 쪽만, 읽는 쪽 몸에 넣을 --read 줄로(메모리·제보·작업 기록은 내지 않는다)", () => {
    const out = ownSharedParts({ id: "PM", name: "post-box" }, { rules: ["r"], spec: ["s"], memory: ["m"], feedback: ["f"], worklog: ["w"] });
    expect(out.parts).toEqual([{ part: "rules", ref: "r" }, { part: "spec", ref: "s" }]);
    expect(out.read).toEqual(["PM:rules=r", "PM:spec=s"]);
  });
  it("내놓은 줄은 읽는 쪽 판정(readerKeyDocs)이 그대로 받는다", () => {
    const self = reader(["PM"]);
    const out = ownSharedParts(mailbox, { rules: ["r"], context: ["c"] });
    const given = out.read.map((l) => { const m = /^([^:]+):([^=]+)=(.+)$/.exec(l)!; return { project: m[1]!, part: m[2]!, ref: m[3]! }; });
    expect(readerKeyDocs(self, all(self), given)).toEqual({ ok: true, docs: [{ id: "r", access: "read" }, { id: "c", access: "read" }], later: [] });
  });
});

describe("읽는 프로젝트 칸 바꾸기(changedReads)", () => {
  const dna: ProjectRecord = { id: "PD", name: "acme-dna", home: "HD" };
  const list = (self: ProjectRecord) => [self, mailbox, orchard, dna];
  it("목록 주인 자리는 대상을 더하고, 이미 있는 것은 그대로 두고 새로 더한 것만 알린다", () => {
    const self = reader(["PM"]);
    const r = changedReads("PD", list(self), "review", ["post-box", "orchard", "orchard"], "grant");
    expect(r).toMatchObject({ ok: true, reads: ["PM", "PS"] });
    expect(r.ok && r.changed.map((x) => x.name)).toEqual(["orchard"]);
  });
  it("빼기는 칸에 있던 것만 바뀐 것으로 센다", () => {
    const self = reader(["PM", "PS"]);
    const r = changedReads("PD", list(self), "P-review", ["orchard"], "revoke");
    expect(r).toMatchObject({ ok: true, reads: ["PM"] });
    expect(changedReads("PD", list(self), "review", ["acme-dna"], "revoke")).toMatchObject({ ok: true, reads: ["PM", "PS"], changed: [] });
  });
  it("읽는 쪽 자리는 제 칸을 고치지 못한다(스스로 읽기를 넓히지 않게)", () => {
    const self = reader(["PM"]);
    expect(changedReads("P-review", list(self), "review", ["orchard"], "grant")).toMatchObject({ ok: false, error: expect.stringContaining("스스로") });
  });
  it("모르는 이름이 하나라도 있거나 자기 자신을 넣으면 아무것도 바꾸지 않고 실패한다", () => {
    const self = reader([]);
    expect(changedReads("PD", list(self), "review", ["orchard", "nope"], "grant")).toMatchObject({ ok: false, error: expect.stringContaining("nope") });
    expect(changedReads("PD", list(self), "review", ["review"], "grant")).toMatchObject({ ok: false });
    expect(changedReads("PD", list(self), "nobody", ["orchard"], "grant")).toMatchObject({ ok: false });
    expect(changedReads("PD", list(self), "review", [], "grant")).toMatchObject({ ok: false });
  });
});
