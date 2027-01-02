/**
 * 원천의 계약(순수, 모양만): neuron은 원천에 둘 부분과 부분마다 데이터 스키마, 그리고 그것을 읽고 쓰는 포트만 안다.
 * Source는 문서 하나·행 하나를 읽고 쓰는 포트이고, SourceStore는 그 위에서 프로젝트 하나에 붙은 부분을 다루는 포트다.
 * 어디에 어떻게 두는지(문서 원천의 공간·문서·데이터베이스, 다른 DB의 표)는 어댑터 몫이고, 어댑터 설정은 neuron이 속을 모르는 값으로 받는다.
 * 2026-11-09 지적: 원천 키도 문서 원천에 강하게 묶여 있다. 이 계약으로 떼어 두면 나중에 다른 저장(예: MySQL)으로 옮길 수 있다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 principle:data.fixed-ids@1
 */

/** 원천의 부분: 규칙·제품 원칙·스펙·맥락·안내는 의도(행 하나가 의도 하나), 메모리는 사실, 허락은 에이전트 권한 규칙, 금고는 쓸 금고 이름(행 하나가 금고 하나, 사본 이름이 금고 이름)(구성도 문서 14df4ee6 8절), 분류 표는 선반 배움의 적용 조건 낱말(contracts/vocab) */
export const PART_IDS = ["rules", "principles", "spec", "context", "guide", "memory", "worklog", "permissions", "vault", "products", "changelog", "vocab"] as const;
export type PartId = (typeof PART_IDS)[number];
/**
 * 원천에서 찾은 부분 하나(프로젝트 DB의 행 하나): 무슨 부분이고(part) 어디 있나(ref), 사본 이름(topic: 프로젝트 안에서 겹치지 않는 이름, 예: rules·series), 사람이 보는 이름(name: 제목, 뜻 없음).
 * 부분의 종류와 사본 이름은 칸 값이라 제목을 고쳐도 흔들리지 않는다(설계 문서 119070d6)
 */
export type FoundPart = {
  part: PartId; ref: PartRef; topic: string; name: string;
  /** 작업 기록 부분만: 작업 캘린더의 할 일 줄을 쓰나(비면 neuron 기본값, worklog.tasks의 정본) */ tasks?: boolean;
  /**
   * 뺀 까닭(비면 빼지 않았다): 필수 부분을 이 프로젝트에서만 뺀 예외와 그 까닭·허락 글. 행은 남기고 칸에 적어 원천에서 보이게 둔다(조용히 지우지 않는다).
   * 뺄 수 있는 부분은 WAIVABLE_PARTS뿐이다(2026-11-17 조정 허락, 전화 대화 e3644830e1f9efd4d5f3 차례 21)
   */
  waived?: string;
};
/**
 * 프로젝트마다 뺄 수 있는 필수 부분: 작업 기록 하나. 도구를 꽂지 않는 가둔(sealed) 자리는 작업 기록 도구를 받을 수 없다(intern-pi-haiku, 2026-11-17).
 * 필수 부분의 규칙(REQUIRED_PARTS)은 그대로이고, 빼는 것은 프로젝트 하나씩 까닭과 허락을 적어서만이다
 */
export const WAIVABLE_PARTS: readonly PartId[] = ["worklog"];

/** 프로젝트 DB에서 읽은 것: 부분들, 그리고 종류·사본 이름이 빈 자리(loose) */
export type ProjectParts = { parts: readonly FoundPart[]; loose: readonly PartRef[] };

export type FieldType = "text" | "number" | "select" | "relation" | "url" | "date" | "created_time";
/**
 * 칸 하나. to: 관계가 가리키는 곳(self는 같은 부분, 부분 id는 그 프로젝트의 다른 부분, 없으면 대상을 정하지 않는다). optional: 쓸 때 더하는 칸이라 없어도 된다(값을 넣을 때 필수는 required).
 * seed: 없어도 되지만 부분을 처음 만들 때 둔다(고칠 때 바로 쓰는 칸)
 */
/**
 * 데이터베이스의 행 하나가 무엇인가(칸을 처음 둘 때 원천에 알린다): doc 아래 문서, intent 의도, memory 메모리 한 줄, 그 밖은 행 종류(row 일반 행·change 바뀐 기록·product 제품·permission 허락·project 프로젝트·skill 스킬).
 * 행마다 따로 짓는 원천(neuron)은 이것으로 새 행의 종류를 고르고, 문서가 곧 행인 원천은 모른 체한다. 주지 않으면 원천이 제 기본을 쓴다
 */
export type RowsAre = "doc" | "intent" | "memory" | "row" | "change" | "product" | "permission" | "project" | "skill";
export type FieldDef = { name: string; type: FieldType; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: readonly string[]; to?: "self" | PartId; optional?: true; seed?: true };
/** 부분을 처음 만들 때 두는 칸: 있어야 하는 칸과 seed */
export const seedFields = (schema: PartSchema): readonly FieldDef[] => schema.fields.filter((f) => !f.optional || f.seed);
/** 부분 하나의 스키마 */
/** 부분의 모양: 칸과 행 하나가 무엇인가(rows, 칸을 처음 둘 때 원천에 알린다) */
export type PartSchema = { part: PartId; fields: readonly FieldDef[]; rows: RowsAre };

