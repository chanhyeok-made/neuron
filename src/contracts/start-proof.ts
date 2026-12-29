/**
 * 시작 훅 증거 계약(순수, 세션을 띄우는 쪽의 이름을 모른다): "이 시도에서 이 자리의 시작 훅이 끝까지 돌았다"를 훅이 띄운 쪽에 남기는 모양.
 * 띄운 쪽(자리·세션 생성기)이 시도마다 파일 자리 하나를 환경 변수 START_PROOF_ENV(절대 경로)로 주면, 자리 입구가 그 하네스의 세션 시작 때
 * 기다리는 훅을 모두 돌린 뒤 모두 끝까지 돌았을 때만(startedToEnd) 그 파일에 증거(startProofOf) 한 줄을 쓴다. 하나라도 실패하면 쓰지 않는다.
 * 훅은 띄운 쪽이 증거를 어떻게 확인하고, 없을 때 막는지 다시 띄우는지 모른다(그건 띄운 쪽 몫). 환경 변수가 없으면(클라우드·손으로 연 세션) 아무것도 하지 않고, 쓰다 실패해도 훅을 실패시키지 않는다.
 * 증거는 기기 디스패처(사용자 설정의 neuron 훅)를 거친 세션에서만 나온다: 저장소 설정의 훅을 하네스가 따로 돌리면 훅끼리 같이 돌아 "다 끝났다"를 알 자리가 없다.
 * 띄운 쪽은 `requires <하네스> --json`의 startProof(startProofFor)로 이 판이 그 하네스에서 증거를 내는지 읽는다: 차례가 requires → prepare → install-hooks라
 * requires가 답한 판이 입구를 세우고 디스패처를 단다. 판 번호로 짐작하지 않는다.
 * 증거 파일은 세션 안의 모델도 쓸 수 있다(훅과 같은 권한으로 돈다). 그래서 증거가 뜻을 갖는 것은 차례 덕이다: 기다리는 시작 훅은 모델의 첫 응답 전에 끝나고(훅의 글이 첫 요청에 실린다),
 * 모델은 도구를 부른 뒤에야 파일을 쓴다. 그래서 띄운 쪽은 모델이 처음 움직이기 전(첫 응답이 올 때) 한 번 보고 정한다: 그 뒤에 생긴 파일은 증거가 아니다.
 * 그 차례의 시험은 띄운 쪽 몫이고, 여기(훅 쪽)는 증거를 디스패처 호출 안에서 훅 글을 내기 전에 쓴다(하네스는 그 호출이 끝나야 첫 요청을 보낸다).
 * startProof가 참이면 증거가 나온다는 약속이 서는 차례: install-hooks가 그 하네스에 디스패처를 달았다(세션 설정이 하네스를 정했으면 못 달 때 분명히 실패한다)와
 * prepare가 자리를 세웠다. 기다리는 시작 훅이 0개인 자리도 증거를 낸다(돈 것이 없으니 다 돌았다). 훅 표를 못 읽은 것은 0개가 아니라 실패 한 줄로 센다(하네스 어댑터).
 * 부탁: 조정 2026-11-13 대화 c09ce27c03e2407b5b05(설계 문서 f45f4e1f "2. 시작 훅 증거").
 * @intent principle:meta.check-over-memory@2 principle:code.ports-adapters@1 principle:code.decisive-checks@1 principle:data.facts-only@3
 */

/** 띄운 쪽이 증거 파일 자리를 주는 환경 변수(절대 경로 하나) */
export const START_PROOF_ENV = "NEURON_START_PROOF";
/** 자리 입구가 증거를 낼 줄 안다는 표시(입구 글 첫머리에 든다): 띄운 쪽이 옛 판 자리를 가려, 증거를 못 내는 판에서는 기다리지 않게 */
export const START_PROOF_MARK = "dna-start-proof";
/**
 * 이 하네스에서 증거를 내나(순수, 스스로 완결: 입구에 옮겨 싣는다): 깐 하네스 표(contracts/harness HarnessTable)의 그 하네스 줄이 startProof로 스스로 밝힌다.
 * 표에 없는 하네스는 내지 않는다. 띄운 쪽은 `requires <하네스> --json`의 startProof로 읽는다.
 * 0.392.0 앞에는 여기 하네스 이름 목록(START_PROOF_HARNESSES)이 있었다: 어댑터가 스스로 밝히는 칸으로 옮겼다(조정 2026-11-17, 전화 대화 efd9925c32c1a7ef9414 차례 3 걸음 2)
 */
