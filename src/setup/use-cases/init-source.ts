/**
 * 쓰임새: init이 원천에 세우는 차례(설정 키로 프로젝트 키·공간 → 공간 맨 위 문서와 .dna → 그 아래 부분 → 프로젝트 목록 행).
 * 멈추면 저장소는 init 전으로 돌아가지만(init-undo) 원천에 만든 것은 남는다. 그래서 만든 것마다 이 기기의 자취(InitTrail)에 곧바로 적고,
 * 다시 돌면 자취를 이어 받아 이미 만든 것은 다시 만들지 않는다. 그러면 몇 번 멈추고 다시 돌려도 키·공간·홈·목록 행은 하나씩이다(조정 대화 fe13082b699a76347238 차례 17).
 * 자취에는 비밀을 싣지 않는다: 키는 둔 곳(키 파일 경로나 받는 곳의 keyRef)만 적는다. 키 파일에 뒀으면 그 파일에서 다시 읽고,
 * 받는 곳에 넘겼으면 이 실행은 그 값을 받을 길이 없어 새 키를 만들지 않고 멈춘다(두 번째 키를 조용히 만들지 않는다)
 * @intent rule:neuron.one-click@1 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import type { NamedSpace, Result, SourceAdmin, SourceStore } from "../domain/source-schema";
import type { InitTrail, InitTrails, KeySink } from "../ports";
import { holdRepoKey, makeProjectHome, mintRepoKey, type SourceMade } from "./init";

/** 자취 폴더(기기 홈 아래) */
export const INIT_TRAIL_DIR = "init";

export type InitSourceIo = {
  name: string;
  /** 원천 이름(사람이 읽는, 예: docs) */
  label: string;
  repo?: string;
  tasks?: boolean;
  trails: InitTrails;
  /** 설정 키로 세우면 그 키의 세우는 포트(아니면 null) */
  setup: SourceAdmin | null;
  sink: KeySink | null;
  /** 이 기기의 프로젝트 키 파일(사람 기기의 길): 쓰고 경로를 돌려준다, 읽으면 값(없으면 null) */
  keyFile: { write(secret: string): string; read(file: string): string | null };
  /** 이 실행의 원천 키를 프로젝트 키로 바꾼다(설정 키로 만들었거나 이어 받은 것) */
  useKey(secret: string): void;
  /** 이 실행의 원천 키로 여는 세우는 포트(키가 없으면 null): useKey 뒤에 부른다 */
  admin(): SourceAdmin | null;
  sourceAt(home: string): SourceStore;
  /** 프로젝트 목록에 행 더하기(설정 키로 세우거나 키 없이 도는 원천일 때만: 주지 않으면 더하지 않는다) */
  addProject?(p: { name: string; home: string; repo?: string }): Promise<Result<{ id: string }>>;
  /** 사람에게 알릴 말(out 진행, err 경고) */
  out(line: string): void;
  err(line: string): void;
  /** 원천에 만든 것(멈추면 남았다고 알린다) */
  made(line: string): void;
};

