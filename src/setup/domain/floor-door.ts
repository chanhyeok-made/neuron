/**
 * 검사 바닥의 문(순수 값): 선언에 검사 바닥이 있나와 그 한 문의 명령. 검사 바닥 모듈(지시 글의 한 줄)·점검(없다고 알리기)·하네스 입구(고칠 때 닿는 시험 알리기)가 같은 판정과 명령을 쓴다
 * @intent principle:meta.one-source@3
 */
import { NEURON_CLI } from "../../contracts/cli";
import type { NeuronConfig } from "./config";

export const FLOOR_COMMAND = `${NEURON_CLI} floor`;
/** 선언에 검사 바닥이 있나(한 곳) */
export const floorDeclared = (c: NeuronConfig): boolean => c.floor !== undefined;