export function startProofFor(harness: string, table: Readonly<Record<string, { readonly startProof: boolean }>>): boolean {
  return Object.prototype.hasOwnProperty.call(table, harness) && table[harness]?.startProof === true;
}
/** 증거 모양의 판: 칸의 뜻이 바뀌면 올린다 */
export const START_PROOF_FORMAT = 1;

/** 증거 한 줄(파일 글, JSON). 사실만 싣는다: 언제·어느 자리·어느 하네스·시작 까닭·돈 훅 수 */
export type StartProof = {
  format: number;
  /** 쓴 때(ISO) */
  at: string;
  /** 증거를 낸 자리 뿌리(절대 경로, 링크를 푼 실제 경로: macOS /var → /private/var) */
  place: string;
  /** 부른 하네스(깐 하네스 표의 id) */
  harness: string;
  /** 세션을 연 까닭(startup·resume·clear·compact, 하네스가 줄 때) */
  source?: string;
  /** 하네스가 준 세션 id */
  session?: string;
  /** 끝까지 돈 기다리는 시작 훅 수(0 이상: 훅이 없는 자리는 0) */
  hooks: number;
  /**
   * 자리의 시작 훅을 부르지 않고 기기 디스패처가 낸 증거면 그 까닭(없으면 자리 입구가 시작 훅을 돌리고 낸 증거). "keep-place": 세션 설정이 keepPlace인데
   * 자리 입구가 keepPlace를 끝까지 지킨다는 표시가 없어 시작 훅을 건너뛰었다(hooks는 0). 디스패처는 그대로 돌아 지킴 훅은 남는다(heldStartProofOf)
   */
  held?: "keep-place";
};

/** 훅 하나의 끝: 끝 코드(null은 시간 한도·신호로 끊김) */
export type HookEnd = { code: number | null };

/**
 * 시작 훅이 끝까지 돌았나(순수, 스스로 완결: 입구에 옮겨 싣는다). 판정은 끝 코드만 본다: 돈 훅이 모두 0으로 끝났으면 참(0개도 참).
 * 시간 한도로 끊김(null)·예외로 죽음(1)·막음(2)·띄우지 못함(126·127)은 모두 끝까지 돌지 않은 것. 훅이 낸 글의 내용은 보지 않는다(판정이 딱 갈리는 것만)
 */
export function startedToEnd(ends: readonly HookEnd[]): boolean {
  return ends.every((e) => e.code === 0);
}

/**
 * 증거 파일 자리(순수, 스스로 완결): 환경 변수 값이 절대 경로면 그 자리, 비었거나 절대 경로가 아니면 null(쓰지 않는다).
 * 상대 경로는 훅이 도는 폴더에 따라 뜻이 바뀌어 짐작하지 않는다
 */
export function startProofPath(value: string | undefined): string | null {
  const v = (value ?? "").trim();
  return v.startsWith("/") ? v : null;
}

/** 증거 글(순수, 스스로 완결): 끝에 줄바꿈 하나 */
export function startProofOf(p: { at: string; place: string; harness: string; source?: unknown; session?: unknown; hooks: number }): string {
  const proof = { format: 1, at: p.at, place: p.place, harness: p.harness, ...(typeof p.source === "string" && p.source ? { source: p.source } : {}), ...(typeof p.session === "string" && p.session ? { session: p.session } : {}), hooks: p.hooks }; // format은 START_PROOF_FORMAT와 같다(시험이 본다)
  return JSON.stringify(proof) + "\n";
}

/**
 * 시작 훅을 건너뛴 증거 글(순수, 스스로 완결: 기기 디스패처에 옮겨 싣는다). keepPlace 세션에서 표시 없는 옛 입구의 시작 훅은 일터를 다시 써서 부르지 않는데,
 * 띄운 쪽은 requires의 약속대로 증거를 기다려 열쇠를 막는다. 그래서 디스패처가 "훅은 달렸고 시작 훅은 keepPlace로 건너뛰었다"를 hooks 0과 held로 밝혀 쓴다.
 * 디스패처가 이 호출 안에서 쓰니 차례(모델의 첫 응답 전)는 자리 입구가 쓴 증거와 같다. 부탁: 2026-12-25 전화 대화 7005a23f83fbdd1f6637 차례 25
 */
