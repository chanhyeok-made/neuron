/**
 * 시험 설정(vitest setupFiles): 시험 파일마다 읽기 전에 시험 조직 값(example-org.json)을 조직 기본값 자리에 두고 시험 조립(example-assembly.ts)을 둔다.
 * 틀의 시험은 문(runCli) 없이 틀을 부르므로 문이 하던 일을 여기서 한다. 우리 층(src/our)을 가져오지 않아 공개 트리만 꺼내도 시험이 선다.
 * 우리 것이 아닌 다른 조립으로 틀이 서는지는 src/frame.test.ts가 자기 조립(fake-assembly.ts)을 두고 본다
 * @intent principle:meta.layers@4
 */
import { installAssembly, useOrgDefault } from "../frame";
import org from "./example-org.json" with { type: "json" };

useOrgDefault(org);
installAssembly((await import("./example-assembly")).EXAMPLE_ASSEMBLY);