/** 원천이 알려 준 칸(읽은 것) */
export type SeenField = { name: string; type: string; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: readonly string[] };
/** 행 하나: 칸 이름 → 값(선택은 선택지 이름, 관계는 가리킨 행 id들) */
export type SourceRow = { id: string; title: string; body: string; values: Readonly<Record<string, unknown>>; revision?: number };
/** 어댑터만 아는 부분의 자리(문서 원천이면 데이터베이스 문서 id). neuron은 받아 두고 돌려줄 뿐이다 */
export type PartRef = string;
/**
 * 원천 자리 id의 모양(한 곳): 선언에 적는 원천 자리(허락·제품 표·메모리·루틴 방법 문서)를 들어오는 경계에서 한 번 거른다.
 * 원천 종류마다 id를 짓는 법이 달라(문서 원천·파일은 uuid, Notion은 32자 hex) 틀은 한 종류의 모양을 묻지 않고, 글자·숫자·-·_로 된 16~128자만 받는다:
 * 주소·이름·빈 글, 그리고 행의 짧은 이름(id 앞 8자)을 옮겨 적은 것은 id가 아니라 막는다. 그래서 원천 종류는 16자 이상이고 앞 8자가 겹치지 않는 id를 짓는다
 * @intent principle:code.checked-at-boundary@1 principle:meta.one-source@3 rule:neuron.abstract-first@1
 */
export const isSourceRef = (x: unknown): x is PartRef => typeof x === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(x);

/**
 * 명령에 준 말이 틀린 까닭(원천·열쇠 문제가 아니라 부른 쪽이 고쳐 다시 부르면 되는 것): 꼴이 틀림 · 꼭 줄 칸이 빠짐 · 글자 상한 넘김 · 없는 선반 이름 · 없는(또는 여럿에 맞는) 행 id · 분류 표에 없는 태그.
 * 이 까닭이 있으면 "다른 권한으로 하지 말라"는 말을 붙이지 않고, 재기에는 이 이름만 싣는다(준 글은 싣지 않는다)
 */
export const SLIPS = ["usage", "missing", "too-long", "unknown-name", "unknown-row", "unknown-tag"] as const;
export type Slip = (typeof SLIPS)[number];

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string; slip?: Slip };

/** 원천을 못 읽은 까닭: missing 키가 없음, auth 키가 막힘, network 닿지 못함 */
export type ReadCause = "missing" | "auth" | "network";
/**
 * 원천을 못 읽은 것. cause는 원천 어댑터가 가른다: auth(키·인증: 401·403, 키 만료), network(시간 넘김·5xx·연결 끊김, 키는 문제없음).
 * 모르면 없다: 쓰는 쪽은 키 실패로 본다(옛 글로 돌아가지 않는다, rule:neuron.key-no-fallback)
 */
export type ReadFailure = { error: string; cause?: ReadCause };
/** 읽은 문서의 데이터베이스 칸 하나(어느 모듈의 것인지 모른다) */
export type DocField = { name: string; type: "text" | "number" | "select" | "relation" | "url" | "checkbox" | "date" | "multi_select" | "created_time"; required: boolean; unique: boolean; noDecrease: boolean; /** 선택지 이름(선택 칸만) */ options?: readonly string[] };
/**
 * 읽은 행의 칸 값(칸 이름 → 값): 선택은 선택지 이름, 관계는 가리킨 행(제목과 그 행의 글·숫자·선택 값, 한 겹).
 * 가리킨 행을 읽지 못했으면 values가 비고 unread에 까닭이 있다(키가 그 문서를 못 봄과 원천이 늦음을 가른다: 빈 값을 없는 관계로 읽지 않게)
 */
export type DocValue = string | number | readonly { id: string; title: string; values: Readonly<Record<string, string | number>>; unread?: { error: string; cause?: ReadCause } }[];
/** 읽은 문서의 행 하나(판까지). retired: 원천이 행을 지우지 않고 걷어 둔 것(안 씀, 읽는 쪽이 살아 있는 행으로 세지 않는다) */
export type DocRow = { id: string; title: string; body: string; revision: number; values: Readonly<Record<string, DocValue>>; retired?: true };
/**
 * 걷은 항목인가(neuron 항목 몸의 state): 지우는 길은 없고 걷기는 행을 남기고 상태만 바꾼다(principle:data.no-loss). 판정은 여기 하나에서(원천 어댑터의 행 풀이·owner-marks)
 * @intent principle:code.one-implementation@1
 */
export const isRetired = (body: unknown): boolean => !!body && typeof body === "object" && (body as { state?: unknown }).state === "retired";
/** 원천 문서 하나: 글과 판, 데이터베이스면 칸과 행(하위 페이지, 만든 차례) */
/** children: 하위 페이지 id(데이터베이스면 행 id, 칸만 읽을 때도 준다), parent: 위 문서 id(맨 위면 null, 원천이 알려 주지 않으면 없음)(.dna 자리 검사) */
/** row: 이 문서가 위 데이터베이스의 행이면 그 칸 값(관계는 빼고). 위 문서를 읽지 못하는 키도 제 행 값은 본다(남의 프로젝트 부분의 종류, rules) */
/** pages: 데이터베이스의 하위 페이지 가운데 그 데이터베이스의 행이 아니라 rows에 넣지 않은 것의 수(없으면 0). 행이 0개일 때 "비었다"와 "행 아닌 것만 있다"를 가른다(rules) */
export type SourceDoc = { revision: number; body: string; title?: string; fields?: readonly DocField[]; rows?: readonly DocRow[]; pages?: number; children?: readonly string[]; parent?: string | null; row?: Readonly<Record<string, string | number>> };
/** 더할 행 하나 */
export type NewRow = { title: string; body?: string; values?: Readonly<Record<string, unknown>> };