export function heldStartProofOf(p: { at: string; place: string; harness: string }): string {
  return JSON.stringify({ format: 1, at: p.at, place: p.place, harness: p.harness, hooks: 0, held: "keep-place" }) + "\n"; // format은 START_PROOF_FORMAT와 같다(시험이 본다)
}

/** 증거 글 → 증거(순수, 띄운 쪽·시험이 읽는다). 모양이 틀리면 null(짐작하지 않는다) */
export function startProofRead(text: string | null | undefined): StartProof | null {
  if (!text) return null;
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const o = j as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || o.format !== START_PROOF_FORMAT || typeof o.at !== "string" || typeof o.place !== "string" || typeof o.harness !== "string" || typeof o.hooks !== "number" || !Number.isInteger(o.hooks) || o.hooks < 0) return null;
  return o as unknown as StartProof;
}

/**
 * 증거를 못 낸 까닭(.fail): 기다리는 시작 훅 가운데 끝까지 돌지 못한 것이 있으면 증거 대신 옆 파일 `<증거 자리>.fail`에 한 줄을 쓴다.
 * 싣는 것은 훅 이름(hook-dispatch hookIdOf, 명령 글이 아니다)과 끝 코드(시간 한도·신호로 끊기면 null), 그리고 그 훅이 낸 stderr의 끝(stderrTail)이다. stdout(하네스에 실을 글)은 싣지 않는다.
 * stderr 끝은 파일 전체가 START_FAIL_MAX자를 넘지 않게 자른다(띄운 쪽은 그보다 긴 파일을 읽지 못한 것으로 친다).
 * 부탁(stderr 끝): 2026-12-18 전화 대화 fb7a89bc8070f397e577 차례 1(dna.memory가 끝 코드 1로 12번 못 떴는데 까닭이 어디에도 없었다)
 * 증거 파일 자리는 그대로라 띄운 쪽의 판정("증거 파일이 있나")은 바뀌지 않는다. 띄운 쪽은 증거가 없을 때 이 파일을 뜻 없이 기록에 옮겨 싣는다.
 * 앞 시도의 .fail을 비우는 것은 증거 자리와 같이 띄운 쪽 몫이다. 이 시도에 증거가 나중에 생겨도(compact 등) .fail은 건드리지 않는다(그때의 사실이다).
 * 부탁: 2026-11-14 전화 대화 f2601768f9659125f5a4 차례 22~24(원천 막힘 없이 증거가 빠진 시도의 까닭이 PostHog hook.ran에만 있어 양쪽 다 못 봤다)
 */
export type StartFail = {
  format: number;
  /** 쓴 때(ISO) */
  at: string;
  /** 부른 하네스 */
  harness: string;
  /** 세션을 연 까닭(하네스가 줄 때) */
  source?: string;
  /** 끝까지 돌지 못한 훅: 이름과 끝 코드(null은 끊김), 낸 stderr가 있으면 그 끝(앞을 잘라 낸 글) */
  failed: { hook: string; code: number | null; stderrTail?: string }[];
};

/** 까닭 파일 전체 글자 수 상한(끝 줄바꿈 포함): 띄운 쪽(자리)이 이보다 긴 파일을 읽지 못한 것으로 친다(2026-12-18 대화 fb7a89bc8070f397e577 차례 1의 PROOF_MAX) */
export const START_FAIL_MAX = 2000;

/** 까닭 파일 자리(순수, 스스로 완결): 증거 자리 옆 `.fail` */
export function startFailPath(proofPath: string): string {
  return proofPath + ".fail";
}

/**
 * 까닭 글(순수, 스스로 완결): 끝 코드가 0이 아닌 훅만 이름·끝 코드·stderr 끝으로. 끝에 줄바꿈 하나.
 * stderr 끝은 못 돈 훅마다 같은 몫을 주고, JSON으로 늘어나는 글(따옴표·줄바꿈)까지 세어 전체가 max자 안에 들 때까지 몫을 줄인다. 몫이 0이면 그 칸을 뺀다.
 */
