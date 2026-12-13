-- 공개 묶음 받기(공개 묶음 2): 조직이 다른 조직이 낸 묶음을 받는 줄을 둔다. 판을 고정(pin)하거나 비워 두어 새 판을 따라 받는다(follow).
-- 받는 판은 줄에서 계산한다(따라 받기면 그때의 마지막 판): 저장하지 않는다.
-- 묶음은 조직 밖으로 내는 글이라 다른 조직도 읽는다: 묶음·판·사본 표에 읽기만 여는 정책(public_read)을 더한다. 쓰기는 그대로 제 조직만(org_own).

create table if not exists bundle_receipts (
  org_id text not null references orgs(id),
  -- 낸 조직: 그 조직이 지워져도 받는 쪽 줄이 지우기를 막지 않게 외래 키를 두지 않는다(받는 판을 찾지 못하면 받기가 분명히 실패한다)
  from_org text not null,
  bundle_id text not null,
  pin integer check (pin is null or pin > 0),
  by text,
  set_at timestamptz not null default clock_timestamp(),
  primary key (org_id, from_org, bundle_id)
);

alter table bundle_receipts enable row level security;
alter table bundle_receipts force row level security;
drop policy if exists org_own on bundle_receipts;
create policy org_own on bundle_receipts using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true));
grant select, insert, update, delete on bundle_receipts to neuron_app;

-- 다른 조직의 묶음 읽기: 읽기(select)만 모두에게. 정책은 더하기로 묶이므로 쓰기는 org_own만 허락한다
do $$ declare t text; begin
  foreach t in array array['bundles', 'bundle_versions', 'bundle_items'] loop
    execute format('drop policy if exists public_read on %I', t);
    execute format('create policy public_read on %I for select using (true)', t);
  end loop;
end $$;

-- 조직 지우기가 새 표도 지운다
create or replace function neuron_erase_org() returns integer
language plpgsql security definer set search_path = public as $$
declare
  org text := current_setting('neuron.org', true);
  n integer := 0;
  c integer;
  t text;
begin
  if org is null or org = '' then raise exception 'neuron.org가 정해지지 않았어요'; end if;
  foreach t in array array['bundle_receipts', 'bundle_items', 'bundle_versions', 'bundles', 'proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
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
