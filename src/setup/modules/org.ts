/**
 * 조직: 모든 지시 글에 늘 실리는 짧은 조각. 에이전트끼리 일하는 법(막히면 가는 차례, 주인 찾기, 전화 쓰는 법)을 한 곳에서 만든다.
 * 2026-11-05~11 대화 리뷰(문서 3d28660f)에서 사람에게 넘긴 19번 중 14번이 사람 일이 아니었고 주인 핑퐁이 반복돼서 정했다(제안 b123ae74, 설계 판 3의 3.2절).
 * 도식 둘 곳(제안 d5d1ca1f, 도식은 원천 문서에 그리는 규칙을 모든 자리로)과 사람 계정 손일은 login(제안 d4393b06)은 2026-11-16 조정 제안으로 더했다.
 * 사람 계정 손일은 사람보다 비서에게 먼저는 2026-11-16 비서 만들기 대화(35b6481c032e2142f5d6 차례 32·36·39 "비서가 다 할 수 있어야 함")에서 거듭 말해 조정이 부탁했다(대화 c8317316ba68bd0eeebe 차례 1).
 * 보이고 답을 기다리는 글은 ask로는 2026-11-17 조정이 부탁했다(대화 c5468f3fbfc433aac697 차례 1): 조정 자리가 say로 세션을 띄우지 않게 됐고, 11-16에 늦어서 해가 된 셋이 모두 전·뒤 보이기·리뷰 부탁을 say로 쓴 것이었다.
 * 같은 날 조정이 다시 부탁했다(대화 c5468f3fbfc433aac697 차례 3): say의 뜻이 자리 안내·send 설명·여기 세 곳에 있어 땜질이 됐다. 전화 줄은 글 종류·need의 뜻(say·notice·need 셋 다 send 설명에 있다)을 다시 쓰지 않고 send 설명을 가리킨다(meta.one-source). 전·뒤 줄의 ask는 뜻이 아니라 할 일이라 둔다.
 * 남은 일 줄은 "누가 언제 깨울지"를 적게 해서 세션들이 시각 깨움으로 미뤘다. 2026-11-17 말(대화 3a2deeb1d42ab8b41249 차례 103)을 meta.trigger-over-timer로 올리고, 여기는 무엇이 일으키는지를 적게 한다(조정 부탁 대화 6609a1ab4baceedecb11 차례 1).
 * 계약 검토 다섯째 물음(틀인가·끼울 자리인가·우리 층인가, 낱말과 뜻의 정본은 contracts/framework-line.ts)은 오픈소스화(큰 틀을 공개하고 우리 것은 그 위 한 층) 대비로 2026-11-18 조정이 부탁했다(대화 af0be476366b631c4393 차례 1, 허락 대화 fafb4d5a97392f5c0e46 차례 3). 낱말 뜻은 줄 안에 짧게 둔다: 따로 두면 늘 싣는 글이 가리키는 곳을 하나 더 열어야 한다.
 * 2026-11-21 전화기·자리 주인이 길잡이(read_guide)를 내고 늘 싣는 안내를 줄이며 남은 일 줄(listen/hand.mjs NEXT_MOVE_LINE)을 깨움 글에 두었다(자리는 틀이라 이 조직 절에 기댈 수 없다, 대화 48e9e85ef6179e7d28ba 차례 2).
 *   그래서 전화 줄은 이어 쓰기·남은 일·시각 깨움을 다시 쓰지 않고 정본(send 설명·read_guide·깨움 글)만 가리킨다(meta.one-source). 시각 깨움의 뜻은 늘 싣는 메타 절(meta.trigger-over-timer)과 phone.waiting에 있다.
 * 주인 지도(제품 표)는 src/directory가 정하고 여기는 찾는 명령만 가리킨다. 늘 싣는 글이라 꼭 필요한 것만 짧게(meta.lean-context)
 * @intent concept:product@2 principle:meta.lean-context@2 principle:meta.one-project@3 principle:meta.one-source@3
 */
import { DNA_CLI } from "../../contracts/cli";
import { lineQuestion } from "../../contracts/framework-line";
import { type Org, ORG } from "../../contracts/org";
import type { DnaConfig } from "../domain/config";
import type { DnaModule } from "../domain/module";
import { PRODUCT } from "../../contracts/dna-package";

/**
 * 선언이 켠 기능 가운데 조직 값이 비운 칸(app·재기 싱크)에 기대는 것(순수): 틀린 곳마다 한 줄. 비면 맞다.
 * 핵심만 쓰는 조직은 app·phone·재기 싱크를 지어내지 않고 비운다(contracts/org-shape). 그 칸을 읽는 기능을 켠 선언은 문에서 까닭과 고칠 곳을 알리며 멈춘다:
 * 지어낸 값이나 남의 조직 값으로 조용히 돌지 않게(principle:data.fail-loudly). phone은 선언이 켜는 기능이 없어 여기 없다(dna 저장소의 받는 번호 올리기만 읽는다).
 * @intent principle:data.fail-loudly@1
 */
