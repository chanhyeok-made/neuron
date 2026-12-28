/**
 * Notion 원천 종류 한 줄(InstalledSource): 선언 쪽(NOTION_KIND)·저장 짓기(notionStore)·키·사람 할 일을 틀의 문 storeSourceKind 하나로 원천 칸에 단다.
 * 틀 밖의 구현 예라 틀의 문(src/frame.ts)만 가져온다. 원천 종류의 선언 쪽·저장 짓기는 tools 꾸러미(src/source/adapters/notion-*.ts, tools 몫의 문 src/source/frame.ts만)에, 원천 칸 한 줄은 cli 꾸러미인 여기에 둔다(ikie와 같은 나눔)(조정 전화 대화 76bf7680a066959c2b71 차례 37: Notion PR의 틀 고침 0)
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:code.ports-adapters@1
 */
import { type InstalledSource, storeSourceKind } from "../../frame";
import { NOTION_KIND } from "../../source/adapters/notion-kind";
import { NOTION_KEY_PROBE, NOTION_WAIT_MS, notionDocLink, notionKeyNeeded, notionStore, notionUnkeyedSay } from "../../source/adapters/notion-wire";
import { PRODUCT } from "../../frame";

/** Notion 원천: 연결(integration) 토큰으로 닿는 Notion 쪽 하나. neuron이 키를 만들거나 늘리지 않는다(mintKey 없음) */
export const NOTION_SOURCE: InstalledSource = storeSourceKind({
  kind: NOTION_KIND, name: "Notion 원천", store: notionStore, waitMs: NOTION_WAIT_MS,
  keyNeeded: notionKeyNeeded, unkeyedSay: notionUnkeyedSay, docLink: notionDocLink, probe: NOTION_KEY_PROBE,
  guide: {
    renew: "Notion 원천의 키(연결 토큰)는 Notion 연결 설정(https://www.notion.so/profile/integrations)에서 새로 만들어 금고 원본을 바꾸고, 이 기기엔 키 넣기 명령으로 다시 넣어요.",
    newKey: `Notion 원천의 키는 Notion 연결(내부 연결) 토큰 하나예요: ${PRODUCT}이 만들지 않아요. 연결을 만들고 ${PRODUCT}이 쓸 쪽의 연결에 그 연결을 더한 뒤, 토큰을 금고에 두고 선언의 keyEnv 환경 변수로 줘요.`,
  },
});