export async function initOnSource(io: InitSourceIo): Promise<{ ok: true; made: SourceMade | null; row?: string } | { ok: false; error: string; stage: "key" | "home" }> {
  const { name } = io;
  const t: InitTrail = { ...(io.trails.read(name) ?? {}) };
  const save = () => io.trails.write(name, t);
  const where = io.trails.where(name);
  if (Object.keys(t).length) io.out(`앞서 멈춘 init이 원천에 만든 것을 이어 받아요(자취 ${where}): ${trailSay(t)}`);
  let minted: { space: NamedSpace } | undefined;
  if (io.setup) {
    if (t.key && t.space) {
      if ("keyRef" in t.key) return { ok: false, stage: "key", error: `앞서 멈춘 init이 공간 "${t.space.name}"(${t.space.id})의 프로젝트 키를 받는 곳에 넘겼어요(keyRef ${t.key.keyRef}). 이 실행은 그 값을 받을 수 없어 새 키를 만들지 않고 멈춰요: 그 공간·키를 원천에서 지우고 자취 ${where}를 지운 뒤 다시 init해요` };
      const secret = io.keyFile.read(t.key.file);
      if (!secret) return { ok: false, stage: "key", error: `앞서 멈춘 init이 프로젝트 키를 둔 ${t.key.file}가 없어요. 새 키를 만들지 않고 멈춰요: 그 파일을 되살리거나, 공간 "${t.space.name}"(${t.space.id})과 그 키를 원천에서 지우고 자취 ${where}를 지운 뒤 다시 init해요` };
      io.useKey(secret);
      minted = { space: t.space };
      io.out(`앞서 만든 공간 "${t.space.name}"과 프로젝트 키(${t.key.file})를 그대로 써요`);
    } else {
      const m = await mintRepoKey(io.setup, name, undefined, io.tasks);
      if (!m.ok) return { ok: false, stage: "key", error: `설정 키로 프로젝트 키를 만들지 못했어요: ${m.error}` };
      io.useKey(m.secret);
      // 키는 자리가 준 받는 곳에, 없거나 못 받으면 이 기기의 키 파일에(holdRepoKey). 자취는 둔 곳만 안다
      const held = holdRepoKey(io.sink, io.keyFile.write, name, m.secret);
      t.space = m.space;
      t.key = held.kind === "sink" ? { keyRef: held.keyRef } : { file: held.file };
      save();
      minted = { space: m.space };
      io.made(`설정 키로 만든 공간 "${m.space.name}"(${m.space.id})과 프로젝트 키(${held.kind === "sink" ? `받는 곳 keyRef ${held.keyRef}` : held.file})`);
      if (held.kind === "sink") io.out(`설정 키로 공간 "${m.space.name}"과 프로젝트 키를 만들어 받는 곳에 넘겼어요. keyRef: ${held.keyRef}(값은 어디에도 찍지 않았어요)`);
      else {
        if (held.sinkError) io.err(`받는 곳에 키를 넘기지 못했어요: ${held.sinkError}. 키를 잃지 않게 이 기기의 키 파일에 뒀어요`);
        io.out(`설정 키로 공간 "${m.space.name}"과 프로젝트 키를 만들었어요. 키는 ${held.file}에 뒀어요(값은 보이지 않게)`);
      }
    }
  }
  const admin = io.admin();
  if (!admin) return { ok: true, made: null };
  const made = await makeProjectHome(admin, name, io.sourceAt, minted, io.tasks, {
    // 설정 키 없이 만든 공간도 자취로 이어 받는다(설정 키로 만든 공간은 위에서 minted로)
    ...(!minted && t.space ? { space: t.space } : {}),
    ...(t.root ? { root: t.root } : {}),
    ...(t.home ? { home: t.home } : {}),
    onMade(k, id) { t[k] = id; save(); },
    onSpace(space) { t.space = space; save(); io.made(`공간 "${space.name}"(${space.id})`); },
  });
  if (!made.ok) return { ...made, stage: "home" };
  let row = t.row;
  if (io.addProject && !row) {
    const added = await io.addProject({ name, home: made.made.home, ...(io.repo ? { repo: io.repo } : {}) });
    if (!added.ok) return { ...added, stage: "home" };
    row = t.row = added.id;
    save();
    io.made(`프로젝트 목록의 "${name}" 행(${added.id})`);
    io.out(`프로젝트 목록에 "${name}" 행을 더했어요. 프로젝트 id: ${added.id}(세션 설정 NEURON_SESSION_CONFIG의 projectId)`);
  } else if (row) io.out(`프로젝트 목록의 "${name}" 행(${row})은 앞서 더한 그대로예요`);
  io.made(`${io.label} 홈(${made.made.home})과 그 아래 부분`);
  return { ok: true, made: made.made, ...(row ? { row } : {}) };
}

/** 자취 한 줄(사람이 읽는) */
function trailSay(t: InitTrail): string {
  return [
    t.space && `공간 "${t.space.name}"(${t.space.id})`,
    t.key && ("file" in t.key ? `키 파일 ${t.key.file}` : `키 keyRef ${t.key.keyRef}`),
    t.root && `맨 위 문서 ${t.root}`,
    t.home && `홈 ${t.home}`,
    t.row && `목록 행 ${t.row}`,
  ].filter(Boolean).join(", ");
}
