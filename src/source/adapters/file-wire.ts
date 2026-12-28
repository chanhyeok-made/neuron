/**
 * 파일 원천 종류: 한 기기의 폴더 하나를 원천으로 쓴다(바깥 계정·키 없이). 요청 짓기·답 읽기와 엔진은 문서 저장 길(store-wire) 하나이고,
 * 이 종류는 저장 짓기(fileStore)·키 없음·사람이 여는 자리·키 묻는 길만 준다(바깥 저장 종류와 같은 길, 틀의 문 storeSourceKind로 원천 칸 한 줄이 된다).
 * 한 기기용이다: 여러 PC가 같은 원천을 쓰려면 SQL·문서 원천 종류를 쓴다(설계 9611e4f1 7차례)
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import type { KeyProbe, WireAnswer, WireAt } from "../../contracts/source";
import type { DocStore, StoreDoc } from "./store-wire";

/**
 * 파일 저장: 한 기기의 폴더 하나(<폴더>/docs/<id>.json, 바깥 계정·키 없이). 쓰기는 임시 파일에 쓴 뒤 이름을 바꿔 반쯤 쓴 파일이 남지 않게 한다.
 * 키는 보지 않는다(이 원천엔 막을 권한이 없다). 한 기기용이다: 여러 PC가 같은 원천을 쓰려면 SQL·문서 원천 종류를 쓴다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2
 */
