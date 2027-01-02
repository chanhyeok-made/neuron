/** 플랫폼 도구를 에이전트에 알린다: 선언에서 고른 도구의 명령을 지시 글에, 허락이 필요 없는 명령은 묻지 않는 허락으로. 명령·허락·설정 검사는 도구가 정하고 여기서 다시 정하지 않는다 */
import { guideOf } from "../domain/origins";
import { toolCommandLine } from "../../contracts/tool";
import type { NeuronModule } from "../domain/module";
import { NEURON_CLI } from "../../contracts/cli";

export const toolsModule: NeuronModule = {
  id: "tools",
  enabled: (c) => !!c.tools && Object.keys(c.tools).length > 0,
  problems: (c, tools) => tools.filter((t) => t.id in c.tools!).flatMap((t) => (t.settingsProblems?.(c.tools![t.id]) ?? []).map((p) => `tools.${t.id}: ${p}`)),
  contribute(c, f) {
    const picked = f.tools.filter((t) => t.id in c.tools!);
    const lines = picked.flatMap((t) => [`- ${t.platform}(\`${t.id}\`, 도움말 \`${NEURON_CLI} tool ${t.id}\`)`, ...t.commands.map((x) => `  - \`${toolCommandLine(t, x)}\`: ${x.say}${x.approval === "human" ? " **사람이 이 일을 하라고 한 줄을 써야 해요.**" : ""}`)]);
    return {
      setup: {
        sections: [{ id: "tools", title: "플랫폼 도구", from: guideOf("tools", "플랫폼 도구"), body: `배포·제출 같은 일은 아래 명령으로만 해요(손으로 만든 스크립트를 따로 두지 않아요). 판·빌드 같은 값은 인자로 주고 명령이 결과를 다시 읽어 확인해요.\n${lines.join("\n")}` }],
        allow: picked.flatMap((t) => t.commands.filter((x) => x.approval === "none").map((x) => toolCommandLine(t, x))),
      },
    };
  },
};
