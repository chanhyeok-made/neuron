/**
 * ikie 작업 기록(구현 예): ikie가 내는 훅 묶음(그 서버의 agent/ 아래)과 그 묶음이 읽는 이름, ikie 작업 기록 도구에 맞춘 지시 글.
 * 틀의 작업 기록 모듈은 이 값을 WorklogTool 모양으로만 받는다(우리 층 src/our/sources.ts의 ikie 줄이 단다)
 * @intent rule:neuron.worklog-bundle@1 principle:code.ports-adapters@1
 */
import { PLACE_DIR, type WorklogTool } from "../../frame";
import { IKIE_ORIGIN } from "../../source/adapters/ikie-kind";

export const IKIE_WORKLOG: WorklogTool = {
  origin: IKIE_ORIGIN,
  packDir: `${PLACE_DIR}/ikie`,
  packFiles: ["ikie-hook.mjs", "ikie-hook.sh", "ikie-hook.rules.json", "ikie-hook.start.json", "ikie-hook.hooks.json"],
  hooksFile: "ikie-hook.hooks.json",
  startFile: "ikie-hook.start.json",
  // 할 일 줄을 쓰지 않을 때 더 받는 문서 전용 시작 글(ikie가 낸다)
  docsPackFiles: ["ikie-hook.start.docs.json"],
  // 묶음이 깔리는 자리(ikie의 install.sh)
  packHome: /^(?:"\$CLAUDE_PROJECT_DIR"\/)?\.claude\/ikie\//,
  // 작업 문서 신호 훅의 문(그 훅 스크립트 "작업 문서 신호(docs 도구 뒤·docs-stop 끝낼 때): 할 일 줄을 끈 세션도 돈다")
  signalRun: /\s(?:docs|docs-stop)$/,
  // 체크리스트·PR을 할 일에 맞추는 훅: IKIE_WORKLOG_TASKS=off면 ikie-hook.sh가 읽자마자 exit 0이다
  tasksRun: /\spost-tool$/,
  keyEnv: "IKIE_AGENT_KEY",
  // 이름·값은 ikie가 정했다(그 주인 에이전트 2026-11-11, 전화 a1f5da9c 차례 3, 소비 저장소 PR #1634): 훅은 할 일 규칙(task·started·thread·links·done·closed)을 건너뛰고 문서 규칙(doc·files·build)만 본다.
  // 머리글은 훅이 없는 자리(ikie MCP 연결)에 같은 신호를 준다: 그 연결의 안내 글이 작업 문서만 말하고 start_work·finish_work가 빠진다. 세션 생성기가 requires --tools로 받아 MCP 설정에 옮긴다
  tasksOffEnv: { IKIE_WORKLOG_TASKS: "off" },
  tasksOffHeaders: { "x-worklog-tasks": "off" },
  say: {
    pack: "ikie 훅 묶음",
    keyHowTo: (keyEnv, tasks) => `ikie 설정 → 연결한 도구에서 작업 기록 키를 만들어 ${keyEnv}로 넣어요(${tasks ? "체크리스트·PR이 할 일에 맞춰져요" : "훅이 작업 문서를 확인해요"})`,
    calendarHowTo: "ikie 설정 → 연결한 도구에서 작업 기록을 켜고 작업 캘린더를 골라 worklog.calendar에 적어요",
    docsHowTo: "ikie에 작업 문서 묶음을 만들어(create_doc) worklog.docs에 id를 적어요",
    tasksTitle: "작업 기록(ikie)",
    tasksBody: [
      "부탁 하나마다 ikie에 작업 할 일과 작업 문서를 두고(start_work), 결과(PR·배포)를 링크로 붙이고(add_link), 끝나면 finish_work로 끝내요. 시작하거나 이어 하기 전에 작업 기록 도구의 read_guide(work)로 규칙을 읽고, 단계·결과·기다림은 그 일을 할 때 그 목차의 주제를 읽어요.",
      "- 작업 기록 도구는 쓸 것만 이름으로 골라 불러요(read_guide·start_work·add_link·finish_work, 문서는 edit_doc·append_doc). 넓게 찾아 불러오면 도구 설명이 한꺼번에 실려요.",
    ],
    docsTitle: "작업 기록(ikie 작업 문서)",
    // 찾는 길(find_work_docs의 kind)은 ikie가 냈다(그 주인 에이전트가 2026-11-24 대화 2cb14d9c0e46846735c8 차례 1에서 시작 글에 싣기를 부탁)
    findPast: "- 일을 시작하기 전에 비슷한 일을 전에 한 기록이 있나 보려면 find_work_docs를 인자 없이 불러 쓰인 종류(kinds)를 보고, 맞는 종류로 다시 불러 읽어요. 작업 문서를 만들 때도 그 종류 이름을 kinds로 달아요.",
    docsFirst: (docs) => `부탁 하나마다 ikie에 작업 문서를 두고${docs ? `(${docs} 아래에 create_doc)` : ""}, 무엇을 왜 했고 어떻게 끝났는지와 결과(PR·배포) 링크를 그 문서에 남겨요.`,
  },
};
