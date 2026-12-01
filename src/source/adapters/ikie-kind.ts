import type { BoxHome, ProposalBox, SourceConfig, SourceKind } from "../frame";
/**
 * ikie 원천의 선언 쪽(순수, SourceKind): 선언을 ikie 설정으로 풀고(비운 칸은 지금 값), ikie만 아는 주소·환경 변수·키 이름·믿을 값·제안함 모습·선언 올리기를 준다.
 * kind를 비운 선언은 ikie다(깔린 원천 표 src/our/sources.ts의 default): 이식한 저장소의 선언({ origin, docPath, rowsPath, header, keyEnv })은 그대로 ikie로 읽힌다.
 * 틀(setup/domain·modules·use-cases)은 이 값을 이름으로 부르지 않고 원천 종류 표(SourceKinds)로만 받는다(7b-2, 설계 9611e4f1)
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */

/** ikie 원천의 공개 주소와, 그 주소를 바꿔 받는 환경 변수(자리 창구가 127.0.0.1로 넣는다, ikie 작업 기록 훅도 같은 이름을 읽는다) */
export const IKIE_ORIGIN = "https://ikie.app";
export const IKIE_ORIGIN_ENV = "IKIE_ORIGIN";
/** ikie 원천 키가 든 환경 변수 이름: 모든 저장소가 같다 */
export const IKIE_KEY_ENV = "IKIE_AGENT_KEY";
/** 설정 키(새 프로젝트와 그 키를 만드는 키)가 든 환경 변수: 넘기는 쪽(자리 플러그인 등)이 원천 종류를 몰라도 되게 조직·서비스 이름 없는 이름(대화 bef04ad0377b7e3a89d6) */
export const SETUP_KEY_ENV = "DNA_SETUP_KEY";
// @until 2026-12-31 옛 이름 받기를 걷는다(contracts/source.ts formerSetupEnv와 함께)
export const FORMER_SETUP_KEY_ENV = "IKIE_SETUP_KEY";

/**
 * ikie 원천(HTTP): GET {origin}{docPath의 {id}}, 머리글 {header}: 비밀(keyEnv 환경 변수). 답은 { body, revision }.
 * rowsPath: 데이터베이스({id})의 행을 본문·판·칸 값과 함께 쪽으로 한 번에 읽는 길(있으면 행마다 요청하지 않는다).
 * dna가 limit·cursor를 붙이고, 답은 { rows: [{ id, title, body, revision, values, children? }], next? }
 */
export type IkieSourceConfig = SourceConfig & { readonly kind?: "ikie"; readonly docPath: string; readonly rowsPath?: string; readonly header: string };

/** ikie 원천의 지금 값: 선언에서 비운 칸은 이 값이다 */
export const IKIE_DEFAULTS = { origin: IKIE_ORIGIN, docPath: "/api/v1/agent/docs/{id}", rowsPath: "/api/v1/agent/docs/{id}/rows?body=true", header: "x-ikie-key", keyEnv: IKIE_KEY_ENV } as const;

/**
 * ikie의 문서 길(docPath)이 지금 값이면 쓰는 바뀌었나 묻는 길(원천 사본을 요청 하나로 확인한다, Source.stamps). 선언 칸이 아니다(선언과 init이 쓰는 글은 그대로):
 * 같은 문서 길을 쓰는 원천만 이 길을 낸다고 보고, 다른 길을 적은 원천은 짐작하지 않는다(조립 ikie-http). 2026-11-26 원천 쪽 대화 7ab51c502195db36d297
 */
export const IKIE_STAMPS_PATH = "/api/v1/agent/doc-revisions?stamp=1";

/** 선언에 적는 ikie 원천: 모든 칸이 고를 수 있고, 비우면 IKIE_DEFAULTS */
export type IkieSourceDecl = { kind?: "ikie"; origin?: string; originEnv?: string; docPath?: string; rowsPath?: string; header?: string; keyEnv?: string };

const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const FIELDS = ["origin", "originEnv", "docPath", "rowsPath", "header", "keyEnv"] as const;

