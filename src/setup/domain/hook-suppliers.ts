import type { HookSuppliers } from "../../contracts/hook-suppliers";
import type { Contribution } from "./module";
import { PLACE_DIR } from "../../contracts/place";
import { ignoreSessionFiles } from "./session-files";
import { embedFunctions } from "./script";

export const SUPPLIER_RUNNER = `${PLACE_DIR}/hook-suppliers.mjs`;

/** 동일한 파일 검증을 준비·설치·실행에서 쓴다. inspect는 FS 어댑터다.
 * @intent principle:code.same-check@1 principle:code.checked-at-boundary@1
 */
export function supplierFilesProblem(spec: HookSuppliers, inspect: (path: string) => { real: string; regular: boolean; hash: string; executable: boolean } | null): string | null {
  for (const s of spec.suppliers) for (const f of s.files) {
    const got = inspect(f.path);
    if (!got || !got.regular || got.real !== f.path || got.hash !== f.sha256 || (f.path === s.executable && !got.executable)) return `공급자 ${s.id}의 파일을 검증하지 못했어요: ${f.path} (실경로·일반 파일·SHA256·실행 권한)`;
  }
  return null;
}

/** 승인 입력에서만 만든 표. raw 하네스 설정을 공급자 선언으로 읽지 않는다. */
export function supplierContribution(spec: HookSuppliers | undefined): Contribution {
  if (!spec?.suppliers.length) return { edits: [ignoreSessionFiles("hook-suppliers", [SUPPLIER_RUNNER]), { path: SUPPLIER_RUNNER, by: "hook-suppliers", what: "공급자 없는 자리의 옛 실행기 걷기", at: "session", serves: "guard", remove: true, next: () => "" }] };
  return {
    setup: { hooks: spec.suppliers.flatMap((s, i) => s.hooks.map((h, j) => ({ by: `supplier-${s.id}`, event: h.event, run: `${SUPPLIER_RUNNER} ${i} ${j}`, ...(h.tools ? { tools: h.tools } : {}), timeoutSec: h.timeoutSec }))) },
    edits: [ignoreSessionFiles("hook-suppliers", [SUPPLIER_RUNNER]), { path: SUPPLIER_RUNNER, by: "hook-suppliers", what: "승인한 공급자 실행기", at: "session", serves: "guard", executable: true, next: () => supplierRunner(spec) }],
  };
}

/** 실행은 argv로, 코드 의존 파일은 해시로 고정. 실패는 코드 2로 알린다(세션 중단 여부는 하네스 소유). */
export function supplierRunner(spec: HookSuppliers): string {
  return `#!/usr/bin/env node
import { readFileSync, statSync, realpathSync, accessSync, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { stderr, stdout, argv, exit } from 'node:process';
const spec = ${JSON.stringify(spec)};
${embedFunctions([supplierFilesProblem])}
const stop = (why) => { stderr.write(why + '\\n'); exit(2); };
const [i, j] = argv.slice(2);
const s = spec.suppliers[Number(i)], h = s?.hooks[Number(j)];
if (!s || !h) stop('공급자 훅 번호가 없어요');
let raw, input;
try { raw = readFileSync(0, 'utf8'); input = JSON.parse(raw); } catch { stop('훅 입력 JSON을 읽지 못했어요'); }
if (h.event === 'session-start' && h.sources && !h.sources.includes(input.source)) exit(0);
const why = supplierFilesProblem({ version: spec.version, suppliers: [s] }, (path) => {
  try {
    let executable = true; try { accessSync(path, constants.X_OK); } catch { executable = false; }
    return { real: realpathSync(path), regular: statSync(path).isFile(), hash: createHash('sha256').update(readFileSync(path)).digest('hex'), executable };
  } catch { return null; }
});
if (why) stop(why);
const r = spawnSync(s.executable, s.args, { input: raw, encoding: 'utf8', timeout: Math.max(1, h.timeoutSec * 1000 - Math.min(1000, h.timeoutSec * 100)), maxBuffer: 1 << 24 });
if (r.error || r.status === null || (r.status !== 0 && r.status !== 2)) stop('공급자 ' + s.id + ' 실행 실패');
if (r.status === 2) stop(String(r.stderr || r.stdout || ('공급자 ' + s.id + ' 차단')));
const out = String(r.stdout || '').trim();
if (out) {
  // SessionStart의 plain 글은 기존 하네스 계약이다. 도구 이벤트는 JSON만 받는다.
  let parsed; try { parsed = JSON.parse(out); } catch { if (h.event !== 'session-start') stop('공급자 출력 JSON이 아니에요'); }
  if (parsed !== undefined && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) stop('공급자 출력 객체가 아니에요');
  stdout.write(out + '\\n');
}
`;
}
