/**
 * 파일 원천 종류: 한 기기의 폴더 하나를 원천으로 쓴다(바깥 계정·키 없이). 요청 짓기·답 읽기와 엔진은 문서 저장 길(store-wire) 하나이고,
 * 이 종류는 저장 짓기(fileStore)·키 없음·사람이 여는 자리·키 묻는 길만 준다(바깥 저장 종류와 같은 길, 틀의 문 storeSourceKind로 원천 칸 한 줄이 된다).
 * 한 기기용이다: 여러 PC가 같은 원천을 쓰려면 SQL·문서 원천 종류를 쓴다(설계 9611e4f1 7차례)
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:dna.abstract-first@1 principle:data.fail-loudly@1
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
   * 잠금은 <폴더>/.lock 파일(wx로 하나만 만든다, 안에 pid). 그 pid가 없거나 30초 넘은 잠금은 멈춘 프로세스가 남긴 것이라 걷는다. 기다림이 넘으면 분명히 실패한다
   */
  const LOCK = path.join(at.where, ".lock");
  const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  /**
   * 멈춘 잠금이면 그 잠금 파일의 inode(어느 파일을 판정했나), 아니면 null. pid·mtime·inode는 같은 fd에서 읽어 한 파일의 값이다.
   * 판정과 걷기 사이에 그 잠금이 풀리고 다른 세션이 새로 잡을 수 있다: 잡던 프로세스가 풀고 끝나면 그 pid가 없어져 "멈춤"으로 보인다.
   * 그때 이름으로만 지우면 산 잠금을 지워 두 세션이 함께 쓰고 덧붙인 글이 소리 없이 없어진다(CI 90줄 가운데 69줄만 남음, 2026-11-28·11-29·12-08·12-13)
   */
  const staleIno = (): number | null => {
    let fd: number;
    try { fd = fs.openSync(LOCK, "r"); } catch { return null; }
    try {
      const st = fs.fstatSync(fd);
      const pid = Number(fs.readFileSync(fd, "utf8"));
      if (Date.now() - st.mtimeMs > 30_000) return st.ino;
      if (!Number.isInteger(pid) || pid <= 0) return null;
      try { process.kill(pid, 0); return null; } catch (e) { return (e as { code?: string }).code === "ESRCH" ? st.ino : null; }
    } catch { return null; } finally { try { fs.closeSync(fd); } catch {} }
  };
  /** 멈춘 잠금 걷기: 이름을 바꿔 떼어 낸 뒤 판정한 그 파일(inode)인지 본다. 그사이 다른 세션이 새로 잡은 잠금이면 지우지 않고 제자리로 돌린다 */
  const breakStale = (ino: number): void => {
    const aside = LOCK + ".stale-" + process.pid + "-" + Math.random().toString(36).slice(2);
    try { fs.renameSync(LOCK, aside); } catch { return; }
    let same = false;
    try { same = fs.statSync(aside).ino === ino; } catch {}
    if (!same) { try { fs.linkSync(aside, LOCK); } catch {} }
    try { fs.rmSync(aside, { force: true }); } catch {}
  };
  const tx = async (work: () => Promise<WireAnswer>): Promise<WireAnswer> => {
    fs.mkdirSync(at.where, { recursive: true });
    const span = Math.max(waitMs || 0, 10_000);
    const until = Date.now() + span;
    for (;;) {
      try { fs.writeFileSync(LOCK, String(process.pid), { flag: "wx" }); break; } catch (e) {
        if ((e as { code?: string }).code !== "EEXIST") throw e;
        const ino = staleIno();
        if (ino !== null) { breakStale(ino); continue; }
        if (Date.now() > until) return { error: "파일 원천 " + at.where + "의 잠금(" + LOCK + ")을 " + Math.round(span / 1000) + "초 기다려도 못 받았어요: 다른 세션이 쓰는 중이거나, 멈춘 프로세스가 남긴 잠금이면 그 파일을 지워요" };
        nap(5 + Math.floor(Math.random() * 15));
      }
    }
    try { return await work(); } finally { try { fs.rmSync(LOCK, { force: true }); } catch {} }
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