function resolve(d: Readonly<Record<string, unknown>>): ReturnType<SourceKind["resolve"]> {
  const problems: string[] = [];
  for (const k of FIELDS) if (d[k] !== undefined && !isText(d[k])) problems.push(`intent.source.${k}는 비지 않은 글이에요`);
  if (isText(d.origin) && !/^https?:\/\//.test(d.origin)) problems.push(`intent.source.origin(${d.origin})은 http(s) 주소예요`);
  if (problems.length) return { ok: false, problems };
  const { kind: _kind, ...given } = d as IkieSourceDecl;
  // 선언이 rowsPath만 비우고 다른 칸을 모두 적었으면(옛 선언) 행 길을 지어 넣지 않는다: 그 원천이 행 길을 낸다고 짐작하지 않는다
  const legacy = d.docPath !== undefined && d.rowsPath === undefined;
  // 칸 차례는 IKIE_DEFAULTS 그대로(init이 새 선언에 그 차례로 적는다)
  const { rowsPath: _rows, ...rest } = IKIE_DEFAULTS;
  return { ok: true, source: { ...(legacy ? rest : IKIE_DEFAULTS), ...given } as IkieSourceConfig };
}

/**
 * 원천이 낸 새 길: 이 문서 길(docPath)을 쓰는 선언에 한 번에 읽는 길(rowsPath)을 더한다. 원천을 이름으로 알지 않고 선언의 길로만 맞춘다.
 * 2026-11-03 ikie가 원천 키로 데이터베이스의 행을 본문·판과 함께 쪽으로 읽는 길을 냈다(제보 ee662a5f)
 */
export const IKIE_UPGRADES = [{ docPath: "/api/v1/agent/docs/{id}", rowsPath: "/api/v1/agent/docs/{id}/rows?body=true" }] as const;
/** 선언 글에서 그 docPath 바로 뒤에 rowsPath를 더한다(이미 있거나 docPath가 없으면 그대로) */
export function withRowsPath(text: string, docPath: string, rowsPath: string): string {
  if (/\browsPath\s*:/.test(text)) return text;
  const lit = docPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(docPath:\\s*(["'])${lit}\\2)`), `$1, rowsPath: ${JSON.stringify(rowsPath)}`);
}

/**
 * ikie 줄: 집에 calendar(옛 칸)가 있으면 제안함은 그 ikie 캘린더 안의 항목이고 키 권한은 캘린더에 받는다(옛 꼴의 집, 주소·몸·답이 그대로).
 * 없으면 제안함은 집의 부분이다.
 * @until 2026-12-31 옛 꼴 집의 제안함을 부분으로 옮기면 calendar 칸과 이 가름, ikie 캘린더 제안함 어댑터(httpProposals)를 걷는다(설계 9611e4f1 "남은 강결합")
 */
const box = (h: BoxHome): ProposalBox => (h.calendar ? { ref: h.proposals, keyRef: h.calendar, part: false } : { ref: h.proposals, keyRef: h.proposals, part: true });

/**
 * 데이터로 받은 선언에서 밖의 걸음이 비밀을 들고 갈 곳(lattice·조정 전화 대화 6b030d757eaf28ccc22b 차례 16): 주소·키 env 이름은 ikie 것만,
 * 원천 위 길(docPath 등)은 "/"로 시작하고 "//"가 아니어야(다른 호스트로 못 가게)
 */
function trustProblems(s: Readonly<Record<string, unknown>>, at: string): string[] {
  const out: string[] = [];
  const bare = (v: unknown) => (typeof v === "string" ? v.replace(/\/+$/, "") : v);
  const only = (k: string, ok: readonly string[]) => { const v = s[k]; if (v !== undefined && !ok.includes(bare(v) as string)) out.push(`${at}.${k}(${String(v)})는 데이터로 받은 선언에서 바꿀 수 없어요(받는 값: ${ok.join("·")})`); };
  const path = (k: string) => { const v = s[k]; if (v !== undefined && (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//"))) out.push(`${at}.${k}(${String(v)})는 "/"로 시작하는 원천 위 길이어야 해요("//"는 안 돼요)`); };
  only("origin", [IKIE_ORIGIN]);
  only("originEnv", [IKIE_ORIGIN_ENV]);
  only("keyEnv", [IKIE_KEY_ENV]);
  path("docPath");
  path("rowsPath");
  return out;
}

export const IKIE_KIND: SourceKind = {
  label: "ikie",
  resolve,
  // 선언마다 적지 않아도 ikie 주소면 IKIE_ORIGIN으로 바꿔 받는다(자리가 창구로 돌린다, 대화 6b030d757eaf28ccc22b 2026-11-13)
  originEnvOf: (s) => s.originEnv ?? (s.origin.replace(/\/+$/, "") === IKIE_ORIGIN ? IKIE_ORIGIN_ENV : null),
  trustProblems,
  box,
  key: { name: (project) => `ikie-key-${project}`, setupEnv: SETUP_KEY_ENV, formerSetupEnv: FORMER_SETUP_KEY_ENV },
  // 작업 문서는 ikie 도구(create_doc·edit_doc)로 쓴다: 그 역할 이름(조직 값 tools의 ikie 줄)
  workTool: "ikie",
  upgrade: (s) => {
    const u = IKIE_UPGRADES.find((x) => x.docPath === s.docPath);
    return u && !s.rowsPath ? { what: "선언의 원천에 한 번에 읽는 길(rowsPath)", edit: (t) => withRowsPath(t, u.docPath, u.rowsPath) } : null;
  },
};
