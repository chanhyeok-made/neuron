/**
 * 주인 지도(디렉터리)의 문: 읽는 계약(모양·판·읽는 함수), 판정·찾기·사본 만들기, 주인 찾기의 답. neuron 안의 다른 층은 이 문으로만 가져온다
 * @intent concept:product@2
 */
export * from "./contract";
export * from "./domain/products";
export { type OwnerAnswer, ownerAnswer } from "./door";
