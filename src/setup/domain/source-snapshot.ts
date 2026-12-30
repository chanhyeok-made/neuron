/**
 * 원천 사본의 정책(순수): 어느 명령이 기기의 사본으로 답하고, 그 사본을 얼마 동안 원천에 묻지 않고 쓰나.
 * 세션을 띄우는 길(LAUNCH_COMMANDS: requires → prepare → install-hooks)만 사본으로 답한다. 띄우기는 바깥이 잠깐 막혀도 실패하면 안 되고, 몰아 띄우면 원천을 몰아친다(2026-11-12 HTTP 429, 제보 92a07516).
 * - 잘 안 바뀌는 것(프로젝트 목록·프로젝트 DB 틀): 오래 쓴다. 목록에서 찾던 행이 없으면 목록 어댑터가 지금 목록을 다시 본다.
 * - 글(규칙·메모리 등): 짧게 쓴다. 몰아 띄운 세션들이 한 벌만 읽게 하는 만큼만.
 * - 원천이 잠깐 답하지 않으면 지난 사본으로 열고 알린다(키·권한 실패는 사본으로 돌아가지 않는다: 사본 층이 가른다).
 * 다른 명령(apply·check·init …)은 늘 원천에서 읽고 읽은 것으로 사본을 고친다(바꾼 뒤 바로 다시 읽는 명령이 옛 사본을 보지 않게)
 * 사본이 낡은 것을 아무도 모르는 일이 없게(2026-11-12 조정): 원천을 고친 뒤 다음 띄우기에 반영되기까지의 상한이 아래 숫자이고(README·`dna env`·시작 글에 보인다),
 * 사본으로 세우면 시작 글에 그 나이를 늘 싣고, `--fresh`(prepare·requires)는 사본을 쓰지 않고 지금 원천에서 읽는다(막히면 그래도 사본으로 연다)
 */
import { NEURON_CLI } from "../../contracts/cli-name";

/** 기기 자리(NEURON_HOME) 아래 원천 사본 자리 폴더: 그 아래 자리마다(snapshotSeed의 해시) 한 폴더. neuron 명령의 사본과 세션 잇기의 메모리 사본이 함께 쓴다 */
export const SNAPSHOT_DIR = "source";
/**
 * 이번 띄우기에만 쓰는 사본 자리의 표시: 번호가 없어 띄울 때마다 새것인 확인표 창구 열쇠로만 가른 자리는 다음 띄우기가 다시 찾을 수 없다.
 * 한 띄우기의 걸음들(requires → prepare → 훅)은 나눠 쓰게 두되, 폴더 이름에 드러내 짧게 두고 걷는다. 가르는 이름(scope)이 ONCE_SCOPE로 시작하면 폴더 이름도 ONCE_DIR로 시작한다
 */
export const ONCE_SCOPE = "once:";
export const ONCE_DIR = "once-";
/** 걷는 중인 자리의 이름 앞머리: 이름부터 바꿔 다른 실행이 더 보지 않게 한 뒤 지운다(지우다 죽으면 다음 걷기가 마저 지운다) */
export const SWEPT_DIR = "swept-";
/** 쓰지 않은 사본 자리를 두는 동안: 번호·키로 가른 자리는 7일(며칠 쉰 번호도 원천이 막히면 지난 사본으로 연다), 이번 띄우기 자리는 1시간 */
export const SNAPSHOT_KEEP = { named: 7 * 86_400_000, once: 3_600_000 } as const;
/** 한 번에 걷는 자리 수: 쌓인 것이 많아도 띄우기를 늦추지 않고 여러 번에 나눠 걷는다(띄우기 하나가 만드는 자리는 많아야 몇 개다) */
export const SWEEP_MAX = 20;
/** 사본 자리 폴더 이름 → 쓰지 않은 채 두는 동안(ms). 사본 자리가 아니면(remote, 모르는 이름) null: 걷지 않는다 */
export function snapshotKeepOf(name: string): number | null {
  if (name.startsWith(SWEPT_DIR)) return 0;
  const once = name.startsWith(ONCE_DIR);
  if (!/^[0-9a-f]{16}$/.test(once ? name.slice(ONCE_DIR.length) : name)) return null;
  return once ? SNAPSHOT_KEEP.once : SNAPSHOT_KEEP.named;
}
/** 막힘 기록 파일 이름(사본 자리마다 하나, 한 줄에 하나: 때 · 이 실행의 명령 · 문서 · 까닭(머리글·본문·부름마다 걸린 때)) */
export const BLOCKED_LOG = "blocked.log";
/** 막힘 기록 한 줄(순수, 세션 잇기 스크립트에도 옮겨 싣는다): at은 ISO 때, 칸은 탭으로, 까닭의 빈칸·줄바꿈은 한 칸으로 */
export function blockedLine(at: string, cmd: string, id: string, error: string): string {
  return `${at}\t${cmd}\t${id}\t${error.replace(/\s+/g, " ")}\n`;
}
/** 사본을 원천에 묻지 않고 쓰는 동안 */
export const SNAPSHOT_FRESH = { stable: 10 * 60_000, content: 2 * 60_000 } as const;
/**
 * 세션을 띄우는 길의 명령: 세션 생성기가 띄우기 전에 차례로 부르는 걸음 모두(README '세션 생성기', contracts/start-proof의 차례).
 * 한 걸음이라도 빠지면 그 걸음이 원천의 잠깐 막힘(429)에 띄우기를 멈춘다: 2026-11-13 install-hooks가 빠져 있어 자리가 띄우기 전에 세 번 멈췄다(전화 대화 f2601768f9659125f5a4 차례 18)
 */
export const LAUNCH_COMMANDS: readonly string[] = ["requires", "prepare", "install-hooks"];

