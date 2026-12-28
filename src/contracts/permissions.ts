/**
 * 에이전트 허락(permissions)의 계약(순수, 모양만): 저장소마다 원천의 .dna 안에 두는 "허락" 데이터베이스의 칸과 행 하나의 뜻.
 * 행 하나가 까닭 하나다: 제목은 까닭, 규칙은 에이전트가 읽는 권한 규칙 글 그대로 한 줄에 하나(예: Bash(git status:*), WebFetch), 종류는 허락·막기·묻기.
 * 허락을 코드나 손으로 고친 설정 파일에 두면 neuron이 같은 파일에 더하는 허락과 서로를 되돌린다: 원천 한 곳에 두고 neuron이 쓴다(2026-11-03)
 * @intent rule:neuron.source-copy@1
 */
import { ownOf } from "./own";
export const PERMISSION_KINDS = { allow: "허락", deny: "막기", ask: "묻기" } as const;
export type PermissionKind = keyof typeof PERMISSION_KINDS;
export const PERMISSION_FIELDS = { rule: "규칙", kind: "종류" } as const;

/** 허락 데이터베이스의 칸(까닭은 행 제목) */
export const PERMISSION_SCHEMA = [
  { name: PERMISSION_FIELDS.rule, type: "text", required: true },
  { name: PERMISSION_FIELDS.kind, type: "select", required: true, options: Object.values(PERMISSION_KINDS) },
] as const;

/** 허락 데이터베이스의 칸이 명세와 맞나: 빠진 칸, 종류가 다른 칸, 필수가 꺼진 칸, 빠진 선택지(제보함과 같은 검사) */
export function permissionsSchemaProblems(fields: readonly { name: string; type: string; required?: boolean; options?: readonly string[] }[]): string[] {
  const out: string[] = [];
  for (const want of PERMISSION_SCHEMA) {
    const have = fields.find((f) => f.name === want.name);
    if (!have) { out.push(`칸 "${want.name}"이 없어요(${want.type}, 필수)`); continue; }
    if (have.type !== want.type) { out.push(`칸 "${want.name}"은 ${want.type}여야 해요(지금 ${have.type})`); continue; }
    if (!have.required) out.push(`칸 "${want.name}"에 필수를 켜요`);
    if ("options" in want) { const missing = want.options.filter((o) => !(have.options ?? []).includes(o)); if (missing.length) out.push(`칸 "${want.name}"에 선택지 ${missing.join("·")}가 없어요`); }
  }
  return out;
}

type Row = { title: string; values: Readonly<Record<string, unknown>> };

/** 행들 → 종류마다 규칙 목록(차례 그대로)과 틀린 행. 모르는 종류·빈 규칙은 조용히 빼지 않고 알린다(principle:data.fail-loudly) */
export function readPermissions(rows: readonly Row[]): { allow: string[]; deny: string[]; ask: string[]; problems: string[] } {
  const out = { allow: [] as string[], deny: [] as string[], ask: [] as string[], problems: [] as string[] };
  const byName = Object.fromEntries(Object.entries(PERMISSION_KINDS).map(([k, v]) => [v, k as PermissionKind]));
  for (const r of rows) {
    const rules = String(r.values[PERMISSION_FIELDS.rule] ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    const kind = ownOf(byName, String(r.values[PERMISSION_FIELDS.kind] ?? ""));
    if (!rules.length) { out.problems.push(`"${r.title}" 행에 ${PERMISSION_FIELDS.rule}이 비었어요`); continue; }
    if (!kind) { out.problems.push(`"${r.title}" 행의 ${PERMISSION_FIELDS.kind}은 ${Object.values(PERMISSION_KINDS).join("·")} 가운데 하나여야 해요`); continue; }
    for (const rule of rules) if (!out[kind].includes(rule)) out[kind].push(rule);
  }
  return out;
}
