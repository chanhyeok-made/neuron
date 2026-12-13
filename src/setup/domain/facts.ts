import type { ExecutionPlace } from "../../contracts/session-config";
import type { HookSuppliers } from "../../contracts/hook-suppliers";
/** 모듈이 wants로 말한 바깥 사실: 쓰임새가 포트로 모아 넘긴다(모듈은 읽지 않는다). 어느 모듈의 것인지 모른다 */
import type { Harness } from "../../contracts/harness";
import type { ToolSpec } from "../../contracts/tool";
import type { KeyView } from "./source-schema";

/** 원천 읽기의 모양: 정본은 원천 계약(contracts/source)이고, 세우기는 옛 이름으로 받는다 */
import type { DocField, DocRow, DocValue, ReadCause, SourceDoc } from "../../contracts/source";
export type { ReadCause, SourceDoc, DocField as SourceField, DocValue as SourceValue, DocRow as SourceRow };

export type ExecutionBinding = { directory: string; place: string; cli: string } & ({ version?: 1 } | { version: 2; stateDirectory: string; places: readonly ExecutionPlace[] });

export type Facts = {
  hookExecution?: ExecutionBinding;
  hookSuppliers?: HookSuppliers;
  /** 넘긴 자리가 시작 때 neuron에서 받은 도구 훅 항목과 승인 기록(종류 hook·hook-approval, 걸음 6c 그림자 표), 못 받았으면 그 까닭(missed). 받으려 하지 않았으면 없다 */
  toolHookItems?: readonly { id: string; kind: string; body: unknown }[] | { missed: string };
  /** 원천에서 방금 읽은 문서(id마다). 못 읽었으면 없다 */
  docs: Readonly<Record<string, SourceDoc>>;
  /** 원천을 읽지 못한 까닭(문서 id마다). 키가 없어 읽지 못한 것도 여기 있다(missing) */
  docErrors: Readonly<Record<string, string>>;
  /** 못 읽은 까닭의 종류: missing은 키가 없음(모으기가 가름), auth·network는 원천 어댑터가 가른 것. 없으면 모른다(키 실패로 본다) */
  docCauses?: Readonly<Record<string, ReadCause>>;
  /** 못 읽어도 되는 문서(모듈이 wants.docs.spare로 밝힌 것, 꾸러미 사본이 대신한다) */
  spare?: readonly string[];
  /** 세션이 고른 하네스(세션 설정, 6층): 있으면 그 하네스를 섬기는 어댑터만 세운다. 없으면(저장소 apply·check) 아는 어댑터 모두 */
  harness?: Harness;
  /** 세션 폴더가 이 자리 위에 있으면 자리에서 세션 폴더까지의 상대 경로(예: "..", 세션 설정 6층이 준다). 없으면 세션 폴더가 곧 자리이거나 모른다(저장소 apply·check) */
  above?: string;
  /** 저장소 파일(경로 → 글, 없으면 null) */
  files: Readonly<Record<string, string | null>>;
  /** 고른 하네스가 세션을 열 때 늘 읽는 지시 파일(조립이 어댑터에서 채운다, 모듈은 하네스를 모른다) */
  instructions?: readonly string[];
  /** 저장소 폴더 아래 파일 경로(wants.dirs마다) */
  listed?: Readonly<Record<string, readonly string[]>>;
  /** dna 꾸러미에 함께 실린 파일(꾸러미 루트 기준 경로 → 글, 없으면 null): dna가 주인인 전역 문서의 사본처럼 키 없이도 쓰는 것 */
  bundled?: Readonly<Record<string, string | null>>;
  /** dna 꾸러미 폴더 아래 파일 경로(wants.bundledDirs마다, 꾸러미 루트 기준). 그 파일의 글은 bundled에 함께 있다 */
  bundledListed?: Readonly<Record<string, readonly string[]>>;
  /** 바깥 파일(주소 → 글, 받지 못했으면 null) */
  remote: Readonly<Record<string, string | null>>;
  /** 비밀 환경 변수가 있나(값은 모른다) */
  secrets: Readonly<Record<string, boolean>>;
  /** dna에 있는 플랫폼 도구(조립 지점이 넘긴 값) */
  tools: readonly ToolSpec[];
  /** 원천 키가 끝나기까지 남은 날(키 비밀 이름마다, 끝나지 않으면 null). 키를 읽지 못했거나 비밀이 없으면 없다 */
  keys?: Readonly<Record<string, number | null>>;
  /** 주인인 원천 문서를 이 키로 고칠 수 있나(문서 id마다). 원천이 알려 주지 않으면 없다 */
  writable?: Readonly<Record<string, boolean>>;
  /** 주인인 원천 문서가 있는 공간 id(문서 id마다). 원천이 알려 주지 않으면 없다 */
  spaces?: Readonly<Record<string, string>>;
  /** 놓인 공간만 읽은 문서(wants.docs.placed)의 공간 id(문서 id마다). 주인인 원천의 공간(spaces)과 따로 둔다: 그쪽은 원천이 제품 공간 밖에 있나를 본다. 원천이 알려 주지 않으면 없다 */
  placed?: Readonly<Record<string, string>>;
  /** 원천 키가 문서를 쓰는 단 하나의 공간(키 비밀 이름마다). 없거나 여럿이거나 원천이 알려 주지 않으면 없다 */
  keySpaces?: Readonly<Record<string, string>>;
  /** 원천 키 자신의 모습(키 비밀 이름마다, SourceAccess.whoami): 저장소 키 모양과 견준다. 원천이 알려 주지 않으면 없다 */
  keyViews?: Readonly<Record<string, KeyView>>;
  /** 원천이 키 자신을 답했는데 어댑터가 읽지 못한 까닭(키 비밀 이름마다, 모르는 권한 값 등): 짐작하지 않고 check가 막는다 */
  keyErrors?: Readonly<Record<string, string>>;
  /** 이 저장소의 다른 GitHub 워크플로 이름(새 판 받기가 그 실행이 끝날 때 깨어나 초록인 새 판 PR을 합친다). GitHub CI를 켜지 않았으면 없다 */
  workflows?: readonly string[];
  /** 자리에 package.json이 있나(Node 자리). 없으면 CI가 npm ci 없이 실행기만으로 돈다(도식 8b). 모르면 있는 것으로 본다 */
  packageJson?: boolean;
};

