/**
 * 워크플로 글에서 App 열쇠(secrets.NEURON_APP_KEY)를 읽는 일(job)이 App 환경을 선언했나 본다: 안 했으면 그 일 이름.
 * 환경을 선언하지 않은 일은 저장소 비밀로 열쇠를 받고, 같은 저장소 PR 가지의 워크플로도 그렇게 한다(2026-11-14 대화 e0bde31f4249057fceb7).
 * neuron이 만드는 워크플로와 이 저장소가 손으로 둔 워크플로를 같은 판정으로 본다
 */
import { NEURON_APP } from "../../contracts/neuron-app";

export function jobsReadingAppKeyOutsideEnvironment(yml: string): string[] {
  const env = NEURON_APP?.environment;
  const lines = yml.split("\n");
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (start < 0) return [];
  const jobs: { name: string; body: string[] }[] = [];
  for (const l of lines.slice(start + 1)) {
    const head = /^ {2}([\w-]+):\s*$/.exec(l);
    if (head) jobs.push({ name: head[1]!, body: [] });
    else if (/^\S/.test(l)) break;
    else jobs.at(-1)?.body.push(l);
  }
  return jobs
    // App이 없는 조직에는 App 환경이 없다: 열쇠를 읽는 일은 모두 환경 밖이다
    .filter((j) => j.body.some((l) => !/^\s*#/.test(l) && l.includes("secrets.NEURON_APP_KEY")) && !(env && j.body.some((l) => l === `    environment: ${env}`)))
    .map((j) => j.name);
}
