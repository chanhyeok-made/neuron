/**
 * 사본 자리(순수): 금고에 원본이 있는 비밀을 어느 자리에 어떤 이름으로 두나, 그 자리가 어느 바깥에 닿아야 하나를 선언에서 계산한다.
 * 원클릭 차례는 네 층으로 나뉜다: 사람만 하는 허락 → 금고 원본 → 사본 자리(CI 비밀·Claude 클라우드·Codex 클라우드·사람 기기) → 에이전트 어댑터(훅을 어느 층에 두나, hoist).
 * 무엇이 필요한지는 기능마다 requires(domain/requirement)가 정하고, 이 파일은 클라우드 환경의 칸으로 옮기는 어댑터다: README·점검표·세우는 에이전트가 목록을 손으로 옮겨 적지 않고 `dna env`로 이 계산을 읽는다(2026-11-06 결정: 층과 추상을 나눠 분류한다)
 * @intent rule:neuron.one-click@1 rule:neuron.source-copy@1
 */
import { ORG } from "../../contracts/org";
import { NEURON_CLI } from "../../contracts/cli";
import { AGENT_FILE } from "./agent-cli";
import { cloudSetupText, type Gzip64 } from "./cloud-boot";
import type { HarnessScript } from "./script";
import { type Header, type Requirement, requirementsAt } from "./requirement";

/** 금고 이름: 모두가 같이 쓰는 neuron 읽기 토큰(저장소 몫 원천 키의 이름은 원천 종류가 짓는다, SourceKind.keyName) */
export const VAULT_NPM_READ: string | null = ORG.registry?.readVault ?? null;
/** 꾸러미 파일을 내려받는 곳(npm 주소와 다른 호스트라 따로 열어야 한다, 2026-11-05 한 소비 저장소·2026-11-06 Codex) */
export const NEURON_DOWNLOAD_HOST: string | null = ORG.registry?.downloadHost ?? null;

/** 한 비밀의 사본: 어느 바깥(host)에, 어떤 이름·머리로, 어느 금고 값을 */
export type SecretCopy = { host: string; vault: string; env: string; header: Header };
/** 클라우드 환경 하나에 넣을 것: 열 도메인, 비밀 사본, 비밀 아닌 설정값, 설정 스크립트 줄 */
export type CloudEnv = { domains: string[]; secrets: SecretCopy[]; values: { env: string; say: string; optional: boolean }[]; tools: { role: string; say: string }[]; setup: string };

/** 기능들이 클라우드 환경에 바란 것을 그 환경의 칸으로(Claude·Codex 같은 내용, 넣는 칸 모양만 다르다). 무엇이 필요한지는 기능의 requires가 정한다 */
export function cloudEnvOf(rs: readonly Requirement[], gzip64: Gzip64, harnesses: readonly HarnessScript[]): CloudEnv {
  const at = requirementsAt(rs, "cloud");
  const secrets = at.flatMap((r) => (r.kind === "secret" && r.host && r.vault && r.header ? [{ host: r.host, vault: r.vault, env: r.env, header: r.header }] : []));
  const hosts = at.flatMap((r) => (r.kind === "host" ? [r.host] : []));
  const values = at.flatMap((r) => (r.kind === "value" ? [{ env: r.env, say: r.say, optional: !!r.optional }] : []));
  const tools = at.flatMap((r) => (r.kind === "tool" ? [{ role: r.role, say: r.say }] : []));
  return { domains: [...new Set([...secrets.map((s) => s.host), ...hosts])], secrets, values, tools, setup: cloudSetupText(gzip64, harnesses) };
}