export function orgGaps(c: DnaConfig, org: Pick<Org, "app" | "metrics" | "registry"> = ORG): string[] {
  const out: string[] = [];
  // CI는 dna 꾸러미를 레지스트리에서 받는다(받은 꾸러미 폴더가 없다): 레지스트리가 없는 조직의 CI는 dna를 받지 못해 빨갛다
  if (c.ci && !org.registry) out.push(`선언에 ci(CI)가 있는데 조직 값에 registry(${PRODUCT} 꾸러미를 받는 곳)가 없어요: CI는 ${PRODUCT}을 레지스트리에서 받아요. 선언에서 ci를 빼거나 조직 값에 registry를 줘요`);
  if (c.metrics && !org.metrics) out.push("선언에 metrics(재기)가 있는데 조직 값에 metrics(보낼 곳)가 없어요: 선언에서 metrics를 빼거나 조직 값에 metrics를 줘요");
  if (c.ci?.provider === "github" && c.ci.update !== false && !org.app) out.push("선언의 CI가 새 판 받기(ci.update)를 켰는데 조직 값에 app(새 판 받기 GitHub App)이 없어요: ci에 `update: false`를 두거나 조직 값에 app을 줘요");
  return out;
}

/**
 * 조각의 줄들(순수): 시험이 그대로 본다. 조직이 고른 일하는 법(ways) 줄들과, 전화망(phone)이 있는 조직만 에이전트끼리 일하는 법(주인 찾기·조정·비서·전화).
 * 전화망이 없는 조직은 주인에게 부탁할 번호도 조정도 없다: 그 줄들을 실으면 없는 도구를 쓰라는 남의 조직 글이 된다(조정 대화 6480ba3499862d705631 차례 1의 19)
 */
export function orgLines(org: Pick<Org, "ways" | "phone" | "people"> = ORG): string[] {
  return [
    // 조직이 고른 일하는 법(도구·합치기 등)은 조직 값이 준다: 틀은 그 줄의 뜻도 도구 이름도 모른다(meta.layers)
    ...(org.ways ?? []).map((w) => `- ${w}`),
    ...(org.phone ? [
      `- 막히면 이 차례로 가요: 내 제품이면 끝까지(세션 도구에 없으면 내 제품에 도구를 더하는 것까지) → 남의 제품이면 주인에게 직접(무엇·왜·끝난 기준) → 주인을 모르거나 주인끼리 안 맞으면 조정(${org.people.coordinator}) → 사람 계정으로만 되는 손일은 비서(\`owner 비서\`)에게 먼저(무엇·왜·끝난 기준) → 사람에게는 허락·결정과 비서도 못 하는 손일만.`,
      `- 주인 찾기: \`${DNA_CLI} owner <말>\`. 나온 번호를 전화기 \`send\`의 \`to\`에 넣어요. 내 번호를 넣으면 내가 맡은 것과 기대 역할이 나와요.`,
      "- 맡길 때는 풀이 말고 문제와 끝난 기준을 적어요. 어떻게 지을지는 받는 주인이 정해요.",
      `- 다른 제품이 쓰는 길·계약을 더하거나 바꿀 때는 합치기 전에 지금과 바뀐 뒤의 모양을 그 제품의 주인(\`owner\`로 찾기)과 조정에게 ask로 먼저 보여 주고 답을 받아 합쳐요. 받은 답은 그 PR이 계약 파일에 낸 바꿈이 그대로인 동안 유효해요(머리가 바뀌거나 main을 받아도). 그 바꿈이 달라지면 다시 받아요. 보는 쪽은 다섯을 물어요: 두 번째로 쓰는 쪽이 와도 이 코드를 안 고치나, 계약에 한쪽의 이름·사정이 들어 있나, 새 설정이 보이는 곳에 있나, 막으려는 것을 처음부터 주지 않을 수는 없나, 이것은 ${lineQuestion()}.`,
      "- 전화: 쓰는 법의 정본은 전화기 쪽이에요. 글 종류(kind)와 `need`의 뜻은 `send` 설명, 주제마다의 전문은 `read_guide`(기다리지 않기·깨움은 `phone.waiting`), 깨운 세션이 끝내기 전 남은 일·넘김은 자리가 넣는 깨움 글이에요.",
    ] : []),
  ];
}
/** 이 실행의 조직 값으로 지은 줄들 */
export const ORG_LINES: readonly string[] = orgLines();

export const orgModule: DnaModule = {
  id: "org",
  enabled: () => true,
  problems: (c) => orgGaps(c),
  // 실을 줄이 없으면(일하는 법도 전화망도 없는 조직) 조각째 싣지 않는다
  contribute: () => ({ setup: { sections: ORG_LINES.length ? [{ id: "org", title: "조직(에이전트끼리 일하는 법)", body: ORG_LINES.join("\n") }] : [] } }),
};