export function fileStore(at: WireAt, waitMs: number): DocStore {
  // 내장 모듈은 import 없이 받는다: 옮겨 실은 글에서 import는 옮기는 도구(시험 실행기)가 바꿔 써 돌지 않는다
  const builtin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof builtin !== "function") throw { wire: { error: "파일 원천은 Node 22.3 이상에서 돌아요(지금 " + process.version + ")" } };
  const fs = builtin("node:fs") as typeof import("node:fs");
  const path = builtin("node:path") as typeof import("node:path");
  const dir = path.join(at.where, "docs");
  const fileOf = (id: string) => path.join(dir, id + ".json");
  // id 모양은 엔진이 본 뒤에 온다(DocStore 계약): 폴더 밖 길(../)은 여기까지 오지 않는다
  const load = (id: string): StoreDoc | null => {
    try { return JSON.parse(fs.readFileSync(fileOf(id), "utf8")) as StoreDoc; } catch { return null; }
  };
  /** 모든 문서(만든 차례: order는 만든 때·프로세스·차례라 글자 차례가 만든 차례다) */
  const all = (): StoreDoc[] => {
    let names: string[] = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    const docs = names.filter((n) => n.endsWith(".json")).map((n) => load(n.slice(0, -5))).filter((d): d is StoreDoc => d !== null);
    // order가 없는 문서(손으로 둔 것·옛 판이 만든 것)는 맨 앞("")이고, 같으면 id로 가른다: 비교가 늘 전순서여야 폴더를 읽은 차례에 따라 흔들리지 않는다
    const key = (d: StoreDoc) => (typeof d.order === "string" ? d.order : "") + "\u0000" + d.id;
    return docs.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  };
  const save = (d: StoreDoc) => {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = fileOf(d.id) + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2);
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2) + "\n");
    fs.renameSync(tmp, fileOf(d.id));
  };
  /**
   * 거래는 폴더 잠금 하나다: 읽고 고쳐 쓰는 사이(덧붙이기·칸 값·고유 칸 검사)에 다른 세션이 끼면 한쪽 글이 소리 없이 없어진다(principle:data.no-loss).
   * 잠금은 차례가 붙은 파일 <폴더>/.lock.<n>이다(안에 pid). 가장 큰 n이 지금 잠금이고, 다음 잠금은 n+1을 한 번에 만들어(link, 있으면 실패) 하나만 잡는다.
   * 이름 하나(.lock)를 지우고 다시 만드는 잠금은 걷기·풀기 둘 다 남의 잠금을 이름으로 지울 수 있었다: 멈춘 것으로 판정한 뒤 그 이름이 비거나 바뀌는 사이에
   * 다른 세션이 새로 잡으면, 걷는 쪽이 그 산 잠금을 떼어 내고 먼저 끝난 소유자의 풀기가 다음 소유자의 잠금을 지워 두 세션이 함께 썼다(v0.554.0 재검토, 대화 b6f19a91093c39fcda1b).
   * 여기선 아무도 지금 잠금을 지우지 않는다: 풀기는 제 차례의 끝 표시(.lock.<n>.done)를 더할 뿐이고, 멈춘 잠금(그 pid가 없음)은 지우지 않고 다음 차례를 잡아 넘어선다.
   * 지우는 것은 제가 잡은 차례보다 앞선 차례뿐이다(이미 끝났거나 멈춘 것). 산 pid의 잠금은 오래돼도 걷지 않는다: 기다림이 넘으면 분명히 실패한다
   */
  const LOCK = path.join(at.where, ".lock");
  const lockOf = (n: number) => LOCK + "." + n;
  const doneOf = (n: number) => lockOf(n) + ".done";
  const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  /** 폴더에 있는 잠금 차례들 */
  const turns = (): number[] => {
    let names: string[] = [];
    try { names = fs.readdirSync(at.where); } catch { return []; }
    return names.map((n) => /^\.lock\.([1-9][0-9]*)$/.exec(n)).filter((m): m is RegExpExecArray => m !== null).map((m) => Number(m[1]));
  };
  /** 그 차례가 비었나: 끝 표시가 있거나, 잡은 pid가 없거나(멈춘 프로세스), pid를 못 읽고 30초 넘었거나(손으로 둔 것), 파일이 이미 걷혔거나(더 큰 차례가 있다) */
  const free = (n: number): boolean => {
    if (fs.existsSync(doneOf(n))) return true;
    let fd: number;
    try { fd = fs.openSync(lockOf(n), "r"); } catch { return true; }
    try {
      const st = fs.fstatSync(fd);
      const pid = Number(fs.readFileSync(fd, "utf8"));
      if (!Number.isInteger(pid) || pid <= 0) return Date.now() - st.mtimeMs > 30_000;
      try { process.kill(pid, 0); return false; } catch (e) { return (e as { code?: string }).code === "ESRCH"; }
    } catch { return false; } finally { try { fs.closeSync(fd); } catch {} }
  };
  /** 다음 차례를 잡아 보기: 잡으면 그 차례, 못 잡으면 null(지금 잠금이 살아 있거나, 다른 세션이 먼저 잡았다) */
  const take = (): number | null => {
    const seen = turns();
    const top = seen.length ? Math.max(...seen) : 0;
    if (top > 0 && !free(top)) return null;
    const mine = top + 1;
    // pid를 다 쓴 파일을 이어 붙여 만든다: wx로 만들고 쓰면 빈 잠금을 읽는 틈이 있다
    const tmp = lockOf(mine) + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2);
    fs.writeFileSync(tmp, String(process.pid));
    try { fs.linkSync(tmp, lockOf(mine)); } catch (e) {
      if ((e as { code?: string }).code === "EEXIST") return null;
      throw e;
    } finally { try { fs.rmSync(tmp, { force: true }); } catch {} }
    // 늦게 온 세션이 이미 걷힌 옛 차례를 다시 만들었을 수 있다: 더 큰 차례가 있으면 잡지 않은 것이다(가장 큰 차례는 아무도 지우지 않아 늘 보인다)
    if (turns().some((n) => n > mine)) { try { fs.rmSync(lockOf(mine), { force: true }); } catch {} return null; }
    for (const n of seen) if (n < mine) { try { fs.rmSync(lockOf(n), { force: true }); fs.rmSync(doneOf(n), { force: true }); } catch {} }
    return mine;
  };
  const tx = async (work: () => Promise<WireAnswer>): Promise<WireAnswer> => {
    fs.mkdirSync(at.where, { recursive: true });
    const span = Math.max(waitMs || 0, 10_000);
    const until = Date.now() + span;
    let mine: number | null;
    while ((mine = take()) === null) {
      if (Date.now() > until) return { error: "파일 원천 " + at.where + "의 잠금(" + LOCK + ".<차례>)을 " + Math.round(span / 1000) + "초 기다려도 못 받았어요: 다른 세션이 쓰는 중이거나, 그 pid가 다른 프로그램에 다시 쓰였으면 가장 큰 차례의 잠금 파일 옆에 .done 파일을 만들어요" };
      nap(5 + Math.floor(Math.random() * 15));
    }
    const held = mine;
    try { return await work(); } finally { try { fs.writeFileSync(doneOf(held), ""); } catch {} }
  };
  return { name: "파일 원천", place: at.where, load, kids: (id) => all().filter((d) => d.parent === id), all, save, tx };
}

export function fileKeyNeeded(): boolean {
  return false;
}
/** 키 없이 도는 원천이라 세션 환경이 붙일 머리가 없다 */
export async function fileUnkeyedSay(_at: WireAt, _ref: string, _waitMs: number): Promise<{ missing: string; fix: string } | null> {
  return null;
}
/** 사람이 여는 자리: 그 문서 파일 */
export function fileDocLink(origin: string, ref: string): string {
  return origin.replace(/\/+$/, "") + "/docs/" + ref + ".json";
}

/** 파일 원천은 키가 없어 키의 공간을 묻지 않는다: 물으면 까닭으로 답한다(세션 훅은 keyNeeded로 먼저 거른다) */
export function fileKeyHomeOfAnswer(_answer: WireAnswer): { kind: "bad"; reason: string } {
  return { kind: "bad", reason: "파일 원천엔 키가 없어요: 공간은 선언의 폴더예요" };
}
export function fileKeyName(_json: unknown): string | undefined {
  return undefined;
}
export const FILE_KEY_PROBE: KeyProbe = { call: { op: "none" }, homeOfAnswer: fileKeyHomeOfAnswer, nameOfAnswer: fileKeyName, uses: [] };