/**
 * 바뀌었나 물은 답 하나(Source.stamps): 표(뜻 없는 글, 데이터베이스가 아니면 null). 원천이 같은 답에 실어 주면 이 키로 고칠 수 있나(writable)·있는 공간(space, 없으면 null)도:
 * 뜻은 키 정보(SourceKeyInfo.writable·space)와 같고, 없으면 부르는 쪽이 키 정보로 묻는다(다시 띄울 때 문서마다 묻던 것을 표 묻기 한 번에, 2026-11-26 대화 56be89deb4e207daa3f5)
 */
export type DocStamp = { stamp: string | null; writable?: boolean; space?: string | null };
/**
 * 원천 포트(종류를 모른다): 문서 하나를 읽고, 데이터베이스에 행·칸·문서를 더하고, 행의 값·글을 바꾼다. ref·row는 어댑터가 준 자리(문서 원천이면 문서 id)다.
 * 원천 종류(문서 원천·Notion·SQL·파일)마다 어댑터 하나가 이것을 구현하고, 조립 지점이 선언의 종류로 고른다. 좁은 이름(DocSource·SourceWrites)은 이것의 보기다.
 * 쓰기는 다시 보내지 않는다(두 번 쓰일 수 있다): 실패하면 부른 쪽이 쓰려던 것을 그대로 보여 준다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
export interface Source {
  /** rows: false면 데이터베이스의 칸만 읽고 행은 읽지 않는다(행이 많은 함의 모양만 볼 때). fresh: 앞서 읽은 것(사본·캐시)이 있어도 지금 원천에서 읽는다 */
  read(ref: PartRef, opts?: { rows?: boolean; fresh?: boolean }): Promise<({ ok: true } & SourceDoc) | ({ ok: false } & ReadFailure)>;
  /**
   * 문서들이 바뀌었나를 한 번에 묻는다(원천이 알려 주면): ref마다 표(뜻 없는 글). 표가 앞과 같으면 그 문서를 read로 읽은 답(칸·행·관계가 가리킨 행까지)도 같다.
   * 표를 줄 수 없는 문서는 null, 못 읽는 문서는 답에서 빠진다. 묻지 못하면 undefined. 부르는 쪽은 같을 때만 앞 답을 쓰고 나머지는 다시 읽는다(사본 층, 2026-11-26 대화 7ab51c502195db36d297)
   */
  stamps?(refs: readonly PartRef[]): Promise<ReadonlyMap<PartRef, DocStamp> | undefined>;
  /** 데이터베이스의 행(데이터베이스가 아니면 실패) */
  rows(ref: PartRef): Promise<Result<{ rows: readonly SourceRow[] }>>;
  /**
   * 데이터베이스에 행 하나를 더한다(메모리 한 줄, 제안 하나, 의도 하나, 바뀐 기록 한 줄).
   * appendOnly: 부르는 쪽이 그 데이터베이스에 넣기만 할 수 있다(남의 제안함): 어댑터는 넣기 권한만 드는 길로 보낸다
   */
  add(ref: PartRef, row: NewRow, opts?: { appendOnly?: boolean }): Promise<Result<{ id: string }>>;
  /** 있는 행 하나의 칸 값만 바꾼다(보낸 칸만, 나머지는 그대로. 선택은 선택지 이름, 관계는 가리킨 행 id들) */
  set(row: string, values: Readonly<Record<string, unknown>>): Promise<Result<object>>;
  /** 행(문서)의 제목·글을 바꾼다. revision은 읽은 판: 그사이 바뀌었으면 쓰지 않는다 */
  setText(row: string, t: { title?: string; body?: string; revision: number }): Promise<Result<object>>;
  /** 행(문서) 본문 끝에 글을 덧붙인다(앞 글은 그대로) */
  append(row: string, text: string): Promise<Result<object>>;
  /** 데이터베이스에 칸을 더한다(부르는 쪽이 빠진 칸만 준다) */
  addFields(ref: PartRef, fields: readonly FieldDef[]): Promise<Result<object>>;
  /** parent 아래 새 문서 하나(칸은 addFields로 더하면 데이터베이스가 된다) */
  addDoc(parent: PartRef, title: string, body: string): Promise<Result<{ id: string }>>;
}

/**
 * 원천 포트. 프로젝트 하나에 붙은 원천을 다룬다. 프로젝트는 고유 id 하나(프로젝트 DB의 자리)로 가리키고, 어댑터 설정이 그 id를 안다.
 * 프로젝트 DB: 행 하나가 부분 하나이고, 행마다 종류(part)와 사본 이름(topic)을 칸으로 둔다. 프로젝트는 곧 이 행들이다(구성도 14df4ee6 8절)
 */
