/** 심사에 내기 전 검사와 낸 뒤 확인(순수). 하나라도 틀리면 내지 않는다: 붙은 빌드가 인자와 같고 처리됐나, 언어마다 문구, 스크린샷, App Clip, 열린 제출 */
import { type AscSettings, EDITABLE, IN_REVIEW, type Snapshot } from "./model";

export type Problem = { code: string; say: string };
const p = (code: string, say: string): Problem => ({ code, say });

/** 붙은 빌드가 바라는 빌드인가 */
export function buildProblems(s: Snapshot, want: string): Problem[] {
  const b = s.build;
  if (!b) return [p("build.none", `판 ${s.version.string}에 붙은 빌드가 없어요(attach --build ${want})`)];
  const out: Problem[] = [];
  if (b.number !== want) out.push(p("build.other", `붙은 빌드는 ${b.number}인데 낼 빌드는 ${want}예요(attach --build ${want})`));
  if (b.state !== "VALID") out.push(p("build.processing", `빌드 ${b.number}가 아직 처리되지 않았어요(${b.state})`));
  if (b.expired) out.push(p("build.expired", `빌드 ${b.number}가 만료됐어요`));
  if (b.marketing && b.marketing !== s.version.string) out.push(p("build.marketing", `빌드 ${b.number}의 판은 ${b.marketing}인데 ASC 판은 ${s.version.string}이에요`));
  return out;
}

export function metadataProblems(s: Snapshot, cfg: AscSettings): Problem[] {
  const out: Problem[] = [];
  const byLocale = new Map(s.locales.map((l) => [l.locale, l]));
  for (const loc of cfg.locales) {
    const l = byLocale.get(loc);
    if (!l) { out.push(p("locale.missing", `${loc} 문구가 판에 없어요`)); continue; }
    if (!l.description.trim()) out.push(p("locale.description", `${loc} 설명이 비었어요`));
    if (!l.keywords.trim()) out.push(p("locale.keywords", `${loc} 키워드가 비었어요`));
    if (!l.supportUrl.trim()) out.push(p("locale.support", `${loc} 지원 주소가 비었어요`));
    if (s.released && !l.whatsNew.trim()) out.push(p("locale.whatsNew", `${loc} 새 기능 글이 비었어요`));
    if (!s.info.locales.some((i) => i.locale === loc && i.name.trim())) out.push(p("info.name", `${loc} 앱 이름이 없어요(앱 정보)`));
  }
  return out;
}

export function screenshotProblems(s: Snapshot, cfg: AscSettings): Problem[] {
  const out: Problem[] = [];
  const primary = s.locales.find((l) => l.locale === s.app.primaryLocale);
  for (const kind of cfg.screenshots[s.platform] ?? []) {
    const n = primary?.sets[kind]?.length ?? 0;
    if (n < 1 || n > 10) out.push(p("shots.count", `기본 언어 ${s.app.primaryLocale}의 ${kind} 스크린샷이 ${n}장이에요(1~10장)`));
  }
  for (const l of s.locales) for (const [kind, shots] of Object.entries(l.sets)) {
    if (shots.length > 10) out.push(p("shots.count", `${l.locale} ${kind} 스크린샷이 ${shots.length}장이에요(10장까지)`));
    for (const x of shots) if (x.state !== "COMPLETE") out.push(p("shots.state", `${l.locale} ${kind} ${x.file}: ${x.state}${x.errors.length ? ` (${x.errors.join("; ")})` : ""}`));
  }
  return out;
}

export function appClipProblems(s: Snapshot, cfg: AscSettings): Problem[] {
  if (!cfg.appClip || s.platform !== "ios") return [];
  if (!s.appClip) return [p("clip.none", "App Clip 기본 경험이 판에 없어요")];
  return cfg.locales.filter((l) => !s.appClip!.locales.includes(l)).map((l) => p("clip.locale", `App Clip 기본 경험에 ${l} 문구가 없어요`));
}

/** 이 판을 지금 낼 수 있나 */
export function stateProblems(s: Snapshot): Problem[] {
  const out: Problem[] = [];
  if (!(EDITABLE as readonly string[]).includes(s.version.state)) out.push(p("version.state", `판 ${s.version.string}은 ${s.version.state}라 낼 수 없어요`));
  for (const sub of s.submissions) if ((IN_REVIEW as readonly string[]).includes(sub.state)) out.push(p("submission.open", `이미 심사로 간 제출 ${sub.id}(${sub.state})가 있어요(withdraw로 거둬요)`));
  return out;
}

/** 제출 전 검사 전부 */
export const submitProblems = (s: Snapshot, cfg: AscSettings, build: string): Problem[] => [...stateProblems(s), ...buildProblems(s, build), ...metadataProblems(s, cfg), ...screenshotProblems(s, cfg), ...appClipProblems(s, cfg)];

/** 낸 뒤 되읽은 것이 바란 대로인가 */
export function submittedProblems(after: Snapshot, build: string): Problem[] {
  const out = buildProblems(after, build).filter((x) => x.code !== "build.processing");
  const sub = after.submissions.find((x) => x.versionIds.includes(after.version.id));
  if (!sub || !(IN_REVIEW as readonly string[]).includes(sub.state)) out.push(p("submit.state", `제출이 심사로 가지 않았어요(${sub?.state ?? "제출 없음"}, 판 ${after.version.state})`));
  return out;
}

/** 지금 상태 요약(사람이 읽는 줄) */
export function describe(s: Snapshot): string[] {
  const b = s.build ? `${s.build.number}(${s.build.state}${s.build.marketing ? `, 판 ${s.build.marketing}` : ""})` : "없음";
  const subs = s.submissions.filter((x) => x.versionIds.includes(s.version.id)).map((x) => `${x.id} ${x.state}`);
  return [
    `${s.platform} ${s.version.string}: ${s.version.state} · 출시 ${s.version.releaseType} · 빌드 ${b}`,
    `제출: ${subs.join(", ") || "없음"}`,
    `언어: ${s.locales.map((l) => `${l.locale}(${Object.entries(l.sets).map(([k, v]) => `${k} ${v.length}`).join(", ") || "스크린샷 없음"})`).join(" · ")}`,
  ];
}