/** 사람과 에이전트가 읽는 글: Claude 환경(네트워크 시크릿 = 머리)과 Codex 환경(HTTP 시크릿 = 이름 + 도메인)으로 나눠 적는다 */
export function cloudEnvText(e: CloudEnv): string {
  return [
    "클라우드 환경(프로젝트마다 하나, 환경 변수에는 비밀을 넣지 않아요)",
    "",
    "허용 도메인(패키지 관리자 허용도 켜요):",
    ...e.domains.map((d) => `  ${d}`),
    "",
    "Claude 환경 › 네트워크 시크릿(호스트마다 머리 하나):",
    ...e.secrets.flatMap((s) => [`  ${s.host}`, `    ${s.header.name}: ${s.header.value}`]),
    "",
    "Codex 환경 › HTTP 시크릿(이름 = 값, 허용 도메인):",
    ...e.secrets.map((s) => `  ${s.env} = {{vault:${s.vault}}}  → ${s.host}`),
    "",
    ...(e.values.length ? ["환경 변수(비밀 아닌 값, 둘 다 같아요):", ...e.values.map((v) => `  ${v.env}${v.optional ? "(선택)" : ""}: ${v.say}`), ""] : []),
    ...(e.tools.length ? ["필요한 도구 역할(꽂는 법은 세션 생성기가 정해요):", ...e.tools.map((t) => `  ${t.role}: ${t.say}`), ""] : []),
    "Claude 환경 › 설정 스크립트 끝에 아래 줄들을 그대로(들여 쓰지 않아요. 비밀이 필요 없어요: 세션이 뜰 때 첫 훅이 자리마다 prepare → install-hooks를 돌려요):",
    "----- 여기부터 -----",
    e.setup,
    "----- 여기까지 -----",
    "",
    "Codex 환경은 차례가 있어요(2026-11-06에 겪은 것):",
    "  1. 시크릿·도메인을 패널에서 먼저 넣고 게시해요. 설정 채팅이 초안을 고치는 동안 패널을 고치면 충돌해 한쪽이 사라져요.",
    "  2. 설치는 `npm ci --ignore-scripts`로 해요. Codex 샌드박스는 꾸러미가 받은 실행 파일을 띄우지 못해(spawnSync EPERM) 설치 뒤 스크립트가 죽어요.",
    "  3. 게시한 뒤 설정 채팅에서 설치 스크립트를 한 번 더 돌리고 다시 게시해요. 작업은 설치 스크립트를 돌리지 않고 설정 채팅 컨테이너를 그대로 받아요.",
    "  4. 기준 커밋은 바꾸지 않아요. 바꾸면 게시가 까닭 없이 실패하고 되돌릴 칸이 없어, 새 환경을 만들어야 해요.",
    "",
    "저장한 뒤 다시 열어 모두 있는지 보고, 새 세션에서 확인해요(환경은 새 세션부터 먹어요).",
  ].join("\n");
}

/** 사람 기기(Mac 등, 전화망이 깨우는 자리 포함)에 둘 것: 기능이 기기에 바란 것과, 자리마다 한 번 돌리는 hoist(Codex 훅 믿기 허락·Claude 디스패처·이 기기의 자리 목록) */
export function deviceEnvText(rs: readonly Requirement[]): string {
  const at = requirementsAt(rs, "device");
  return [
    "사람 기기(Mac 등, 전화망이 깨우는 자리도 같아요)",
    "",
    "자리(저장소)마다 한 번, 받은 뒤와 새 판을 받은 뒤에:",
    `  ${NEURON_CLI} prepare && node ${AGENT_FILE} install-hooks   # 지시 글, Codex 훅 믿기 허락(없으면 Codex가 저장소 훅을 돌리지 않아요), Claude 디스패처, 이 기기의 자리 목록`,
    "",
    "둘 것:",
    ...at.map((r) => (r.kind === "secret" ? `  ${r.env}: ${r.device ?? "셸 환경(~/.zshenv 등)"}${r.vault ? ` = {{vault:${r.vault}}}` : ""}` : r.kind === "tool" ? `  도구 역할 ${r.role}${r.optional ? "(선택)" : ""}: 세션 생성기가 꽂아요` : r.kind === "host" ? `  호스트 ${r.host}` : `  ${r.env}${r.optional ? "(선택)" : ""}: ${r.say}`)),
  ].join("\n");
}
