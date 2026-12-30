/**
 * 제보: 이 서비스에 들어온 제보를 받는 함(원천의 제보 데이터베이스)을 에이전트에 알린다. 창구는 서비스의 기능이고 neuron은 제품 이름을 모른다.
 * 칸 모양은 contracts/feedback.ts 한 곳이 정하고, 함은 dna init이 원천에 만든다(키로 만들 수 없으면 사람이 만든 데이터베이스 id를 적는다)
 */
import { isSourceRef } from "../../contracts/source";
import { FEEDBACK_COMMAND } from "../../contracts/feedback";
import { NEURON_FEEDBACK_INBOX } from "../../contracts/org";
import { PART_SCHEMAS } from "../domain/source-schema";
import { PRODUCT } from "../../contracts/neuron-package";
export { FEEDBACK_COMMAND } from "../../contracts/feedback";
import type { Facts } from "../domain/facts";
import type { Need } from "../domain/module";
import type { NeuronModule } from "../domain/module";
import { notDatabase, shapeNeeds } from "../domain/source-shape";
import { NEURON_CLI } from "../../contracts/cli";
import { inboxTakesReports } from "../../assembly";


export const feedbackModule: NeuronModule = {
  id: "feedback",
  enabled: (c) => !!c.feedback,
  checks: () => [{ id: "feedback.list", title: "제보 목록을 읽는다", probe: "command", command: `${NEURON_CLI} feedback list` }],
  problems: (c) => (isSourceRef(c.feedback!.inbox) ? [] : ["feedback.inbox는 원천의 제보 데이터베이스 id예요"]),
  // 함의 칸만 읽는다(행은 많고 볼 일이 없다). 원천을 읽는 곳은 의도와 같다(intent.source)
  // 쓸 수 있는지(owns)도 본다: 키 권한에 함 쓰기가 빠지면 제보가 그때서야 403으로 막힌다(2026-11-04 세션 키)
  wants: (c) => (c.intent?.source ? { docs: [{ source: c.intent.source, ids: [c.feedback!.inbox], owns: [c.feedback!.inbox], shallow: [c.feedback!.inbox] }] } : {}),
  contribute(c, f: Facts) {
    const inbox = c.feedback!.inbox;
    const d = f.docs?.[inbox];
    const needs: Need[] = [];
    const keyEnv = c.intent?.source?.keyEnv ?? "원천 키";
    if (f.docErrors?.[inbox]) needs.push({ by: "feedback", who: "human", say: `제보함 ${inbox}을 잠깐 읽지 못했어요(네트워크, ${f.docErrors[inbox]}): 다음 검사가 다시 봐요` });
    else if (f.writable?.[inbox] === false) needs.push({ by: "feedback", who: "human", say: `제보함 ${inbox}에 ${keyEnv}${f.keyViews?.[keyEnv]?.name ? `(${f.keyViews[keyEnv]!.name})` : ""}로 쓸 수 없어요(제보·상태 바꾸기가 막혀요): 이 저장소 키면 그 키 권한에 제보함 쓰기를 더하고, 다른 저장소의 키가 붙었으면 환경·비밀의 키를 바꿔요` });
    const shape = d && notDatabase("제보함", inbox, d);
    if (shape) needs.push({ by: "feedback", who: "agent", say: shape });
    // 빠진 칸·선택지는 apply가 `dna fields`로 더한다. 나머지 칸 어긋남은 알리기만
    if (d?.fields?.length) needs.push(...shapeNeeds("feedback", `제보함 ${inbox}`, PART_SCHEMAS.feedback, d.fields));
    // 열린 일 도구가 제보를 받으면 내는 법은 그 도구의 절에 있다: 남은 옛 제보함은 상태를 바꿀 수 있나만 본다
    if (!inboxTakesReports()) return { needs };
    // 늘 실리는 글엔 내는 법 한 줄만, 처리·창구는 부를 때(`npx neuron feedback`) 준다(meta.progressive, 2026-11-05 한 소비 저장소의 지시 글 상한)
    // 저장소 이름을 적는다: 프로젝트 스레드는 저장소 여럿의 지시 글을 함께 싣는데 "이 서비스"로만 적으면 다른 저장소의 제보함을 제 것으로 읽는다(2026-11-05 한 소비 저장소 세션이 neuron 저장소 제보함을 읽음)
    const body = [
      `${c.project.name}에 들어온 제보(고객·에이전트)는 원천의 제보 데이터베이스(${c.feedback!.inbox})에 행 하나씩 쌓여요.`,
      `- 일하다 이 서비스에서 걸린 것은 ${c.bare ? "이 자리 폴더" : "이 저장소 폴더"}에서 \`${FEEDBACK_COMMAND}\`로 내요.${inbox === NEURON_FEEDBACK_INBOX ? "" : ` ${PRODUCT} 자체(지시 글·훅·${PRODUCT} 명령)에서 걸린 것은 \`--to ${PRODUCT}\`을 붙여 이 조직 ${PRODUCT} 집(${PRODUCT}을 세운 원천)의 제보함에 내요.`} 제보 목록을 보거나 처리하거나 창구를 만들 때는 \`${NEURON_CLI} feedback\`이 방법을 알려줘요.`,
    ].join("\n");
    return { needs, setup: { sections: [{ id: "feedback", title: "제보", body }] } };
  },
};