export interface SourceStore extends Pick<Source, "rows" | "set"> {
  /** 그 부분을 프로젝트 DB의 행으로, 스키마대로 만든다(관계 칸까지). name은 사람이 보는 프로젝트 이름, topic은 사본 이름(프로젝트 안에서 겹치지 않는다) */
  provision(schema: PartSchema, name: string, topic: string): Promise<Result<{ ref: PartRef }>>;
  /** 부분의 칸(모양 보기): 있나·같나를 잰다 */
  fields(ref: PartRef): Promise<Result<{ fields: readonly SeenField[] }>>;
  /** 빠진 칸과 있는 칸의 빠진 선택지만 더한다(있는 것은 그대로, 여러 번 돌려도 같다). added는 칸을 더하거나 선택지를 더한 칸 이름 */
  addFields(ref: PartRef, fields: readonly FieldDef[], rows?: RowsAre): Promise<Result<{ added: readonly string[] }>>;
  /** 행 하나를 더한다(메모리 한 줄, 제안 하나) */
  add(ref: PartRef, row: NewRow): Promise<Result<{ id: string }>>;
  /** 프로젝트 DB의 행들. loose: 프로젝트 DB 안에 있는데 종류나 사본 이름이 비어 부분으로 읽지 못한 자리(claim으로 적는다) */
  parts(): Promise<Result<ProjectParts>>;
  /** 프로젝트 DB 안의 자리에 종류와 사본 이름을 적는다(있는 데이터베이스를 부분으로 삼을 때, 여러 번 돌려도 같다) */
  claim(ref: PartRef, part: PartId, topic: string): Promise<Result<object>>;
  /** 작업 기록 부분(프로젝트 DB의 행 ref)에 할 일 줄을 쓰는지 적는다(parts가 tasks로 돌려준다). 여러 번 돌려도 같다 */
  setTasks(ref: PartRef, tasks: boolean): Promise<Result<object>>;
  /** 부분(프로젝트 DB의 행 ref)을 이 프로젝트에서 뺀 까닭을 적는다(null이면 지워 되살린다, parts가 waived로 돌려준다). 여러 번 돌려도 같다 */
  setWaived(ref: PartRef, why: string | null): Promise<Result<object>>;
}

/** 원천 공간(프로젝트의 정체): id가 정본, 이름은 원천에서 보이는 이름(선언의 project.name과 다를 수 있다) */
export type SourceSpace = { id: string; name?: string };

/**
 * 키가 한 자리에 할 수 있는 것: 읽기, 쓰기(고치기까지), 더하기(넣기·제안처럼 읽지 않고 새 행만), 덧붙이기(tail: 글 끝에 더하기만, 읽지도 고치지도 않는다, SourceStore.append).
 * 하나가 다른 것을 품지 않는다(품는 것은 어댑터가 펼쳐 적는다)
 */
export type Can = "read" | "write" | "add" | "tail";
/**
 * 키가 받은 권한 하나: 자리(ref, 어댑터의 id. "*"는 모든 자리), 사람이 보는 이름, 할 수 있는 것.
 * part: 쓰기가 그 자리의 일부만 덮는다(예: 항목만 쓰고 글은 못 쓴다). 쓰기로 세지만 바라는 쓰기를 채우지 않는다.
 * doc: 문서 하나에만 걸린 권한(자리 전체가 아니라). 남의 프로젝트 문서를 하나씩 받는 읽기 키가 받은 문서를 가를 때 본다
 */
export type Grant = { ref: string; name?: string; can: readonly Can[]; part?: true; doc?: true };
/** 키 자신이 본 모습(원천 종류를 모른다): 이름, 키가 가리키는 제품 공간(home, 없거나 고를 수 없으면 없음), 받은 권한들 */
export type KeyView = { name?: string; home?: SourceSpace; grants: readonly Grant[] };
/**
 * 키 자신을 묻는 포트: 원천이 답하지 않으면 undefined(짐작하지 않는다).
 * 답했는데 어댑터가 모르는 권한 값이 있으면 버리지 않고 실패(ok false)로 알린다: 모르는 값을 빼면 판정이 조용히 바뀐다
 */
export interface SourceAccess {
  whoami(): Promise<Result<{ key: KeyView }> | undefined>;
}

/**
 * 키가 가져야 할 권한 하나(원천 종류를 모른다): 자리(ref), neuron 부분 이름(사람이 읽는 이름), 꼭 할 수 있어야 하는 것(can),
 * 있어도 넘치지 않는 것(may: 쓰기를 넘친다고 알리지 않는다), wide: 모든 자리 권한("*")으로도 채워진다, doc: 자리 전체가 아니라 문서 하나(Grant.doc와 같은 뜻),
 * within: 문서 하나가 놓인 자리(공간) id. 그 자리 전체의 권한으로도 채워진다(키 모양 검사만 본다, 키 몸은 문서 하나로 받는다).
 * space: 자리가 공간이다(없으면 캘린더 같은 자리, 키 몸에서 원천이 자리를 가르는 데 쓴다). part: 쓰기가 자리의 일부만이다(items 항목만 쓰고 글은 읽기, docs 글만 쓰고 항목은 없음).
 * part를 바라면 일부만 쓰는 권한(Grant.part)도 그 쓰기를 채운다.
 * scope: 자리 하나가 아니라 키 몫이다(ref는 사람이 읽는 말뿐). new는 새 공간 만들기(can·part가 만든 공간에 줄 상한), made는 같은 주인의 다른 키가 만든 공간 전부 읽기.
 * 키 모습(KeyView)에는 이 둘이 없어 키 모양 검사는 견주지 않는다(몸에만 싣는다)
 */
