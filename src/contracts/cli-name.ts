/**
 * 지시 글·안내·허락 목록·CI가 neuron 명령을 부르는 글(한 곳): 자리의 실행기가 neuron을 띄운다(NEURON_VERSION·자기 자리·최신 판).
 * `npx dna`는 깔린 꾸러미가 없으면 공개 레지스트리의 남의 "dna"를 받을 수 있고, 저장소가 neuron을 깔아야 돌았다.
 * 명령 표(cli.ts)와 나눈 까닭: 사본(copy)으로 받은 경로 하나가 이 한 줄 때문에 명령 표를 통째로 가져가 표가 바뀔 때마다 받는 저장소의 사본이 바뀌었다
 * (2026-10-19~11-18 사본이 바뀐 커밋 61개 가운데 34개가 cli.ts만, 조정 대화 fe13082b699a76347238 차례 14)
 */
import { PLACE_MARKER } from "./place";
export const NEURON_CLI = `node ${PLACE_MARKER}`;
