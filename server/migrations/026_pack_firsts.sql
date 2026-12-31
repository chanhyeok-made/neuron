-- 새 에이전트가 켠 채 시작하는 기본 묶음: 조직 주인이 고칠 때마다 그때의 목록 전체를 한 줄로 덧붙인다(마지막 줄이 지금 목록).
-- 고른 적이 없는 에이전트의 켠 묶음은 어디에도 베껴 두지 않고 이 줄을 접어 계산한다(server/src/pack.ts). 그래서 버전·고름과 순서표(pack_order)를 나눠 쓴다.
-- 여러 번 돌려도 같다 @intent principle:data.facts-only@1 principle:data.safe-migrations@1
create table if not exists pack_firsts (
  org_id text not null references orgs(id),
  seq bigint not null default nextval('pack_order'),
  packs text[] not null,
  by text,
  by_number text,
  at timestamptz not null default clock_timestamp(),
  primary key (org_id, seq)
);
alter table pack_firsts enable row level security;
alter table pack_firsts force row level security;
drop policy if exists org_own on pack_firsts;
create policy org_own on pack_firsts using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true));
grant select, insert on pack_firsts to neuron_app;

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
  foreach t in array array['pack_firsts', 'pack_moves', 'pack_version_items', 'pack_versions', 'packs', 'render_fills', 'bundle_receipts', 'bundle_items', 'bundle_versions', 'bundles', 'proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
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
