/**
 * 조직 내보내기(걸음 9a, 순수): 조직이 가진 행을 표마다 그대로 한 묶음으로 낸다. 비밀(열쇠·초대 원문의 해시)은 빼고,
 * 무엇을 뺐는지 묶음에 적는다. 어떤 표를 내는지는 이 목록 한 곳이 정하고, 시험이 조직 id 칸을 가진 모든 표와 맞대 빠뜨림을 막는다.
 * @intent principle:meta.one-source@3 principle:code.pure-largest@1 principle:meta.check-over-memory@2
 */

/** 조직 id 칸(org_id)을 가진 표 모두(orgs는 id가 조직 id라 따로 읽는다) */
export const EXPORT_TABLES = [
  "scopes", "keys", "items", "item_changes", "links", "members", "member_numbers", "roles", "policy_lines",
  "proposals", "proposal_votes", "events", "proposal_due", "render_days", "invites", "bundles", "bundle_versions", "bundle_items", "bundle_receipts", "render_fills",
  "packs", "pack_versions", "pack_version_items", "pack_moves", "pack_firsts",
] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number] | "orgs";
/** 내보내지 않는 칸: 열쇠·초대 원문의 해시(가진 사람이 원문을 짐작해 맞춰 볼 수 있다) */
export const SECRET_COLUMNS = ["key_hash", "token_hash"] as const;
export const EXPORT_FORMAT = "neuron-export";
export const EXPORT_VERSION = 1;

export type OrgExport = {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  org: string;
  at: string;
  omitted: readonly string[];
  tables: Record<ExportTable, Record<string, unknown>[]>;
};

/** 한 칸 값: 날짜는 ISO 글로, 큰 정수는 글로(JSON이 못 담는다) */
const cell = (v: unknown): unknown => v instanceof Date ? v.toISOString() : typeof v === "bigint" ? v.toString() : v;

/** 표마다 읽은 행에서 내보낼 묶음을 만든다: 비밀 칸을 빼고 값 모양을 JSON에 맞춘다 */
export function exportOf(org: string, at: string, rows: Record<ExportTable, readonly Record<string, unknown>[]>): OrgExport {
  const secret = new Set<string>(SECRET_COLUMNS);
  const tables = Object.fromEntries(Object.entries(rows).map(([t, rs]) => [t, rs.map((r) =>
    Object.fromEntries(Object.entries(r).filter(([k]) => !secret.has(k)).map(([k, v]) => [k, cell(v)])))])) as OrgExport["tables"];
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, org, at, omitted: SECRET_COLUMNS, tables };
}
