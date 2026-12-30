/**
 * 금고 역할: 선언에 vault가 있으면 이 일터가 비밀 값을 써야 한다고 도구 역할 vault로 바란다(`neuron requires --tools`).
 * 어떤 서버·열쇠로 꽂을지는 세션 생성기가 정한다(여기엔 주소도 열쇠도 없다). 쓸 금고 이름들만 선언에 둔다.
 * @intent rule:neuron.secrets-vault@1 rule:neuron.abstract-first@1
 */
import type { CommitModule } from "../domain/module";

export const vaultModule: CommitModule = {
  id: "vault",
  session: false,
  enabled: (c) => !!c.vault,
  problems: (c) => (c.vault!.names.length === 0 ? ["vault.names가 비었어요: 쓸 금고 이름을 적어요"] : c.vault!.names.filter((n) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n)).map((n) => `vault.names의 금고 이름이 이상해요: ${n}`)),
  requires: (c) => [{ feature: "금고", kind: "tool", role: "vault", say: "비밀 값을 금고에서 쓰는 도구(열쇠는 적은 금고만 열어요)", vaults: c.vault!.names, places: ["device"] }],
  contribute: () => ({}),
};