export type KeyWant = { ref: string; name: string; can: readonly Can[]; may?: readonly Can[]; wide?: true; doc?: true; within?: string; space?: true; part?: "items" | "docs"; scope?: "new" | "made" };
/** 새 키 하나의 권한(neuron 말): 새 집(home, 키가 만들 제품 공간)에서 할 것과 그 밖의 자리마다 바라는 것 */
export type KeyGrants = { home: readonly Can[]; wants: readonly KeyWant[] };
/** 새 키 주문: 이름, 새 집 이름, 산 날수와 권한 */
export type KeyOrder = KeyGrants & { name: string; homeName: string; days: number };
/** 원천의 공간 하나(이름까지) */
export type NamedSpace = { id: string; name: string };

/**
 * 세우는 키(설정 키·프로젝트 키)가 서 있는 모습(원천 종류를 모른다, SourceAdmin.standing):
 * work: 작업 기록의 할 일 줄을 둘 수 있는 자리(키가 온전히 쓰는 것, 고를 수 있게 이름까지), wide: 자리를 이름 대지 않는 넓은 쓰기의 이름(그 안을 고를 수 없어 까닭으로만),
 * home: 키의 집(제품 공간). made 이 키가 이미 만든 것, can 아직 없을 때 만들 수 있나, writable 사람이 만들어 이 키에 쓰기를 준 것,
 * adds: 키가 더하기(넣기·제안)를 할 수 있는 자리, expiresAt: 키가 끝나는 때(ms, 없으면 끝나지 않는다),
 * mint: 이 키로 새 키를 만들 수 있으면 주문이 이 키 안에 드나(빠진 것, 사람이 읽는 말)와 고칠 곳(사람이 키 권한을 켜는 자리). 키 자신의 권한을 읽지 못하면 없다.
 * guide: 사람이 원천의 화면에서 할 일(원천마다 다르다): renew 끝나 가는 키를 늘려 다시 받는 법, newKey 이 저장소 몫의 키(작업 기록 쓰기·집 만들기)를 만드는 법
 */
export type AdminView = {
  work: readonly NamedSpace[];
  wide: readonly string[];
  home: { made: NamedSpace | null; can: boolean; writable?: readonly NamedSpace[] };
  adds: readonly string[];
  expiresAt?: number;
  mint?: { gaps(g: KeyGrants): string[]; fix: string };
  guide: { renew: string; newKey: string };
};
/**
 * 원천을 처음 세우는 포트(원천 종류를 모른다): 키가 서 있는 모습, 집(제품 공간) 만들기, 집 맨 위에 문서 하나, 새 키 만들기.
 * 원천마다 되는 것만 둔다: 집을 API로 못 만드는 원천은 makeHome이 없고, 키를 못 만드는 원천은 mintKey가 없다(부르는 쪽이 사람 손으로 할 것을 알린다)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 rule:neuron.one-click@1
 */
export interface SourceAdmin {
  standing(): Promise<Result<{ view: AdminView }>>;
  makeHome?(name: string): Promise<Result<{ id: string }>>;
  /** 집 맨 위(부모 없이)에 문서 하나 */
  addTop(home: string, title: string, body: string): Promise<Result<{ id: string }>>;
  /** 이 키로 새 키를 만들고 그 키로 새 집을 만든다(새 키가 그 집을 갖는다) */
  mintKey?(o: KeyOrder): Promise<Result<{ secret: string; home: NamedSpace }>>;
}
/**
 * 키 요청 몸(순수, 원천 종류마다 하나): 사람 허락으로 받는 키의 몸을 원천의 모양으로. 받는 쪽은 고치지 않고 그대로 올린다.
 * setup: 설정 키(만료 없음): child 같은 키를 만들 수 있고 also를 더 할 수 있는 키. standing: 이미 선 집(home) 하나에 쓰는 프로젝트 키.
 * 바라는 것은 모두 neuron 말(KeyWant)이다: 프로젝트 목록 칸 "받는 문서"도 부르는 쪽이 문서 하나의 바람(doc)으로 옮겨 wants에 넣는다(domain/doc-grants)
 */
export type KeyBodies = {
  setup(o: { name: string; child: KeyGrants; also: readonly KeyWant[] }): Record<string, unknown>;
  standing(o: { name: string; days: number; home: string; homeCan: readonly Can[]; wants: readonly KeyWant[] }): Result<{ body: Record<string, unknown> }>;
};

/**
 * 입구 스크립트가 키의 공간을 묻는 길(원천 종류마다 하나, 원천 어댑터가 준다): 키 자신을 묻는 요청(call, 같은 종류의 원천 길 send로 보낸다),
 * 보낸 답(WireAnswer, 뜻으로 가른 것) → 키의 공간 또는 까닭, 답(JSON) → 키 이름. 함수는 스스로 완결되어 스크립트에 글로 옮겨 싣는다(uses: 그 함수가 부르는 함수)
 */
export type KeyProbe = {
  readonly call: WireCall;
  readonly homeOfAnswer: (answer: WireAnswer) => { kind: "ok"; space: SourceSpace } | { kind: "bad"; reason: string };
  readonly nameOfAnswer: (json: unknown) => string | undefined;
  readonly uses: readonly ((...args: never[]) => unknown)[];
};

