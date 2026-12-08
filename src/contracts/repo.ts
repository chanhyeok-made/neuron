/**
 * git origin 주소 → owner/name: 주소(scheme://…, user@host:…)의 끝 두 마디. GitHub 주소, 세션 프록시의 /git/owner/name,
 * 로컬 git 프록시의 /<접두>/<토큰>/owner/name이 모두 같은 길이다. 주소가 아니거나(기기 경로) 마디가 모자라면 undefined.
 * 자리 프록시 모양을 못 읽어 30일 세션 17,599개가 저장소 unknown으로 쌓였다(2026-12-08, 전화 대화 0a514fc9afabd47b6e5b 걸음 0.5).
 * 훅 스크립트에 글로 옮겨 실리고(metrics/domain/signal SIGNAL_FUNCTIONS: 바깥 이름을 부르지 않는다) CLI(setup/adapters/process repoOf)도 이것을 쓴다: 저장소를 읽는 구현은 이것 하나다
 * @intent principle:code.one-implementation@1
 */
export function repoOfUrl(url: string | null | undefined): string | undefined {
  const u = String(url ?? "").trim().replace(/\/+$/, "");
  if (!/^(?:[a-z][a-z0-9+.-]*:\/\/|[\w.-]+@[\w.-]+:)/i.test(u)) return undefined;
  const m = /[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(u);
  return m ? `${m[1]}/${m[2]}` : undefined;
}
