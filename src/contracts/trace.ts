/**
 * 일감 추적을 잇는 계약(순수): 세션 생성기·하위 프로세스는 환경 변수 TRACE_ENV(`trace:span`)로 넘긴다.
 * 커밋 끝줄(Dna-Trace)과 그것을 붙이던 git 커밋 훅은 걷었다(2026-12-23): 세션을 띄우는 자리가 TRACE_ENV를 넣지 않아 훅이 서지 않았고,
 * main 커밋 2000개 가운데 끝줄이 붙은 것이 0개였다. 커밋과 세션을 이을 일이 생기면 쓰는 쪽이 그때 다시 정한다
 */
export const TRACE_ENV = "NEURON_TRACE";
export const AGENT_ID_ENV = "NEURON_AGENT_ID";
