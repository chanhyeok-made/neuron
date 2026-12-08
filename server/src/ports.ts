/** neuron 서버의 바깥 경계: SQL 하나. 엔진은 어느 Postgres(파일 하나의 PGlite, 띄운 Postgres)인지 모른다 @intent principle:code.ports-adapters@1 */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
  /** 한 트랜잭션: 조직 설정(set_config …, true)은 이 안에서만 산다 */
  tx<T>(fn: (s: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
