/**
 * ShelfUpstream을 GitHub REST로: 기본 가지 머리(commits/HEAD)와 고정 커밋…머리 비교(compare)의 바뀐 파일. 열쇠는 조립 지점이 넘긴다(없으면 열쇠 없이, 시간당 60번)
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { ShelfUpstream } from "../ports";
import { getRetry, jsonOf } from "./http";

/** compare가 한 번에 주는 파일 수의 끝: 이만큼이면 잘렸을 수 있다 */
const COMPARE_FILES_MAX = 300;

export function githubUpstream(token?: string, api = "https://api.github.com"): ShelfUpstream {
  const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "neuron-skills-shelf", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const get = async (path: string): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> => {
    const r = await getRetry(`${api}${path}`, headers);
    if (r instanceof Error) return { ok: false, error: r.message };
    if (!r.ok) return { ok: false, error: `${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}` };
    const j = await jsonOf(r);
    return j.ok && j.d && typeof j.d === "object" ? { ok: true, data: j.d as Record<string, unknown> } : { ok: false, error: j.ok ? "답이 객체가 아니에요" : j.error };
  };
  return {
    async changes(repo, commit) {
      const head = await get(`/repos/${repo}/commits/HEAD`);
      if (!head.ok) return { ok: false, error: `기본 가지 머리를 읽지 못했어요: ${head.error}` };
      const sha = head.data.sha;
      if (typeof sha !== "string") return { ok: false, error: "기본 가지 머리에 sha가 없어요" };
      if (sha === commit) return { ok: true, head: sha, files: [], truncated: false };
      const cmp = await get(`/repos/${repo}/compare/${commit}...${sha}`);
      if (!cmp.ok) return { ok: false, error: `${commit.slice(0, 7)}…${sha.slice(0, 7)}를 견주지 못했어요: ${cmp.error}` };
      const files = Array.isArray(cmp.data.files) ? (cmp.data.files as Record<string, unknown>[]).flatMap((f) => [f.filename, f.previous_filename].filter((x): x is string => typeof x === "string")) : [];
      return { ok: true, head: sha, files, truncated: Array.isArray(cmp.data.files) && cmp.data.files.length >= COMPARE_FILES_MAX };
    },
  };
}
