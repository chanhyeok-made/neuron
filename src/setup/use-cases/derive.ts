/**
 * 쓰임새: apply가 파일을 바꾼 뒤 선언의 derive 명령을 차례로 돌린다(neuron이 쓴 사본에서 저장소가 만드는 파일).
 * 하나가 실패하면 멈추고 그 출력을 돌려준다: 만든 파일이 사본과 어긋난 채로 PR이 열리지 않게
 * @intent rule:neuron.fix-generator@1
 */
import type { Shell } from "../ports";

export type DeriveResult = { ok: true; ran: readonly string[] } | { ok: false; ran: readonly string[]; failed: string; out: string };

export async function runDerive(shell: Shell, commands: readonly string[] = []): Promise<DeriveResult> {
  const ran: string[] = [];
  for (const c of commands) {
    const r = await shell.run("sh", ["-c", c]);
    if (!r.ok) return { ok: false, ran, failed: c, out: r.out };
    ran.push(c);
  }
  return { ok: true, ran };
}
