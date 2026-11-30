/**
 * 계약: dna 새 판 받기 GitHub App의 사실. 값의 정본은 조직 값(contracts/org.json app)이고, 키의 원본은 금고 항목 하나다.
 * 이식한 저장소의 CI(dna.yml·dna-update.yml)는 환경 dna-app의 비밀 DNA_APP_ID·DNA_APP_KEY로 이 App의 토큰을 받는다. dna secrets가 번호는 여기서, 키는 금고 사본(환경 변수)에서 넣는다.
 * 2026-11-13 한 소비 저장소의 첫 CI: 이 둘의 원본이 어디에도 적혀 있지 않아 아무도 새 저장소에 넣지 못했다(전화 대화 76aa98e0f16502fb01e9)
 * actor: 이 App이 미는 GitHub 주체(조직 값 app.name 뒤에 [bot])의 id. 계약 선언의 미리 허락한 손(pushers)이 이 id로 새 판 받기 PR을 가른다
 * (2026-11-14 `gh api users/<app.name>%5Bbot%5D`로 확인, 대화 e0bde31f4249057fceb7)
 * environment: App 비밀을 두는 GitHub 환경. 배포 가지는 기본 가지 하나만 받는다. 저장소 비밀은 같은 저장소 가지의 pull_request 워크플로에도 열려,
 * PR 가지의 코드가 App 열쇠로 봇인 척 밀 수 있었다(그 손은 pushers로 주인 표시 없이 지나간다). 열쇠는 기본 가지에서 도는 일만 쓴다(2026-11-14 대화 e0bde31f4249057fceb7 차례 4·5)
 */
import { ORG } from "./org";

export type DnaApp = { readonly id: string; readonly keyVault: string; readonly actor: number; readonly environment: string };
/** 이 조직의 새 판 받기 App. 조직 값에 app이 없으면 null: 새 판 받기를 켠 선언은 문에서 멈춘다(setup/modules/org orgGaps) */
export const DNA_APP: DnaApp | null = ORG.app ? { id: ORG.app.id, keyVault: ORG.app.keyVault, actor: ORG.app.actor, environment: ORG.app.environment } : null;
/** App이 있어야 닿는 곳(새 판 받기 워크플로를 짓는 길)이 부른다. 문의 검사를 지나 여기 닿았으면 짐작하지 않고 멈춘다 */
export function dnaApp(): DnaApp {
  if (!DNA_APP) throw new Error("조직 값에 app(새 판 받기 GitHub App)이 없어요: 선언의 ci.update를 false로 두거나 조직 값에 app을 줘요");
  return DNA_APP;
}
/** CI 비밀 가운데 비밀이 아닌 정해진 값: dna secrets가 환경 변수 없이 넣는다 */
export const CI_FIXED_SECRETS: Readonly<Record<string, string>> = DNA_APP ? { DNA_APP_ID: DNA_APP.id } : {};
/** 저장소 비밀이 아니라 GitHub 환경(기본 가지만 받는)에 두는 CI 비밀: 이름 → 환경. dna secrets가 이 자리에 넣고, 이 비밀을 읽는 일은 그 환경을 선언한다 */
export const ENVIRONMENT_SECRETS: Readonly<Record<string, string>> = DNA_APP ? { DNA_APP_ID: DNA_APP.environment, DNA_APP_KEY: DNA_APP.environment } : {};
