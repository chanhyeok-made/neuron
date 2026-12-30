/**
 * 검사 바닥의 포트를 한 번에 잇는다(한 곳): 저장소는 git, 명령은 저장소 뿌리의 셸, 통과 기록은 git 폴더 안 파일.
 * 두 문(neuron의 `neuron floor`와 따로 선 `neuron-floor`)이 같은 것을 부른다(principle:code.one-implementation)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
import type { FloorPasses, FloorRepo, FloorRunner } from "../ports";
import { gitFloorPasses, gitFloorRepo, gitRootOf } from "./git";
import { shellFloorRunner } from "./shell";

export type FloorPorts = { root: string; repo: FloorRepo; runner: FloorRunner; passes: FloorPasses };

/** dir을 품은 git 저장소의 포트(git이 아니면 던진다) */
export function floorPortsAt(dir: string, env: Readonly<Record<string, string | undefined>>): FloorPorts {
  const root = gitRootOf(dir);
  return { root, repo: gitFloorRepo(root, env), runner: shellFloorRunner(root), passes: gitFloorPasses(root) };
}
