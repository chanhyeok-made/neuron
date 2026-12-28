/**
 * 틀이 함께 내는 원천 종류(파일·SQL): 조립 지점이 고르면 표(InstalledSources.kinds)에 한 줄로 단다. 우리 조직이 아닌 쪽도 같은 두 이름(FILE_SOURCE·SQL_SOURCE)만 문(src/frame.ts)에서 가져온다.
 * 둘 다 틀 밖의 저장 종류와 같은 길(storeSourceKind)로 짓는다: 종류는 저장 짓기·선언 쪽·키·사람 할 일만 주고, 원천 길·포트·세우기·프로젝트 DB·제안함은 틀이 하나로 짓는다.
 * 0.391.0에 우리 층 조립 지점(src/our/sources.ts)이 열두 이름으로 짓던 것을 여기로 모았다(조정 전화 대화 efd9925c32c1a7ef9414 차례 3: 문은 계약과 꼭 써야 하는 받침만),
 * 0.393.0에 종류마다의 감싸개(file·sql·file-setup·sql-setup)를 걷고 storeSourceKind 하나로 지었다(대화 76bf7680a066959c2b71 차례 37)
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:code.ports-adapters@1
 */
import { FILE_KIND } from "../../source/adapters/file-kind";
import { FILE_KEY_PROBE, fileDocLink, fileKeyNeeded, fileStore, fileUnkeyedSay } from "../../source/adapters/file-wire";
import { SQL_KIND } from "../../source/adapters/sql-kind";
import { SQL_KEY_PROBE, SQL_WAIT_MS, sqlDocLink, sqlKeyNeeded, sqlStore, sqlUnkeyedSay } from "../../source/adapters/sql-wire";
import type { InstalledSource } from "./sources";
import { storeSourceKind } from "./store-kind";
import { PRODUCT } from "../../contracts/neuron-package";

/** 파일 원천: 한 기기의 폴더(키 없음). 사람이 원천 화면에서 할 일도 없다 */
export const FILE_SOURCE: InstalledSource = storeSourceKind({
  kind: FILE_KIND, name: "파일 원천", store: fileStore, waitMs: 0,
  keyNeeded: fileKeyNeeded, unkeyedSay: fileUnkeyedSay, docLink: fileDocLink, probe: FILE_KEY_PROBE,
  guide: { renew: "파일 원천엔 키가 없어 늘릴 것이 없어요.", newKey: "파일 원천엔 키가 없어요: 선언의 폴더에 쓸 수 있으면 돼요." },
});

/** SQL 원천: 주소와 키(DB를 낸 곳의 토큰)로 닿는 데이터베이스. neuron이 키를 만들거나 늘리지 않는다(mintKey 없음) */
export const SQL_SOURCE: InstalledSource = storeSourceKind({
  kind: SQL_KIND, name: "SQL 원천", store: sqlStore, waitMs: SQL_WAIT_MS,
  keyNeeded: sqlKeyNeeded, unkeyedSay: sqlUnkeyedSay, docLink: sqlDocLink, probe: SQL_KEY_PROBE,
  guide: {
    renew: "SQL 원천의 키(DB 토큰)는 DB를 낸 곳(Turso·sqld)에서 새로 만들어 금고 원본을 바꾸고, 이 기기엔 키 넣기 명령으로 다시 넣어요.",
    newKey: `SQL 원천의 키는 DB를 낸 곳에서 만든 토큰 하나예요: ${PRODUCT}이 만들지 않아요. 금고에 두고 선언의 keyEnv 환경 변수로 줘요.`,
  },
});
