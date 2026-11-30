/** 준비 주인이 보호한 물리 등록 → 원천 검증한 고정 검사 목록. 권한·등록 완전성·활성 참조 수명은 공급 주인이 보장한다.
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
export type PlacesInput = {
  version: 1;
  inventory: { id: string; revision: string; capturedAt: string };
  own: { root: string; projectId: string };
  registrations: { id: string; root: string; projectId: string }[];
  previous: { root: string; projectId?: string; project?: string; space?: string }[];
  resolutions: { root: string; decision: "registered" | "retired" | "outside-scope"; evidence: string }[];
};
export type ResolvedPlace = { root: string; id: string; project: string; space: string };
export type PlacesIssue = {
  code: "invalid-input" | "root-binding-missing" | "source-unavailable" | "not-found-or-denied" | "space-unknown" | "drift" | "conflict" | "coverage-gap" | "snapshot-changed";
  root?: string; projectId?: string; reason: string;
};
export type PlacesFailure = { version: 1; ok: false; issues: PlacesIssue[]; differences: { root: string; reason: string; evidence?: string }[] };
export type PlacesResult = PlacesFailure | {
  version: 1; ok: true;
  inventory: PlacesInput["inventory"];
  observed: { startedAt: string; finishedAt: string };
  places: ResolvedPlace[];
  evidence: { projectId: string; home: string; sourceRef: string; stamp?: string }[];
  differences: PlacesInput["resolutions"];
};
