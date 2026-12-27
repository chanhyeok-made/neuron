/**
 * DB에서 받은 양 재기: 질의 글마다 부른 수·줄 수·연결이 받은 바이트를 모아, 창이 끝날 때마다 큰 것부터 로그에 남긴다(event db_read, 합은 event db_read_total).
 * `ship logs neuron --query 'event:=db_read'`로 본다. DB가 하루 55GB를 내보내는데(2026-12-27) DB 쪽 통계로는 어느 질의인지 못 갈랐다.
 * 값은 적지 않는다: 질의 글에는 자리표만 있다
 * @intent principle:meta.measure@1
 */
export type DbRead = { what: string; n: number; rows: number; bytes: number };
/** 창마다 남기는 질의 수의 위: 양의 거의 전부가 앞의 몇이다. 나머지는 합에 든다 */
export const DB_READ_TOP = 12;
/** 이름표: 질의 글의 빈칸을 줄인 앞 160자와, 그보다 길면 where부터 160자 */
export const readWhat = (text: string): string => {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= 160) return t;
  const w = t.search(/\bwhere\b/i);
  return w > 160 ? `${t.slice(0, 160)} … ${t.slice(w, w + 160)}` : t.slice(0, 320);
};

export function dbReads() {
  let m = new Map<string, DbRead>();
  return {
    add(text: string, rows: number, bytes: number): void {
      const e = m.get(text);
      if (e) { e.n++; e.rows += rows; e.bytes += bytes; } else m.set(text, { what: readWhat(text), n: 1, rows, bytes });
    },
    /** 창을 비우고 큰 것부터(top) 준다 */
    take(): { total: { n: number; rows: number; bytes: number }; top: DbRead[] } {
      const all = [...m.values()].sort((a, b) => b.bytes - a.bytes);
      m = new Map();
      return { total: all.reduce((t, e) => ({ n: t.n + e.n, rows: t.rows + e.rows, bytes: t.bytes + e.bytes }), { n: 0, rows: 0, bytes: 0 }), top: all.slice(0, DB_READ_TOP) };
    },
  };
}
export type DbReads = ReturnType<typeof dbReads>;
/** 창 하나를 로그 줄로 */
export const dbReadLines = (r: DbReads, seconds: number): string[] => {
  const { total, top } = r.take();
  return total.n ? [JSON.stringify({ event: "db_read_total", seconds, ...total }), ...top.map((e) => JSON.stringify({ event: "db_read", seconds, ...e }))] : [];
};
