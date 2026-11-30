/** GitHub 워크플로 이름(순수): workflow_run이 쓰는 이름은 맨 위 `name:`, 없으면 파일 경로 */
export function workflowNameOf(path: string, text: string): string {
  const m = /^name:\s*(.+?)\s*$/m.exec(text);
  return m ? m[1]!.replace(/^(["'])(.*)\1$/, "$2") : path;
}
