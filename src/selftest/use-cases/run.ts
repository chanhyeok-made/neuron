/** 스스로 시험 돌리기: 칸을 하네스마다 펼치고, 하네스 관찰은 한 번만 모아 나눠 쓴다 */
import type { Check, Verdict } from "../../contracts/selftest";
import { judge, needsLaunch } from "../domain/judge";
import type { HookCall, SelftestPlace } from "../ports";

export async function runSelftest(checks: readonly Check[], place: SelftestPlace, opts: { launch: boolean }): Promise<Verdict[]> {
  const commands = checks.flatMap((c) => (c.probe === "command" && c.command ? [{ id: c.id, command: c.command }] : []));
  const base = await place.base(commands);
  const out = checks.filter((c) => !c.perHarness).map((c) => judge(c, base));
  const per = checks.filter((c) => c.perHarness);
  if (!per.length) return out;
  const launch = opts.launch && per.some(needsLaunch);
  const carry = per.some((c) => c.probe === "carried");
  const hooks: HookCall[] = per.flatMap((c) => (c.probe === "hook" && c.hook ? [{ id: c.id, moment: c.hook.moment, run: c.hook.run, facts: c.hook.facts ?? {} }] : []));
  for (const h of place.harnesses()) {
    const o = { ...base, harness: await place.observe(h, { launch, hooks, carry }) };
    out.push(...per.map((c) => judge(c, o)));
  }
  return out;
}