/**
 * 원천 읽기의 문(순수, 설계 문서 9c9ab32c, 2026-11-09 결정: 설정 값의 문제이니 앞단에서 걸려야 한다): 원천을 읽는 명령은 원천을 다 읽었거나 실패하거나 둘뿐이다.
 * 네트워크로 못 읽은 문서만 옛 글로 견디고(알리기만), 키가 없거나(missing) 막혔거나(auth) 까닭을 모르면 그 목록을 돌려준다: 쓰임새는 모듈을 돌리기 전에 실패한다.
 * 그래서 모듈은 "원천을 읽었다(네트워크만 옛 글)"는 전제 위에서만 돈다(키 실패를 모듈마다 할 것으로 바꾸지 않는다, rule:dna.key-no-fallback)
 * @intent principle:data.fail-loudly@1
 */
export function unreadable(f: Pick<Facts, "docErrors" | "docCauses" | "spare">): string[] {
  return unreadableIds(f).map((id) => `원천 ${id}: ${f.docErrors[id]}`);
}
/** unreadable과 같은 가름의 문서 id: prepare가 그 문서를 원한 모듈만 빼고 세운다(설계 문서 a620e34a) */
export function unreadableIds(f: Pick<Facts, "docErrors" | "docCauses" | "spare">): string[] {
  return Object.keys(f.docErrors).filter((id) => f.docCauses?.[id] !== "network" && !f.spare?.includes(id));
}

/**
 * 이 프로젝트의 제품 공간(순수, 한 곳): 선언이 말하면 그것(intent.space), 없으면(저장소 없이 선 자리 등) .dna(intent.home)가 놓인 공간, 그것도 모르면 원천 키가 가리키는 공간. 모르면 undefined.
 * 키 모양 검사(check·project-key check)·지시 글의 "내 문서를 둘 곳"·키 몸(project-key)이 같은 판단을 쓴다 @intent principle:code.same-check@1
 * 2026-11-22: 키 몸은 .dna의 공간을 쓰는데 검사는 키가 쓰는 공간 하나로만 찾아, 선언한 권한으로 문서 쓰는 공간이 둘이 된 조정 키에서 "제품 공간을 몰라요"로 멈췄다(전화 대화 962b7670eada60672068 차례 37)
 */
export function productSpaceOf(intent: { space?: string; home?: string; source: { keyEnv?: string } } | undefined, f: Pick<Facts, "keySpaces" | "placed">): string | undefined {
  const k = intent?.source.keyEnv;
  return intent ? intent.space ?? (intent.home ? f.placed?.[intent.home] : undefined) ?? (k ? f.keySpaces?.[k] : undefined) : undefined;
}
