/** 공급 관계·원천 정체성 판정은 여기 한 곳. previous는 권위가 아닌 비교 대상이다.
 * @intent principle:code.checked-at-boundary@1 principle:code.one-owner@2 principle:data.fail-loudly@1
 */
import type { PlacesFailure, PlacesInput, PlacesIssue, ResolvedPlace } from "../../contracts/places";
import { placeClashes, projectOfId, type SpacedPlace } from "../../contracts/session-config";

export const placesFailure = (issues: PlacesIssue[], differences: PlacesFailure["differences"] = []): PlacesFailure => ({ version: 1, ok: false, issues, differences });
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v === v.trim() && !v.includes("\0");
/** 모르는 칸도 거절한다: 처분/버전 오타가 조용히 검사를 줄이지 않게. */
const shape = (v: unknown, required: string[], optional: string[] = []): v is Record<string, unknown> => object(v) && required.every((k) => k in v) && Object.keys(v).every((k) => [...required, ...optional].includes(k));
export function placesInputOf(v: unknown): PlacesInput | PlacesFailure {
  const bad = () => placesFailure([{ code: "invalid-input", reason: "판1 inventory·own·registrations·previous·resolutions의 명시한 모양이 필요해요(빈 후보 목록도 명시)." }]);
  if (!shape(v, ["version", "inventory", "own", "registrations", "previous", "resolutions"]) || v.version !== 1) return bad();
  const i = v.inventory;
  if (!shape(i, ["id", "revision", "capturedAt"]) || !Object.values(i).every(text) || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(i.capturedAt as string) || !Number.isFinite(Date.parse(i.capturedAt as string))) return bad();
  if (!shape(v.own, ["root", "projectId"]) || !Object.values(v.own).every(text)) return bad();
  if (!Array.isArray(v.registrations) || !v.registrations.every((r) => shape(r, ["id", "root", "projectId"]) && Object.values(r).every(text))) return bad();
  if (!Array.isArray(v.previous) || !v.previous.every((r) => shape(r, ["root"], ["projectId", "project", "space"]) && Object.values(r).every(text))) return bad();
  if (!Array.isArray(v.resolutions) || !v.resolutions.every((r) => shape(r, ["root", "decision", "evidence"]) && Object.values(r).every(text) && ["registered", "retired", "outside-scope"].includes(r.decision as string))) return bad();
  return v as PlacesInput;
}

/** root는 파일 어댑터가 정규화한 값. 등록 id와 물리 경로는 서로 다른 유일성이다. */
export function registrationIssues(input: PlacesInput): PlacesIssue[] {
  const issues: PlacesIssue[] = [], ids = new Set<string>(), roots = new Set<string>(), decisions = new Set<string>();
  const issue = (root: string, reason: string) => issues.push({ code: "conflict", root, reason });
  for (const r of input.registrations) {
    if (ids.has(r.id) || roots.has(r.root)) issue(r.root, "등록 id 또는 정규 root가 중복돼요");
    ids.add(r.id); roots.add(r.root);
    if (r.root === input.own.root && r.projectId !== input.own.projectId) issue(r.root, "자기 root의 등록 projectId가 달라요");
  }
  for (const d of input.resolutions) {
    if (decisions.has(d.root)) issue(d.root, "정규 root마다 처분은 하나여야 해요");
    decisions.add(d.root);
    if (!input.previous.some((p) => p.root === d.root)) issue(d.root, "처분에 대응하는 종전 후보가 없어요");
    if (d.decision === "registered" && !roots.has(d.root)) issue(d.root, "registered 처분에 대응하는 유일한 등록이 없어요");
    if (d.decision !== "registered" && (roots.has(d.root) || d.root === input.own.root)) issue(d.root, "등록/자기 root를 동시에 제외할 수 없어요");
  }
  return issues;
}

export function placesJudgment(input: PlacesInput, places: ResolvedPlace[], declared?: SpacedPlace): PlacesFailure | undefined {
  const issues = registrationIssues(input), differences: PlacesFailure["differences"] = [];
  const own = places.find((p) => p.root === input.own.root);
  if (declared && (!own || declared.project !== own.project || (declared.id !== undefined && declared.id !== own.id) || (declared.space !== undefined && declared.space !== own.space))) {
    issues.push({ code: "drift", root: input.own.root, reason: "자기 선언의 이름/id/space가 원천과 달라요" });
  }
  for (const reason of placeClashes(places)) issues.push({ code: "conflict", reason });
  for (const id of new Set(places.map((p) => p.id))) {
    const r = projectOfId({ kind: "ok", config: { projectId: id } }, places);
    if (r.kind === "bad") issues.push({ code: "conflict", projectId: id, reason: r.reason });
  }
  for (const p of input.previous) {
    const live = places.find((r) => r.root === p.root), d = input.resolutions.find((r) => r.root === p.root);
    const reason = !live ? "종전 root에 확인된 등록이 없어요" : (p.projectId !== undefined && p.projectId !== live.id) || (p.project !== undefined && p.project !== live.project) || (p.space !== undefined && p.space !== live.space) ? "종전 후보의 id/이름/space와 원천이 달라요" : undefined;
    if (!reason) continue;
    differences.push({ root: p.root, reason, ...(d ? { evidence: d.evidence } : {}) });
    // evidence는 준비 주인이 검증해 보호한 처분 참조다. 문자열 자체가 허락을 만들지 않는다.
    if (!d || (live ? d.decision !== "registered" : d.decision === "registered")) issues.push({ code: live ? "drift" : "coverage-gap", root: p.root, reason });
  }
  return issues.length ? placesFailure(issues, differences) : undefined;
}

export type PlacesObservation = { ok: true; listStamp?: string; projects: { id: string; project: string; home: string; space: string; stamp?: string }[] } | { ok: false; issues: PlacesIssue[] };
export type PlacesPorts = {
  expectedProjectId?: string;
  /** required=false인 사라진 후보도 정규 절대 경로여야 한다. 읽기 권한 실패를 없음으로 바꾸지 않는다. */
  canonicalRoot(root: string, required: boolean): string;
  /** 매번 현재 권한으로 새로 읽는다. 사본·다른 키·부분 성공은 금지. */
  observe(ids: readonly string[]): Promise<PlacesObservation>;
  now(): string;
};
