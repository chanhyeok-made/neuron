import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import type { HookSuppliers } from "../../contracts/hook-suppliers";
import { supplierFilesProblem } from "../domain/hook-suppliers";

/** 승인된 파일이 지금 실제로 존재하는지 읽는 경계. symlink 별칭은 봉인 대상을 흐리지 않게 거절한다.
 * @intent principle:code.checked-at-boundary@1 principle:code.same-check@1
 */
export function checkSupplierFiles(spec: HookSuppliers): string | null {
  return supplierFilesProblem(spec, (path) => {
    try {
      let executable = true;
      try { accessSync(path, constants.X_OK); } catch { executable = false; }
      return { real: realpathSync(path), regular: statSync(path).isFile(), hash: createHash("sha256").update(readFileSync(path)).digest("hex"), executable };
    } catch { return null; }
  });
}
