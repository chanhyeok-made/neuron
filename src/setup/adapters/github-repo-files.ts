/**
 * 다른 저장소 파일 읽기(RepoFiles)를 gh로: 부른 쪽의 gh 로그인(또는 GH_TOKEN)이 볼 수 있는 저장소만 읽는다. 다른 열쇠로 돌아가지 않는다(rule:neuron.key-no-fallback).
 * GitHub은 못 보는 비공개 저장소와 없는 파일을 같은 404로 답한다: 저장소를 먼저 보고(못 보면 실패), 그다음 파일의 404만 "없음"으로 읽는다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { RepoFiles, Shell } from "../ports";

/** gh 실패 글의 끝말(gh: …): 받은 몸(JSON)과 표준 오류가 한 줄로 붙어 온다 */
const lastLine = (out: string) => /gh: ([^\n]+?)\s*$/.exec(out)?.[1] ?? out.split("\n").map((l) => l.trim()).filter(Boolean).at(-1) ?? "";

export function ghRepoFiles(shell: Shell): RepoFiles {
  const seen = new Map<string, Promise<string | null>>();
  // 저장소를 볼 수 있나(한 번만 묻는다): 못 보면 까닭
  const visible = (repo: string) => {
    let p = seen.get(repo);
    if (!p) { p = shell.run("gh", ["api", `repos/${repo}`, "--jq", ".full_name"]).then((r) => (r.ok ? null : `저장소 ${repo}를 이 gh 로그인으로 볼 수 없어요(${lastLine(r.out)})`)); seen.set(repo, p); }
    return p;
  };
  return {
    async read(repo, path) {
      const no = await visible(repo);
      if (no) return { ok: false, error: no };
      const r = await shell.run("gh", ["api", "-H", "Accept: application/vnd.github.raw", `repos/${repo}/contents/${path}`]);
      if (r.ok) return { ok: true, text: r.out };
      if (/HTTP 404/.test(r.out)) return { ok: true, text: null };
      return { ok: false, error: `${repo}의 ${path}를 읽지 못했어요(${lastLine(r.out)})` };
    },
  };
}
