/** 공개 저장소에 넣기의 포트: git이 어떻게 트리를 만들고 대상에 밀지는 어댑터만 안다 */
import type { Entry, TargetHead } from "./domain";

export interface PublishGit {
  /** 폴더의 파일 모두로 트리를 만들고 그 맨 위 항목을 돌려준다(무시 글롭을 보지 않는다) */
  entriesOf(dir: string): Entry[];
  /** 맨 위 항목들로 트리를 짓는다(항목이 가리키는 것은 이미 받아 둔 것) */
  treeOf(entries: readonly Entry[]): string;
  /** 대상 가지의 머리(맨 위 항목까지). 가지가 없으면 none, 대상을 읽지 못하면 던진다 */
  headOf(target: string, branch: string): TargetHead;
  /** 커밋을 만든다(parent가 null이면 부모 없이) */
  commit(tree: string, parent: string | null, message: string, as: { name: string; email: string }): string;
  /** 대상 가지에 민다(덮어쓰지 않는다: 그새 머리가 앞서 나갔으면 PushRejected를 던진다) */
  push(target: string, commit: string, branch: string): void;
}

/** 원본 저장소(꺼낸 커밋이 있는 곳): 넣은 원본끼리의 앞뒤를 본다 */
export interface PublishSource {
  /** older가 newer의 조상(같은 커밋 포함)인가. 원본 저장소에 없으면 unknown */
  isAncestor(older: string, newer: string): boolean | "unknown";
}

/** 밀기가 앞서 나간 머리 때문에 거절됐다(force 없이 non-fast-forward): 어댑터가 이것을 던지고 쓰임새가 새 머리로 다시 짠다 */
export class PushRejected extends Error {}
