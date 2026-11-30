/**
 * 시험 정리 돌리기: 보통 차례로 한 번, 느린 시험이 든 파일만 하나씩 차례로 한 번 더, 씨앗마다 섞어 한 번, 섞어서 깨진 파일만 같은 씨앗으로 한 번 더. 판정은 domain(auditOf)이 한다
 * @intent principle:code.decisive-checks@1 principle:data.fail-loudly@1
 */
import { auditOf, filesToRecheck, slowFilesOf, type AuditReport, type ShuffleRun, type TestRun } from "../domain/audit";
import type { MachineGauge, MutationSource, TestRunner } from "../ports";

export async function auditTests(runner: TestRunner, opts: { overMs: number; seeds: readonly number[]; mutation?: MutationSource; machine?: MachineGauge; recheckSlow?: boolean; say?: (line: string) => void }): Promise<AuditReport> {
  const say = opts.say ?? (() => {});
  // 돌릴 때마다 끝에 부하를 재 가장 큰 값을 남긴다: 1분 평균이라 방금 돈 시험이 CPU를 기다렸는지를 본다
  const loads: (number | null)[] = [];
  const measured = async (run: Promise<TestRun>) => { const r = await run; if (opts.machine) loads.push(opts.machine.load1()); return r; };
  // 돌연변이 보고서는 먼저 읽는다: 모양이 틀렸으면 몇 분씩 시험을 돌리기 전에 멈춘다
  const mutation = opts.mutation ? await opts.mutation.read() : null;
  say(`보통 차례로 돌려요(${runner.name})`);
  const base = await measured(runner.run({}));
  // 바쁜 머신에서는 일꾼끼리 CPU를 다퉈 느린 목록이 부푼다(한 소비 저장소 288개 → 따로 재면 18개, 2026-11-16): 그 파일만 하나씩 차례로 다시 잰다
  const slowFiles = opts.recheckSlow === false ? [] : slowFilesOf(base, opts.overMs);
  if (slowFiles.length) say(`느린 시험이 든 파일 ${slowFiles.length}개를 하나씩 차례로 다시 재요`);
  const slowAgain = slowFiles.length ? await measured(runner.run({ files: slowFiles, serial: true })) : null;
  const shuffles: ShuffleRun[] = [];
  // 섞지 못하는 도구는 씨앗을 건너뛰고 까닭을 남긴다: 섞지 않은 0을 "홀로 선다"로 내지 않는다(principle:data.fail-loudly)
  const skipped = opts.seeds.length && runner.cannotShuffle ? runner.cannotShuffle : null;
  if (skipped) say(`차례를 섞지 않아요: ${skipped}`);
  for (const seed of skipped ? [] : opts.seeds) {
    say(`씨앗 ${seed}로 섞어 돌려요`);
    const run = await measured(runner.run({ seed }));
    const files = filesToRecheck(base, run);
    if (files.length) say(`씨앗 ${seed}에서 깨진 파일 ${files.length}개를 같은 씨앗으로 다시 돌려요`);
    shuffles.push({ seed, run, again: files.length ? await measured(runner.run({ seed, files })) : null });
  }
  const known = loads.filter((l): l is number => l !== null);
  const machine = opts.machine ? { cpus: opts.machine.cpus, load1Max: known.length ? Math.max(...known) : null } : null;
  return auditOf(runner.name, base, shuffles, { overMs: opts.overMs, mutation, shuffleSkipped: skipped, machine, slowAgain });
}
