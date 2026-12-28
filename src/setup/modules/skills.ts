/**
 * 스킬 선반: 선언(skills)에 적은 스킬을 neuron 꾸러미의 선반(skills/)에서 읽어 가운데 설정(AgentSetup.skills)으로 낸다. 어느 하네스 폴더에 두나는 하네스 어댑터가 안다.
 * 선반에 없는 이름이나 선반이 틀린 것은 조용히 빼지 않고 막는다. 세울 때 바깥(스킬 저장소)에서 받지 않는다: 꾸러미에 실린 사본만 쓴다.
 * 모양과 판정은 contracts/skills.ts 한 곳이다
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1 principle:code.declared-implemented@1
 */
import { missingSkills, parseShelf, SHELF_DIR, SHELF_INDEX, SKILL_FILE, SKILL_NAME, type ShelfSkill } from "../../contracts/skills";
import type { NeuronModule, Need } from "../domain/module";
import { NEURON_CLI } from "../../contracts/cli-name";
import { PRODUCT } from "../../contracts/neuron-package";

const dirOf = (name: string) => `${SHELF_DIR}/${name}`;

export const skillsModule: NeuronModule = {
  id: "skills",
  enabled: (c) => !!c.skills?.length,
  problems: (c) => {
    const s = c.skills ?? [];
    const bad = s.filter((n) => typeof n !== "string" || !SKILL_NAME.test(n));
    const twice = s.filter((n, i) => s.indexOf(n) !== i);
    return [...(bad.length ? [`skills의 이름은 선반 스킬 이름(소문자·숫자·하이픈)이에요: ${bad.join(", ")}`] : []), ...(twice.length ? [`skills에 같은 이름이 두 번 있어요: ${[...new Set(twice)].join(", ")}`] : [])];
  },
  wants: (c) => ({ bundled: [SHELF_INDEX], bundledDirs: (c.skills ?? []).map(dirOf) }),
  contribute(c, f) {
    const shelf = parseShelf(f.bundled?.[SHELF_INDEX] ?? null);
    if (!shelf.ok) return { needs: [{ by: "skills", who: "agent", say: `스킬 선반: ${shelf.error}`, blocks: true }] };
    // 선언 없는 자리의 이름은 프로젝트 목록에서 와서 이 자리 꾸러미보다 새 판의 스킬일 수 있다: 알리되 세우기는 막지 않는다
    const needs: Need[] = missingSkills(c.skills ?? [], shelf.index).map((n) => ({ by: "skills", who: "agent", ...(c.bare ? {} : { blocks: true as const }), say: `선언한 스킬 ${n}이 선반에 없어요: 이름을 \`${NEURON_CLI} skills\`로 보거나, 선반에 더해 달라고 ${PRODUCT}에 부탁해요` }));
    const skills: ShelfSkill[] = [];
    for (const name of c.skills ?? []) {
      const e = shelf.index.skills[name];
      if (!e) continue;
      const dir = dirOf(name);
      const paths = f.bundledListed?.[dir] ?? [];
      const files = paths.flatMap((p) => { const text = f.bundled?.[p]; return text === null || text === undefined ? [] : [{ path: p.slice(dir.length + 1), text }]; });
      if (!files.some((x) => x.path === SKILL_FILE)) { needs.push({ by: "skills", who: "agent", blocks: true, say: `선반 스킬 ${name}의 ${SKILL_FILE}을 꾸러미에서 읽지 못했어요` }); continue; }
      skills.push({ name, rev: e.rev, files });
    }
    return { needs, ...(skills.length ? { setup: { skills } } : {}) };
  },
};