export function startFailOf(p: { at: string; harness: string; source?: unknown; ends: readonly { code: number | null; hook?: string; err?: unknown }[] }, max = 2000): string {
  const bad = p.ends.filter((e) => e.code !== 0);
  const errs = bad.map((e) => (typeof e.err === "string" ? e.err.trimEnd() : ""));
  const textOf = (cap: number) => {
    const failed = bad.map((e, i) => {
      const tail = cap > 0 ? errs[i]!.slice(-cap) : "";
      return { hook: typeof e.hook === "string" && e.hook ? e.hook : "other", code: typeof e.code === "number" ? e.code : null, ...(tail ? { stderrTail: tail } : {}) };
    });
    const fail = { format: 1, at: p.at, harness: p.harness, ...(typeof p.source === "string" && p.source ? { source: p.source } : {}), failed }; // format은 START_PROOF_FORMAT와 같다(시험이 본다)
    return JSON.stringify(fail) + "\n";
  };
  let cap = Math.max(0, ...errs.map((e) => e.length));
  let text = textOf(cap);
  while (text.length > max && cap > 0) {
    cap = Math.min(cap - 1, Math.floor(cap * (max / text.length)));
    text = textOf(Math.max(0, cap));
  }
  return text;
}

/** 까닭 글 → 까닭(순수, 띄운 쪽·시험이 읽는다). 모양이 틀리면 null */
export function startFailRead(text: string | null | undefined): StartFail | null {
  if (!text) return null;
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const o = j as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || o.format !== START_PROOF_FORMAT || typeof o.at !== "string" || typeof o.harness !== "string" || !Array.isArray(o.failed)) return null;
  const ok = (o.failed as unknown[]).every((f) => !!f && typeof f === "object" && typeof (f as { hook?: unknown }).hook === "string" && ((f as { code?: unknown }).code === null || Number.isInteger((f as { code?: unknown }).code)) && ((f as { stderrTail?: unknown }).stderrTail === undefined || typeof (f as { stderrTail?: unknown }).stderrTail === "string"));
  return ok ? (o as unknown as StartFail) : null;
}

/**
 * 열쇠를 열었다는 답(.open): 띄운 쪽이 "나는 열쇠를 연 뒤 답을 쓴다"를 환경 변수 START_OPEN_ENV(그 답 파일의 절대 경로)로 분명히 넘긴다.
 * 그 env가 있을 때만 자리 입구는 증거를 쓴 뒤 그 파일이 생길 때까지 START_OPEN_WAIT_MS까지 기다리고 끝난다(글은 보지 않는다, 있으면 된다).
 * 하네스는 기다리는 시작 훅이 끝나야 모델을 부르니, "열쇠가 열린 뒤에 모델이 움직인다"는 차례가 기억이 아니라 구조로 선다.
 * env가 없으면(답을 쓰지 않는 띄운 쪽: 옛 판·되돌린 판·다른 기기) 기다리지 않는다: 파일 이름을 짐작해 기다리면 그런 자리의 모든 시작이 조용히 늦는다.
 * 증거를 못 냈으면(.fail) 기다리지 않는다(열릴 것이 없다). 상한까지 안 오면 그대로 끝내고 세션을 실패시키지 않는다: 열쇠를 여는 쪽은 띄운 쪽 하나이고, 열지 못한 시도는 띄운 쪽 판정(서버가 막는다)이 맡는다.
 * 앞 시도의 답을 비우는 것은 증거 자리와 같이 띄운 쪽 몫이다.
 * 부탁: 2026-11-15 전화 대화 f2601768f9659125f5a4 차례 30·34(enforce 뒤 세션 약 1627개 중 34개에서 열쇠를 여는 1.7~2.4초 사이에 모델이 먼저 전화기를 불러 403 start_unproven,
 * env로 밝히는 모양은 조정 대화 5236e268ba51609bf242 차례 58)
 */
export const START_OPEN_ENV = "NEURON_START_PROOF_OPEN";
/** 답을 기다리는 상한(밀리초): 열쇠 열기가 1.7~2.4초 걸린 것(차례 30)의 넉넉한 몫 */
export const START_OPEN_WAIT_MS = 10_000;

/** 입구에 옮겨 싣는 함수 */
export const START_PROOF_FUNCTIONS = [startProofFor, startedToEnd, startProofPath, startProofOf, startFailPath, startFailOf] as const;
