-- 조직 지우기(걸음 9b): 앱 역할은 항목·바뀐 기록·제안·사건·조직을 지우지 못한다(버리기는 지우지 않고 닫는다).
-- 조직 주인이 조직 전체를 지우라고 할 때만 이 함수 하나로 지운다. 인자를 받지 않고 이 트랜잭션에 정한 조직(neuron.org)만 지운다:
-- 앱이 다른 조직 id를 넘겨 지울 길이 없다. 표 주인으로 돌고(security definer), FORCE 행 보안도 같은 조직 값으로 통과한다.
-- 조직 id 칸을 가진 표를 더하면 여기에도 더한다(server/src/erase.test.ts가 지운 뒤 남은 행을 표마다 세어 막는다)
create or replace function neuron_erase_org() returns integer
language plpgsql security definer set search_path = public as $$
declare
  org text := current_setting('neuron.org', true);
  n integer := 0;
  c integer;
  t text;
begin
  if org is null or org = '' then raise exception 'neuron.org가 정해지지 않았어요'; end if;
  -- 가리키는 쪽부터(밖 열쇠 차례)
  foreach t in array array['proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
    'policy_lines', 'links', 'item_changes', 'items', 'keys', 'render_days', 'members', 'scopes'] loop
    execute format('delete from %I where org_id = $1', t) using org;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  delete from orgs where id = org;
  get diagnostics c = row_count;
  return n + c;
end $$;
revoke all on function neuron_erase_org() from public;
grant execute on function neuron_erase_org() to neuron_app;