/**
 * 원천에 보내는 요청 하나(속을 모른다): 원천 길이 짓고 같은 길의 send만 읽는다. HTTP의 방법·길·몸이든, 파일 자리든, SQL 문이든 그 길 안의 일이다.
 * 부르는 쪽(입구 스크립트·꾸러미)은 짓고 보내고 답을 그 길의 …Of로 읽을 뿐이다(2026-11-18 7차례: 보내기가 스크립트에 있어 HTTP·JSON 원천만 받던 것을 걷었다)
 */
export type WireCall = { readonly [k: string]: unknown };
/**
 * 요청을 보낼 자리: where 원천 자리(선언의 origin, 바꿔 받는 환경 변수를 따른 것: 주소든 폴더든 그 길이 읽는다), key 원천 키(없으면 붙이지 않는다),
 * conf 선언의 원천(intent.source 그대로, 속은 그 길만 안다)
 */
export type WireAt = { where: string; key?: string; conf: Readonly<Record<string, unknown>> };
/**
 * 보낸 답(뜻으로 가른다, 원천의 상태 수를 싣지 않는다): error가 없으면 받은 것(text, 글이 JSON이면 json까지).
 * 못 받았으면 error(사람이 읽는 까닭, 부르는 쪽은 글을 뜯지 않는다)와 그 뜻: refused 원천이 키·권한을 받지 않았다(다른 키로 돌지 않고 알린다),
 * unreached 원천에 닿지 못했다(답이 없거나 기한이 지났다). 둘 다 없으면 원천이 답한 다른 실패다(없는 자리 따위)
 */
export type WireAnswer = { text?: string; json?: unknown; error?: string; refused?: true; unreached?: true };
/** 요청으로 더하는 칸: 칸 정의(FieldDef와 같은 이름)와, 관계 칸이면 가리키는 부분 ref(target) */
export type WireField = { name: string; type: string; required?: boolean; options?: readonly string[]; target?: string };
/**
 * 원천 길(원천 종류마다 하나, 원천 어댑터가 준다): 원천에 보내는 요청을 짓고(…Call) 보내고(send) 답(JSON)을 읽는다(…Of). 원천의 길·몸·답 모양·머리글은 이 함수들만 안다.
 * 의존 없이 도는 입구 스크립트(session.mjs·agent.mjs)가 이 함수들을 글로 옮겨 싣고, 꾸러미의 원천 어댑터도 같은 함수로 짓는다(구현은 하나).
 * 함수는 스스로 완결된다(인자·내장·같은 길의 함수만 부른다, 내장 모듈은 await import로). 읽는 함수는 모르는 모양이면 짐작하지 않고 없음(undefined·null)을 돌려준다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */
export type SourceWire = {
  /** 요청 하나를 보낸다(다시 보내지 않는다). waitMs 안에 답이 없으면 error */
  send(at: WireAt, call: WireCall, waitMs: number): Promise<WireAnswer>;
  /** 이 원천이 키를 받아야 읽나(키 없이 도는 원천은 false: 키가 없다고 알리지 않는다) */
  readonly keyNeeded: () => boolean;
  /**
   * 키 없이 도는 세션(클라우드)에서 세션 환경이 원천 키를 붙여 주나: 키 없이 문서 ref 하나를 읽어 보고, 붙지 않았으면 사람이 읽는 말(missing 무엇이 빠졌나, fix 어디에 무엇을 더하나), 됐거나 모르면 null
   */
  unkeyedSay(at: WireAt, ref: string, waitMs: number): Promise<{ missing: string; fix: string } | null>;
  /** 문서(부분·행) 하나 읽기(하위 문서 목록은 받지 않는다) */
  readonly docCall: (ref: string) => WireCall;
  /** 문서 답 → 본문·판·이 키로 고칠 수 있나·칸 이름, 데이터베이스면 칸 정의(fieldDefs, contracts/memory memoryFieldsOf가 읽는 모양)(답에 없는 것은 빠진다) */
  readonly docOf: (json: unknown) => { body?: string; revision?: number; editable?: boolean; fields?: string[]; fieldDefs?: unknown[] };
  /** 부분에 행 하나 더하기. appendOnly: 넣기만 받는 권한(남의 함)으로 넣는다 */
  readonly addCall: (ref: string, row: NewRow, appendOnly?: boolean) => WireCall;
  /** 더한 답 → 새 행 id */
  readonly addedOf: (json: unknown) => string | undefined;
  /** 행의 칸 값 바꾸기 */
  readonly setCall: (row: string, values: Readonly<Record<string, unknown>>) => WireCall;
  /** 행의 제목·본문 바꾸기(읽은 판 revision을 맞춘다) */
  readonly setTextCall: (row: string, t: { title?: string; body?: string; revision?: number }) => WireCall;
  /** 문서 본문 끝에 글 덧붙이기(앞 글은 그대로) */
  readonly appendCall: (row: string, text: string) => WireCall;
  /** 부분에 칸 더하기 */
  readonly addFieldsCall: (ref: string, fields: readonly WireField[]) => WireCall;
  /** 칸 값이 모두 맞는 행 */
  readonly rowsCall: (ref: string, where: Readonly<Record<string, string>>) => WireCall;
  /** 행 답 → 행 id·제목(모양이 다르면 null) */
  readonly rowsOf: (json: unknown) => { id: string; title: string }[] | null;
  /** 행 한 쪽(칸 값까지): where 칸 값이 모두 맞는 행만(원천이 모르면 다 와도 된다), cursor 앞 쪽이 준 다음 자리 */
  readonly pageCall: (ref: string, q: { where?: Readonly<Record<string, string>>; cursor?: string; limit: number }) => WireCall;
  /** 쪽 답 → 행들(contracts/memory memoryRowsOf가 읽는 모양)과 다음 자리(마지막 쪽이면 없다), 모양이 다르면 null */
  readonly pageOf: (json: unknown) => { rows: unknown[]; next?: string } | null;
  /** 문서 하나가 바뀌었나 묻기(선택, 원천이 알려 줄 때만): 같은 표면 그 문서의 답(데이터베이스면 행까지)이 같다 */
  readonly stampCall?: (ref: string) => WireCall;
  /** 표 답 → 그 문서의 표(모르면 undefined) */
  readonly stampOf?: (json: unknown, ref: string) => string | undefined;
  /** 제안함의 제안 목록 */
  readonly proposalsCall: (ref: string) => WireCall;
  /** 제안 목록 답 → 끝내지 않은 제안(모양이 다르면 null) */
  readonly openOf: (json: unknown) => { id: string; title: string }[] | null;
  /** 원천이 그때 계산해 주는 글 하나(지금 판, session.brief.path). 이 길이 없는 원천의 send는 실패로 답한다 */
  readonly briefCall: (path: string) => WireCall;
  /** 받은 지금 판 답(json·text) → 글(모양이 다르면 undefined) */
  readonly briefOf: (json: unknown, text: string | undefined) => string | undefined;
  /** 사람이 여는 문서 주소(원천 공개 주소 뒤) */
  readonly docLink: (origin: string, ref: string) => string;
  /** 위 함수들이 부르는 같은 길의 함수(함께 스크립트에 싣는다) */
  readonly uses: readonly ((...args: never[]) => unknown)[];
};

