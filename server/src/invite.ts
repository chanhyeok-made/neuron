/**
 * 사람 초대(걸음 5b, 순수): 누가 어떤 역할로 초대할 수 있나와 초대 하나의 지금 상태를 사실에서 계산한다.
 * 상태(열림·받음·거둠·끝남)는 저장하지 않고 받은 때·거둔 때·끝나는 때와 지금 시각에서 낸다. 화면은 서버가 낸 것을 그리기만 한다.
 * @intent principle:code.server-judges@1 principle:data.facts-only@1 principle:code.pure-largest@1
 */
import { type Role, ROLES } from "./policy";

/** 초대가 열려 있는 날 수(만들 때 끝나는 때를 사실로 적는다) */
export const INVITE_DAYS = 7;

/**
 * 초대로 줄 수 있는 역할: 내 조직 역할보다 낮은 것만(주인은 관리·고치기·읽기, 관리는 고치기·읽기).
 * 주인 넘기기는 초대가 아니라 따로 정할 일이라 초대로는 주인을 주지 않는다. 조직의 서비스 열쇠는 주인과 같다
 */
export function invitable(role: Role | null, service: boolean): Role[] {
  const mine = service ? "owner" : role;
  if (mine !== "owner" && mine !== "admin") return [];
  return ROLES.slice(ROLES.indexOf(mine) + 1);
}

export type InviteFacts = { expires_at: Date | string; used_at: Date | string | null; revoked_at: Date | string | null };
export type InviteState = "open" | "used" | "revoked" | "expired";
/** 초대 하나의 지금 상태: 받았으면 받음, 거뒀으면 거둠, 끝나는 때가 지났으면 끝남, 아니면 열림 */
export function inviteState(f: InviteFacts, now: Date): InviteState {
  if (f.used_at) return "used";
  if (f.revoked_at) return "revoked";
  return new Date(f.expires_at).getTime() <= now.getTime() ? "expired" : "open";
}
