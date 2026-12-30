/**
 * 계약: 조립(Assembly). 틀이 끼울 자리마다 무엇을 끼웠는지 한 덩이로 받는다: 원천 종류와 그 구현, 재기 싱크, 전화기, 하네스, 열린 일 도구, 키 받는 곳.
 * 고르는 곳은 조립을 짓는 쪽 한 곳이다(우리 조직은 우리 층 src/our/assembly.ts). 틀은 이 모양만 알고 우리 층·구현을 이름으로 가져오지 않는다.
 * 문(src/frame.ts의 runCli)이 조립을 받아 전역 자리 하나에 두고, 틀의 모듈은 부를 때 assembly()로 읽는다(읽는 때가 부를 때라 가져오는 차례와 상관없다).
 * 자리가 비어 있으면 짐작하지 않고 멈춘다: 문을 거치지 않은 실행이 다른 조직의 구현으로 조용히 돌지 않게.
 * 조정 전화 대화 db1ba94f22412fb1663d 차례 27·28(걸음 9: 문 하나가 조립을 받아 틀에 내려 준다)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1 principle:meta.layers@4 principle:data.fail-loudly@1
 */
import type { HarnessTable } from "./contracts/harness";
import type { HarnessProbe } from "./contracts/selftest";
import { NEURON_PACKAGE, PRODUCT } from "./contracts/neuron-package";
import type { InstalledMetrics } from "./metrics/ports";
import { type InstalledSources, type SetupSourceLookups, setupSourceLookups } from "./setup/adapters/sources";
import type { AgentAdapter } from "./setup/domain/agent";
import type { KeySinkPlace } from "./setup/domain/key-sink";
import type { HarnessScript } from "./setup/domain/script";
import type { ApprovalAsk, Approvals, RoutinePhone, SaidPhone } from "./setup/ports";

type Env = Readonly<Record<string, string | undefined>>;

/** 전화기 하나로 여는 길들(허락 읽기·허락 부탁·사람 말 판정·루틴 깨움이 같은 문을 쓴다) */
export type PhoneLine = { readonly approvals: Approvals; readonly asks: ApprovalAsk; readonly said: SaidPhone; readonly routine: RoutinePhone };

/**
 * 깐 전화기: 이 실행의 환경에서 전화기를 연다. 없으면 빠진 것을 사람이 읽을 글로(부르는 쪽이 그 글로 분명히 실패한다).
 * env는 입구 스크립트(끝낼 때 훅)가 같은 전화기를 읽는 환경 변수 이름이다: 생성 글에 이름 그대로 싣는다.
 * assertionUrl·assertionKey는 이 번호의 확인표(다른 서비스에 번호로 드는 짧은 서명 글)를 받는 곳과 그 열쇠의 이름이다(neuron에 드는 길, app neuronAccessFor).
 */
export type InstalledPhone = {
  readonly env: { readonly url: string; readonly number: string; readonly key: string; readonly phone: string; readonly conv: string; readonly assertionUrl: string; readonly assertionKey: string };
  open(env: Env): { ok: true; line: PhoneLine } | { ok: false; missing: string };
};

/**
 * 깐 하네스: 스스로 시험에 띄우고 읽는 법(probes), 입구 스크립트에 싣는 몫(scripts, 싣는 차례 그대로: 첫 하네스가 하네스를 밝히지 않은 부름의 기본),
 * 지시 글·훅 파일을 만드는 어댑터(agents, 어댑터 id → 어댑터). 어떤 하네스가 있는지는 이것만 정한다(틀에 하네스 이름 목록이 없다)
 */
export type InstalledHarnesses = {
  readonly probes: readonly HarnessProbe[];
  readonly scripts: readonly HarnessScript[];
  readonly agents: Readonly<Record<string, AgentAdapter>>;
};

/** 열린 일(목표·기다림·인계)을 맡는 도구와 그 지시 글 한 절. 글이 없으면(null) 싣지 않고 할 것으로 알린다 */
export type OpenWork = {
  readonly tool: string;
  readonly guide: { readonly title: string; readonly body: string } | null;
  /**
   * 제보(제품에서 걸린 것)를 이 도구가 받으면 내는 법 한 줄. 있으면 neuron은 새 제보를 받지 않고 이 글로 안내한다: 제보함을 만들거나 요구하지 않고,
   * 남은 옛 제보함은 보고 닫기만 한다(feedback list·show·set). 없으면(null) 제보는 원천의 제보함에 쌓인다
   */
  readonly feedback: string | null;
};
/** 새 제보를 원천의 제보함이 받나(열린 일 도구가 받지 않으면) */
export const inboxTakesReports = (): boolean => assembly().openWork.feedback === null;

export type Assembly = {
  readonly sources: InstalledSources;
  readonly metrics: InstalledMetrics;
  readonly phone: InstalledPhone;
  readonly harnesses: InstalledHarnesses;
  readonly openWork: OpenWork;
  readonly keySink: KeySinkPlace;
};

/** 조립을 두는 전역 자리 하나(이 꾸러미의 다른 사본, 저장소 node_modules도 같은 자리를 읽는다) */
export const ASSEMBLY_SLOT = `${NEURON_PACKAGE}.assembly`;
const slots = globalThis as Record<symbol, Assembly | undefined>;
const memo = new WeakMap<Assembly, SetupSourceLookups>();

/** 문이 조립을 둔다(시험은 시험의 조립을 둔다) */
export function installAssembly(a: Assembly): void {
  slots[Symbol.for(ASSEMBLY_SLOT)] = a;
}

/** 이 실행의 조립. 문이 두지 않았으면 멈춘다 */
export function assembly(): Assembly {
  const a = slots[Symbol.for(ASSEMBLY_SLOT)];
  if (!a) throw new Error(`${PRODUCT} 조립이 없어요: 틀은 입구(src/frame.ts의 runCli)가 받은 조립으로만 돌아요. 명령은 문으로 부르고, 꾸러미를 가져다 쓰는 쪽은 runCli에 자기 조립을 줘요`);
  return a;
}

/** 깐 하네스 표(하네스 id → 그 하네스가 돌 때 쓰는 것): 입구 스크립트의 HARNESS_TABLE과 같은 것을 명령(cli)이 쓴다 */
export function harnessTable(): HarnessTable {
  return Object.fromEntries(assembly().harnesses.scripts.map((s) => [s.harness.id, s.harness]));
}
/** 깐 하네스 id(싣는 차례 그대로) */
export const harnessIds = (): string[] => assembly().harnesses.scripts.map((s) => s.harness.id);

/** 조립의 원천 표로 지은 고르는 함수들(조립마다 한 번 짓는다) */
export function sources(): SetupSourceLookups {
  const a = assembly();
  let s = memo.get(a);
  if (!s) memo.set(a, (s = setupSourceLookups(a.sources)));
  return s;
}
