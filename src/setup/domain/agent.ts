/** 에이전트 어댑터의 모양(순수): 가운데 설정을 그 에이전트의 파일 고치기로 옮긴다 */
import type { Harness } from "../../contracts/harness";
import type { AgentId } from "./config";
import type { Channel } from "./context";
import type { FileEdit } from "./edit";
import type { HookShape } from "./hook-settings";
import type { Need } from "./module";
import type { AgentSetup } from "./setup";

export interface AgentAdapter {
  id: AgentId;
  /** 이 어댑터의 파일을 읽는 하네스(선언 이름은 지시 파일 모양이고, 하네스 id는 계약 한 곳) */
  serves: readonly Harness[];
  /** 훅을 다는 하네스면 그 하네스가 줄 수 있는 사실과 도구 이름(4층 판정 대조가 provides를 본다). 없으면 훅을 달지 않는다 */
  hookShape?: HookShape;
  /** 허락(원천의 권한 목록과 묻지 않고 돌릴 명령)을 설치하나. 못 하면 check가 그 하네스에서는 묻는다고 알리고, 규칙은 지시 글이 대신한다 */
  permissions: boolean;
  /** 이 어댑터가 맡는 폴더(그 아래 파일 목록을 사실로 받아, 가운데 설정에서 사라진 것을 지운다) */
  wants?: { dirs?: readonly string[]; files?: readonly string[] };
  /** 세션을 열 때 이 하네스가 늘 읽는 지시 파일(커밋한 것과 세울 때 만드는 것, 저장소 뿌리 기준): 재기가 노출을 센다 */
  instructions: readonly string[];
  /** 늘 실리는 글의 크기 상한(하네스가 그 너머를 자르면): 없으면 공통 예산만 */
  maxBytes?: number;
  /** 세션마다 실리는 통로(지금 글을 read·list로 읽는다). hookText는 시작 훅이 넣는 글이라 훅을 받는 어댑터만 싣는다 */
  channels(read: (path: string) => string | null, list: (dir: string) => readonly string[], hookText: readonly Channel[]): Channel[];
  /**
   * others: 함께 세우는 다른 에이전트. listed: wants.dirs 아래 파일 목록. files: wants.files의 지금 글(없으면 null).
   * above: 세션 폴더가 이 자리 위에 있으면 자리에서 세션 폴더까지의 상대 경로(예: ".."). 같은 경로를 한 번만 싣는 하네스는 같은 칸을 거기 한 번 둔다
   */
  /** 이 어댑터가 세우지 못한 것(예: 저장소에 같은 이름의 스킬이 있어 선반 스킬을 덮지 않았다). listed는 edits와 같다 */
  needs?(setup: AgentSetup, listed?: Readonly<Record<string, readonly string[]>>): Need[];
  edits(setup: AgentSetup, project: { name: string }, others: readonly AgentId[], listed?: Readonly<Record<string, readonly string[]>>, files?: Readonly<Record<string, string | null>>, above?: string): FileEdit[];
}