/** 모양 지적 하나. add: 더하기만 하면 맞는 것(빠진 칸, 빠진 선택지): SourceStore.addFields에 그대로 준다. 없으면 사람이 본다(이름이 같은 다른 칸을 바꾸면 값이 사라진다) */
export type ShapeProblem = { say: string; add?: FieldDef };

/**
 * 읽은 칸이 스키마와 맞나(모든 부분이 같은 비교, 칸 검사는 이것 하나다): 빠진 칸(optional이 아닌 것), 종류, 제약, 선택지.
 * 관계 칸은 글 칸이어도 된다: 가리킬 행이 아직 글 원천에 있으면 주소를 `로 감싸 적는다
 * @intent principle:code.one-implementation@1 rule:neuron.checks-guard@1
 */
export function shapeProblems(schema: PartSchema, seen: readonly SeenField[]): ShapeProblem[] {
  const out: ShapeProblem[] = [];
  for (const want of schema.fields) {
    const have = seen.find((f) => f.name === want.name);
    if (!have) {
      if (!want.optional) out.push({ say: `칸 "${want.name}"이 없어요(${want.type}${want.required ? ", 필수" : ""})`, add: want });
      continue;
    }
    if (have.type !== want.type && !(want.type === "relation" && have.type === "text")) { out.push({ say: `칸 "${want.name}"은 ${want.type}여야 해요(지금 ${have.type})` }); continue; }
    for (const k of ["required", "unique", "noDecrease"] as const) if (want[k] && !have[k]) out.push({ say: `칸 "${want.name}"에 ${({ required: "필수", unique: "고유", noDecrease: "줄지 않음" })[k]}를 켜요` });
    if (!want.options) continue;
    const got = have.options ?? [];
    const missing = want.options.filter((o) => !got.includes(o));
    const extra = got.filter((o) => !want.options!.includes(o));
    // 명세에 없는 선택지만 더 있으면 그대로 둔다(쓰는 쪽이 더한 것). 빠진 것과 함께면 이름이 바뀐 것이라 사람이 본다
    if (missing.length && extra.length) out.push({ say: `칸 "${want.name}"의 선택지가 명세와 달라요(명세 ${want.options.join("·")}, 지금 ${got.join("·") || "없음"}): 선택지 이름을 명세대로 바꿔요(값은 같은 선택지로 따라가요)` });
    else if (missing.length) out.push({ say: `칸 "${want.name}"에 선택지 ${missing.join("·")}가 없어요`, add: want });
  }
  return out;
}

/** 제안함을 가르는 데 보는 neuron 집 칸(조직 값 home의 일부) */
export type BoxHome = { proposals: string };
/**
 * 제안함이 원천에 선 모습(원천 종류를 모르는 말): ref 제안함(내고 여는 자리), keyRef 키가 제안함 권한(읽기·넣기)을 받는 자리,
 * part 제안함이 neuron 집의 부분(데이터베이스, 제안 하나가 행 하나)인가. 아니면 원천 고유의 제안함이라 그 종류의 제안함 어댑터가 다룬다
 */
export type ProposalBox = { ref: string; keyRef: string; part: boolean };

