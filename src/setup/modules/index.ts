/** 모듈 목록(차례대로 지시 글이 놓인다). 모듈은 서로를 가져오지 않는다(layers.test.ts). 새 모듈은 파일 하나를 더하고 여기에 넣는다 */
import type { NeuronConfig } from "../domain/config";
import type { JudgeMade } from "../domain/judges";
import type { NeuronModule } from "../domain/module";
import type { AgentSetup } from "../domain/setup";
import { ORG } from "../../contracts/org";
import { agentModule } from "./agent";
import { contractsModule } from "./contracts";
import { copyModule } from "./copy";
import { neuronModule } from "./neuron";
import { feedbackModule } from "./feedback";
import { floorModule } from "./floor";
import { intentModule } from "./intent";
import { metricsModule } from "./metrics";
import { orgModule } from "./org";
import { permissionsModule } from "./permissions";
import { productsModule } from "./products";
import { runnerModule } from "./runner";
import { sessionModule } from "./session";
import { skillsModule } from "./skills";
import { toolsModule } from "./tools";
import { vaultModule } from "./vault";
import { worklogModule, workToolOf } from "./worklog";

export const MODULES: readonly NeuronModule[] = [neuronModule, intentModule, worklogModule, sessionModule, feedbackModule, runnerModule, toolsModule, vaultModule, metricsModule, agentModule, floorModule, permissionsModule, productsModule, contractsModule, orgModule, skillsModule, copyModule];

/** 세션을 세울 때(prepare) 부르는 모듈: 세션에 내는 것이 없는 모듈(session: false)은 뺀다 */
export const SESSION_MODULES: readonly NeuronModule[] = MODULES.filter((m) => m.session !== false);

/** 판정을 켜는 만든 설정(한 곳): 모은 훅 설정·작업 기록 도구·조직 전화. 훅 그림자 표(compose)와 render diff가 같은 값으로 그린다 */
export const judgeMadeOf = (c: NeuronConfig, setup: Pick<AgentSetup, "pathRules">): JudgeMade => ({ pathRules: setup.pathRules.length, workTool: !!workToolOf(c), phone: !!ORG.phone });