export type SnapshotPolicy = {
  /** 그 문서(없으면 키 자신)의 사본을 원천에 묻지 않고 쓰는 동안(ms). 0이면 늘 원천에서 읽는다 */
  freshFor(id: string | undefined): number;
  /** 원천이 잠깐 답하지 않을 때 지난 사본으로 답하나 */
  staleOnFailure: boolean;
  /**
   * 이 때(epoch ms) 뒤로는 원천을 기다리지 않는다: 띄우는 훅을 부른 쪽이 그 훅을 끊기 전(훅 기한, setup/domain/hook-io).
   * 그때까지 답이 없으면 원천이 답하지 않은 것(network)으로 보고 지난 사본으로 답한다. 끊기면 시작 훅 증거가 서지 않아 세션이 뜨지 못한다
   * (2026-11-15 원천이 한 읽기에 10~30초 걸려 prepare가 60초에 끊겨 자리가 14번 띄우지 못했다, 전화 대화 3437c6bb31eabe2fbe7c)
   */
  until?: number;
};

/** 지난 사본으로 답한 읽기 하나: 문서 id(키 물음이면 열쇠), 그 사본을 읽은 때, 원천이 답하지 못한 까닭 */
export type StaleUse = { id: string; at: number; error: string };

/**
 * 명령과 잘 안 바뀌는 문서 id들 → 정책. stable은 실행 중에 더해질 수 있다(프로젝트 DB 자리는 목록을 읽은 뒤에 안다). fresh: 사본을 쓰지 않고 지금 원천에서 읽는다.
 * until: 원천을 기다리는 끝(훅 기한에서 남길 몫을 뺀 때). 띄우는 길에만 쓴다(다른 명령은 사본으로 돌아가지 않으니 기다림을 자르지 않는다)
 * @intent principle:code.contain-failure@1
 */
export function snapshotPolicyOf(command: string | undefined, stable: ReadonlySet<string>, fresh = false, until: number | null = null): SnapshotPolicy {
  if (!command || !LAUNCH_COMMANDS.includes(command)) return { freshFor: () => 0, staleOnFailure: false };
  const bound = until === null ? {} : { until };
  if (fresh) return { freshFor: () => 0, staleOnFailure: true, ...bound };
  return { freshFor: (id) => (id && stable.has(id) ? SNAPSHOT_FRESH.stable : SNAPSHOT_FRESH.content), staleOnFailure: true, ...bound };
}

/** 훅 기한까지 원천이 답하지 않았을 때의 까닭(막힘 기록과 시작 글에 실린다) */
export const PAST_DEADLINE = "원천이 훅 기한 안에 답하지 않음";

const minutes = (ms: number) => `${Math.round(ms / 60_000)}분`;
/** 사본을 쓰는 상한 한 줄(README·neuron env·시작 글이 같은 글을 쓴다) */
export const SNAPSHOT_BOUND_SAY = `원천 사본은 프로젝트 목록·프로젝트 DB ${minutes(SNAPSHOT_FRESH.stable)}, 글 ${minutes(SNAPSHOT_FRESH.content)}까지 써요. 바로 받으려면 \`${NEURON_CLI} prepare --fresh\``;
/** 사본의 나이 한 마디(순수, 세션 잇기 스크립트에도 옮겨 싣는다): 2분 아래는 초, 2시간 아래는 분, 그 위는 시간 */
export function agoOf(ms: number): string {
  return ms < 120_000 ? `${Math.max(0, Math.round(ms / 1000))}초` : ms < 7_200_000 ? `${Math.round(ms / 60_000)}분` : `${Math.round(ms / 3_600_000)}시간`;
}
/**
 * 사본 자리를 가르는 글(순수, 해시하기 전): 원천 주소와 키마다, 띄운 쪽이 시도를 넘어 같은 키 이름(keyId)을 주었으면 그 이름으로.
 * neuron 명령의 사본 층(adapters/snapshot snapshotScope)과 세션 잇기 스크립트의 메모리 사본이 같은 자리를 쓰게 하는 한 곳이다
 */
export function snapshotSeed(origin: string, key: string, keyId: string | null): string {
  return keyId !== null ? `id\0${keyId}` : `${origin}\0${key}`;
}

/** 사본으로 답한 읽기(원천에 묻지 않고 쓴 것) → 시작 글 한 줄(순수): 사본의 나이를 늘 알 수 있게. 원천이 막혀 쓴 것(staleSay)은 따로 알린다 */
export function servedSay(served: readonly { id: string; at: number }[], now: number): string {
  if (!served.length) return "";
  const oldest = Math.max(...served.map((u) => now - u.at));
  return `원천 사본으로 세웠어요(${served.length}개, 가장 오래된 것 ${agoOf(oldest)} 전). ${SNAPSHOT_BOUND_SAY}`;
}

/** 지난 사본으로 답한 읽기 → 알림 한 줄(순수) */
export function staleSay(uses: readonly StaleUse[], now: number): string {
  if (!uses.length) return "";
  const ago = agoOf(Math.max(...uses.map((u) => now - u.at)));
  // 까닭은 줄만(머리글·본문은 요청마다 달라 시작 글을 늘린다): 전문은 사본 자리의 막힘 기록(blocked.log)에 있다
  const short = [...new Set(uses.map((u) => u.error.replace(/\s*\(.*$/s, "")))].join(", ");
  return `원천이 잠깐 답하지 않아(${short}, 머리글은 사본 자리의 blocked.log) 이 기기의 사본(길게는 ${ago} 전)으로 열었어요. 원천의 지금 판이 아닐 수 있어요: ${uses.map((u) => u.id).join(", ")}`;
}
