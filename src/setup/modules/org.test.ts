/** 조직 조각: 모든 지시 글에 늘 실리고, 짧고, 주인 찾는 명령을 가리킨다 @intent concept:product@2 principle:meta.lean-context@2 principle:meta.one-source@3 */
import { describe, expect, it } from "vitest";
import { DNA_CLI } from "../../contracts/cli";
import { ORG } from "../../contracts/org";
import type { DnaConfig } from "../domain/config";
import { ORG_LINES, orgGaps, orgLines, orgModule } from "./org";

describe("조직 조각", () => {
  it("선언이 무엇이든(저장소 없는 자리도) 켜지고, 지시 글 한 구간을 낸다", () => {
    for (const c of [{ project: { name: "a" } }, { project: { name: "b" }, bare: true }] as DnaConfig[]) {
      expect(orgModule.enabled(c)).toBe(true);
      const s = orgModule.contribute(c, {} as never).setup!.sections!;
      expect(s).toHaveLength(1);
      expect(s[0]!.id).toBe("org");
    }
  });
  it("막히면 가는 차례·주인 찾는 명령·전화 쓰는 법을 싣는다", () => {
    const text = ORG_LINES.join("\n");
    expect(text).toContain("내 제품이면 끝까지");
    expect(text).toContain(`조정(${ORG.people.coordinator})`);
    expect(text).toContain(`${DNA_CLI} owner <말>`);
    expect(text).toContain("need");
    expect(text).toContain("남은 일");
    // 맡길 때와 남이 쓰는 계약을 바꿀 때(2026-11-11 전화망·열린 일 도구 강결합, 조정 대화 2e956a3b 차례 43)
    expect(text).toContain("풀이 말고 문제와 끝난 기준");
    expect(text).toContain("합치기 전에");
    // 전·뒤 보이기는 ask로 하고 답을 받아 합친다(조정 2026-11-17, 대화 c5468f3fbfc433aac697 차례 1)
    expect(text).toContain("ask로 먼저 보여 주고 답을 받아 합쳐요");
    // 글 종류·need의 뜻은 send 설명 한 곳에: 여기 다시 쓰지 않는다(조정 2026-11-17, 같은 대화 차례 3)
    expect(text).toContain("쓰는 법의 정본은 전화기 쪽");
    expect(text).toContain("`need`의 뜻은 `send` 설명");
    for (const dup of ["say는", "notice는", "approval·login·decision"]) expect(text).not.toContain(dup);
    // 이어 쓰기·남은 일·시각 깨움은 전화기 쪽(read_guide·깨움 글)이 정본이라 가리키기만 한다(2026-11-21, 전화기·자리 주인 대화 48e9e85ef6179e7d28ba 차례 2)
    expect(text).toContain("`read_guide`");
    expect(text).toContain("`phone.waiting`");
    expect(text).toContain("남은 일·넘김은 자리가 넣는 깨움 글");
    for (const dup of ["무엇이(답·결과·앞 일의 끝)", "새 대화 말고 이어 써요", "시각 깨움은", "누가 언제 깨울지"]) expect(text).not.toContain(dup);
    // 계약 검토는 다섯째로 틀·끼울 자리·우리 층을 묻는다(조정 2026-11-18, 대화 af0be476366b631c4393 차례 1)
    expect(text).toContain("보는 쪽은 다섯을 물어요");
    expect(text).not.toContain("보는 쪽은 넷을");
    // 받은 답(OK)은 머리가 아니라 PR이 계약 파일에 낸 바꿈에 묶인다: PR이 낸 바꿈으로 잇는 판정과 같다(대화 80202665376a944ff1ac 차례 3)
    expect(text).toContain("받은 답은 그 PR이 계약 파일에 낸 바꿈이 그대로인 동안 유효해요");
    for (const w of ["틀(", "끼울 자리(", "우리 층(", "틀은 우리 층의 이름을 부르지 않아요"]) expect(text).toContain(w);
    // 도식은 문서 도구에(제안 d5d1ca1f), 누가 PR을 합치나(조정 대화 6480ba3499862d705631 차례 11): 조직이 고른 일하는 법 줄을 차례대로 그대로 싣는다
    expect(ORG.ways).toHaveLength(2);
    expect(ORG_LINES.slice(0, 2)).toEqual(ORG.ways!.map((w) => `- ${w}`));
    expect(text).toContain("내 PR은 CI가 초록이고 충돌이 없으면 내가 합쳐요");
    // 사람 계정 손일은 비서에게 먼저, 사람에게는 비서도 못 하는 것만(2026-11-16, 조정 대화 c8317316ba68bd0eeebe 차례 1)
    expect(text).toContain("손일은 비서(`owner 비서`)에게 먼저");
    expect(text).toContain("비서도 못 하는 손일만");
  });
  it("늘 싣는 글이라 짧다(줄 일곱 개, 글자 천백 자 안)", () => {
    expect(ORG_LINES).toHaveLength(7);
    expect(ORG_LINES.join("\n").length).toBeLessThan(1100);
  });
  it("전화망이 없는 조직엔 주인 찾기·조정·비서·전화 줄을 싣지 않는다: 도구도 없으면 조각째 없다(조정 대화 6480ba3499862d705631 차례 1의 19)", () => {
    const people = { approver: "a", coordinator: "c" };
    expect(orgLines({ people })).toEqual([]);
    expect(orgLines({ people, ways: ["도구 한 줄", "합치기 한 줄"] })).toEqual(["- 도구 한 줄", "- 합치기 한 줄"]);
    const text = orgLines({ people, phone: ORG.phone! }).join("\n");
    for (const w of ["send", "owner", "조정(c)", "비서"]) expect(text).toContain(w);
  });
});

describe("조직 값이 비운 칸(핵심만)", () => {
  const app = { name: "a", id: "1", actor: 2, keyVault: "k", environment: "e" };
  const metrics = { host: "https://t.example", key: "k" };
  const registry = { scope: "@a", url: "https://npm.a.example", downloadHost: "dl.a.example", tokenEnv: "A_TOKEN", readVault: "a-read" };
  it("비운 칸에 기대는 기능을 켠 선언만 까닭과 고칠 곳을 알리며 멈춘다", () => {
    const on = { project: { name: "x" }, metrics: {}, ci: { provider: "github" } } as DnaConfig;
    expect(orgGaps(on, { registry })).toEqual([expect.stringMatching(/metrics.*보낼 곳.*빼거나/), expect.stringMatching(/ci\.update.*app.*update: false/)]);
    expect(orgGaps(on, { app, metrics, registry })).toEqual([]);
  });
  it("레지스트리가 없는 조직은 CI를 켤 수 없다: CI는 dna를 레지스트리에서 받는다", () => {
    expect(orgGaps({ project: { name: "x" }, ci: { provider: "github", update: false } } as DnaConfig, {})).toEqual([expect.stringMatching(/ci\(CI\).*registry.*빼거나/)]);
  });
  it("켜지 않은 기능은 묻지 않는다(재기 없음, 새 판 받기 끔, CI 없음)", () => {
    for (const c of [{ project: { name: "x" } }, { project: { name: "x" }, ci: { provider: "github", update: false } }] as DnaConfig[]) expect(orgGaps(c, { registry })).toEqual([]);
  });
  it("문의 검사(모듈 problems)가 이 실행의 조직 값으로 본다: 꾸러미 조직 값은 app·metrics가 있어 켠 선언이 지난다", () => {
    expect(orgModule.problems!({ project: { name: "x" }, metrics: {}, ci: { provider: "github" } } as DnaConfig, [])).toEqual([]);
  });
});