/**
 * 선언을 푼 원천 설정: 틀이 아는 칸은 kind(종류), origin(원천 자리: 주소든 폴더든 그 종류가 읽는다), originEnv(자리를 바꿔 받는 환경 변수),
 * keyEnv(키가 든 환경 변수)뿐이다. 나머지 칸은 그 종류의 어댑터만 읽는다.
 * keyEnv가 없으면 키 없이 도는 원천이다(한 기기의 파일 원천처럼 막을 권한이 없는 곳): 그 종류의 선언 쪽(SourceKind.key가 없음)이 풀 때 정하고, 틀은 키를 찾지도 없다고 알리지도 않는다(7c, 설계 9611e4f1)
 */
export type SourceConfig = { readonly kind?: string; readonly origin: string; readonly originEnv?: string; readonly keyEnv?: string; readonly [field: string]: unknown };

/** 선언 → 설정을 푼 결과: 틀린 칸마다 한 줄(problems) */
export type SourceResolved = { ok: true; source: SourceConfig } | { ok: false; problems: string[] };

/**
 * 원천 종류 하나의 선언 쪽(원천 어댑터가 준다, 순수): 선언을 풀고, 그 종류만 아는 기본·이름·믿을 값을 준다.
 * 틀(선언 읽기·조직 값·데이터로 받은 선언·제안함·키 이름·알림 글)은 이것만 보고 종류의 이름·값을 부르지 않는다. 새 원천은 이것 하나와 원천 길(SourceWire)·키 묻는 길(KeyProbe)을 더한다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1 principle:code.checked-at-boundary@1
 */
export type SourceKind = {
  /** 사람이 읽는 원천 이름(알림 글에 쓴다) */
  readonly label: string;
  /** 선언(intent.source, kind를 뺀 칸도 그대로) → 설정. 비운 칸은 그 종류의 기본값, 틀린 칸은 problems */
  resolve(decl: Readonly<Record<string, unknown>>): SourceResolved;
  /** 자리를 바꿔 받는 환경 변수: 선언이 적은 것, 없으면 그 종류의 기본(없으면 null) */
  originEnvOf(s: SourceConfig): string | null;
  /** 데이터로 받은 선언(--declared)에서 밖의 걸음이 비밀을 들고 갈 곳: 이 종류가 아는 값이 아닌 칸마다 한 줄(at은 칸 이름의 앞) */
  trustProblems(decl: Readonly<Record<string, unknown>>, at: string): string[];
  /** 제안함 모습(neuron 집 칸으로) */
  box(home: BoxHome): ProposalBox;
  /**
   * 키(없으면 키 없이 도는 원천: 풀린 설정에 keyEnv가 없고, 원천 길의 keyNeeded가 false다. 시험이 셋을 맞대 본다).
   * name 프로젝트 키의 이름(금고 항목·기기 키 파일 이름): 프로젝트 이름 → 이름, setupEnv 설정 키(새 프로젝트와 그 키를 만드는 키)가 든 환경 변수.
   * setupEnv가 없으면 키는 있어도 neuron이 만들지 않는다(사람이 원천을 낸 곳에서 만든 키를 준다, SQL 원천의 DB 토큰): init은 준 키로 바로 세우고, 키 요청 몸(KeyBodies)도 없다.
   */
  readonly key?: { readonly name: (project: string) => string; readonly setupEnv?: string };
  /**
   * 작업 기록 도구: 이 종류의 원천에 작업 문서를 쓰는 에이전트 도구의 역할 이름(세션 생성기가 그 역할의 도구를 꽂는다). 없으면 에이전트가 이 원천에 작업 기록을 쓸 길이 없다:
   * 작업 기록 부분(자리)은 서도 그 도구의 훅 묶음·키·지시 절은 달지 않는다(파일 원천, 새 조직 글 docs/new-org.md 대화 76bf7680a066959c2b71 차례 19)
   */
  readonly workTool?: string;
  /** 이미 쓰는 선언을 이 판의 모양으로 올리는 고침(없으면 null): what 무엇을, edit 선언 글 → 새 글(못 찾으면 그대로) */
  upgrade?(s: SourceConfig): { what: string; edit: (text: string) => string } | null;
};

/**
 * 원천 종류 표: kind를 비운 선언의 종류(default)와 종류마다의 선언 쪽. 조립 지점(우리 층 src/our/sources.ts)이 하나를 만들어 틀에 넘긴다.
 * default는 우리 층이 고른 값이라 틀은 비워 둘 수 있다: 비면 kind를 비운 선언은 짐작하지 않고 멈춘다(선 글 docs/framework-line.md "틀에 기본값이 필요하면")
 */
export type SourceKinds = { readonly default?: string; readonly kinds: Readonly<Record<string, SourceKind>> };

/** 깔린 원천 종류 하나: 선언 쪽(SourceKind)·원천 길(SourceWire)·키 묻는 길(KeyProbe). 한 종류가 셋을 함께 준다(조립 지점이 종류마다 한 줄로 단다) */
export type InstalledSourceKind = { readonly kind: SourceKind; readonly wire: SourceWire; readonly probe: KeyProbe };
/** 깔린 원천 종류 표: kind를 비운 선언의 종류(없을 수 있다)와 종류마다 깔린 것 */
export type InstalledSourceKinds = { readonly default?: string; readonly kinds: Readonly<Record<string, InstalledSourceKind>> };
