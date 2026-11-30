/** 명령마다 읽기 → 판단(domain, 순수) → 쓰기 → 되읽어 확인. 판·빌드는 인자로만 받고 어디에도 적어 두지 않는다 */
import type { ToolArgs, ToolResult } from "../../contracts/tool";
import { buildProblems, describe, type Problem, submitProblems, submittedProblems } from "./domain/check";
import { type AscSettings, IN_REVIEW, isPlatform, type Snapshot } from "./domain/model";
import type { AscPort } from "./ports";

const done = (ok: boolean, lines: readonly string[]): ToolResult => ({ ok, lines });
const stop = (ps: readonly Problem[], head: string) => done(false, [head, ...ps.map((x) => `- ${x.say}`)]);

export function ascCommands(port: AscPort, cfg: AscSettings) {
  async function read(a: ToolArgs): Promise<Snapshot | ToolResult> {
    if (!isPlatform(a.platform)) return done(false, ["--platform은 ios 또는 mac이에요"]);
    const s = await port.snapshot(cfg.app, a.platform, a.version!, { appClip: !!cfg.appClip });
    return s ?? done(false, [`${a.platform} 판 ${a.version}이 ASC에 없어요`]);
  }
  const isResult = (x: Snapshot | ToolResult): x is ToolResult => "ok" in x;

  return {
    async status(a: ToolArgs) {
      const s = await read(a);
      return isResult(s) ? s : done(true, describe(s));
    },
    async check(a: ToolArgs) {
      const s = await read(a);
      if (isResult(s)) return s;
      const ps = submitProblems(s, cfg, a.build!);
      return ps.length ? stop(ps, `낼 수 없어요(${ps.length}곳):`) : done(true, [...describe(s), `낼 수 있어요: 빌드 ${a.build}`]);
    },
    async attach(a: ToolArgs) {
      const s = await read(a);
      if (isResult(s)) return s;
      const b = await port.findBuild(cfg.app, s.platform, a.build!);
      if (!b) return done(false, [`빌드 ${a.build}가 ASC에 없어요`]);
      if (s.build?.id !== b.id) await port.attachBuild(s.version.id, b.id);
      const after = (await port.snapshot(cfg.app, s.platform, s.version.string, { appClip: !!cfg.appClip }))!;
      const ps = buildProblems(after, a.build!).filter((x) => x.code === "build.other" || x.code === "build.none");
      return ps.length ? stop(ps, "붙였는데 되읽은 빌드가 달라요:") : done(true, describe(after));
    },
    async submit(a: ToolArgs) {
      const s = await read(a);
      if (isResult(s)) return s;
      const ps = submitProblems(s, cfg, a.build!);
      if (ps.length) return stop(ps, `내지 않았어요(${ps.length}곳):`);
      await port.submit(cfg.app, s.platform, s.version.id);
      const after = (await port.snapshot(cfg.app, s.platform, s.version.string, { appClip: !!cfg.appClip }))!;
      const bad = submittedProblems(after, a.build!);
      return bad.length ? stop(bad, "냈는데 되읽은 것이 달라요:") : done(true, ["심사에 냈어요", ...describe(after)]);
    },
    async withdraw(a: ToolArgs) {
      const s = await read(a);
      if (isResult(s)) return s;
      const open = s.submissions.filter((x) => x.versionIds.includes(s.version.id) && (IN_REVIEW as readonly string[]).includes(x.state));
      if (!open.length) return done(false, [`판 ${s.version.string}에 거둘 제출이 없어요`, ...describe(s)]);
      for (const x of open) await port.cancelSubmission(x.id);
      const after = (await port.snapshot(cfg.app, s.platform, s.version.string, { appClip: !!cfg.appClip }))!;
      const still = after.submissions.filter((x) => open.some((o) => o.id === x.id) && (IN_REVIEW as readonly string[]).includes(x.state));
      return done(!still.length, [still.length ? "거두기를 요청했는데 아직 심사 쪽이에요(잠시 뒤 status로 봐요)" : "거뒀어요", ...describe(after)]);
    },
    async release(a: ToolArgs) {
      const s = await read(a);
      if (isResult(s)) return s;
      if (s.version.state !== "PENDING_DEVELOPER_RELEASE") return done(false, [`판 ${s.version.string}은 ${s.version.state}라 출시할 수 없어요(승인되어 출시 대기일 때만)`]);
      if (a.build && s.build?.number !== a.build) return done(false, [`출시할 판의 빌드는 ${s.build?.number}인데 말한 빌드는 ${a.build}예요`]);
      await port.release(s.version.id);
      const after = (await port.snapshot(cfg.app, s.platform, s.version.string, { appClip: !!cfg.appClip }))!;
      return done(after.version.state !== "PENDING_DEVELOPER_RELEASE", ["출시를 요청했어요", ...describe(after)]);
    },
  };
}
