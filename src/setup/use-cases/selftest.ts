/** 켜진 모듈이 선언한 스스로 시험 칸을 모은다(모듈 차례 그대로) */
import type { Check } from "../../contracts/selftest";
import type { DnaConfig } from "../domain/config";
import { MODULES } from "../modules";

export const checksOf = (c: DnaConfig): Check[] => MODULES.filter((m) => m.enabled(c)).flatMap((m) => m.checks?.(c) ?? []);
