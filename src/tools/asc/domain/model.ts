/** App Store Connect에서 읽은 것의 모양과 도구 설정(순수 값). ASC의 원래 이름(appStoreState, screenshotDisplayType)을 그대로 쓴다 */
import { hasOwnKey } from "../../../contracts/own";

export const PLATFORMS = { ios: "IOS", mac: "MAC_OS" } as const;
export type Platform = keyof typeof PLATFORMS;

/** 선언의 tools.asc */
export type AscSettings = {
  /** ASC 앱 id(숫자) */
  app: string;
  /** 판마다 문구가 있어야 하는 언어(ASC locale) */
  locales: readonly string[];
  /** 플랫폼마다 있어야 하는 스크린샷 묶음(screenshotDisplayType). 앱의 기본 언어에 있어야 하고, 다른 언어는 없으면 기본 언어 것이 보인다 */
  screenshots: Partial<Record<Platform, readonly string[]>>;
  /** App Clip이 있으면 기본 경험이 판에 붙어 있어야 한다 */
  appClip?: boolean;
};

export type Build = { id: string; number: string; marketing: string | null; state: string; expired: boolean };
export type Shot = { file: string; state: string; errors: readonly string[] };
export type VersionLocale = { locale: string; description: string; keywords: string; whatsNew: string; supportUrl: string; sets: Readonly<Record<string, readonly Shot[]>> };
export type Submission = { id: string; state: string; versionIds: readonly string[] };

/** 판 하나를 심사에 내기 위해 아는 사실 전부 */
export type Snapshot = {
  app: { id: string; primaryLocale: string };
  platform: Platform;
  version: { id: string; string: string; state: string; releaseType: string };
  /** 이 플랫폼에 먼저 출시한 판이 있나(있으면 새 기능 글이 있어야 한다) */
  released: boolean;
  build: Build | null;
  locales: readonly VersionLocale[];
  info: { locales: readonly { locale: string; name: string }[] };
  /** App Clip 기본 경험의 언어. 설정에서 끈 앱은 읽지 않는다(undefined), 붙은 것이 없으면 null */
  appClip?: { locales: readonly string[] } | null;
  submissions: readonly Submission[];
};

/** 고칠 수 있는(심사에 낼 수 있는) 판의 상태 */
export const EDITABLE = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"] as const;
/** 심사로 가는 중이거나 심사 중인 상태 */
export const IN_REVIEW = ["WAITING_FOR_REVIEW", "IN_REVIEW", "UNRESOLVED_ISSUES"] as const;
/** 먼저 출시한 판으로 보는 상태 */
export const RELEASED = ["READY_FOR_SALE", "REPLACED_WITH_NEW_VERSION", "REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE"] as const;

export function settingsProblems(s: unknown): string[] {
  const x = s as Partial<AscSettings> | null;
  if (!x || typeof x !== "object") return ["설정이 없어요({ app, locales, screenshots })"];
  const out: string[] = [];
  if (!/^\d+$/.test(x.app ?? "")) out.push("app은 ASC 앱 id(숫자)예요");
  if (!Array.isArray(x.locales) || !x.locales.length) out.push("locales가 비었어요");
  for (const k of Object.keys(x.screenshots ?? {})) if (!hasOwnKey(PLATFORMS, k)) out.push(`screenshots의 ${k}: 플랫폼은 ${Object.keys(PLATFORMS).join(", ")}`);
  return out;
}

export const isPlatform = (p: string | undefined): p is Platform => hasOwnKey(PLATFORMS, p);
