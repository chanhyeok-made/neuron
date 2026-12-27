/**
 * 시험 한 번의 임시 폴더: 시험이 tmpdir()에 만드는 것을 모두 이 폴더 안에 두고, 시험이 끝나면 통째로 지운다.
 * 시험마다 치우기를 기억하는 대신 한 곳에서 막는다(2026-11-14 lattice: 맥 임시 폴더에 dna-e2e-* 4720개·3.2GB, 전화 대화 3937af8b3a6dc42e3a46).
 * 시험이 끊겨(죽임·시간 넘김) 지우지 못한 폴더는 다음 시험이 하루 지난 것만 치운다(지금 도는 다른 시험의 폴더는 건드리지 않는다).
 * @intent principle:meta.check-over-memory@1
 */
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PREFIX = "dna-test-";
const STALE_MS = 24 * 60 * 60 * 1000;
const KEYS = ["TMPDIR", "TMP", "TEMP"] as const; // os.tmpdir()가 읽는 이름(유닉스 TMPDIR, 윈도 TMP·TEMP)

export default function setup(): () => void {
  const base = tmpdir();
  for (const n of readdirSync(base)) {
    if (!n.startsWith(PREFIX)) continue;
    try { if (Date.now() - statSync(join(base, n)).mtimeMs > STALE_MS) rmSync(join(base, n), { recursive: true, force: true }); } catch { /* 다른 시험이 먼저 치웠다 */ }
  }
  const dir = mkdtempSync(join(base, PREFIX));
  const before = KEYS.map((k) => process.env[k]);
  for (const k of KEYS) process.env[k] = dir;
  process.env.NEURON_TEST_EMPTY = join(dir, "neuron-empty"); // 빈 데이터베이스 하나를 베껴 쓰는 자리(server/scenarios/engines.ts가 처음 쓸 때 만든다)
  return () => {
    delete process.env.NEURON_TEST_EMPTY;
    KEYS.forEach((k, i) => { if (before[i] === undefined) delete process.env[k]; else process.env[k] = before[i]; });
    rmSync(dir, { recursive: true, force: true });
  };
}
