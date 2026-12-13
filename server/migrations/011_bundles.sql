-- 공개 묶음 내기(공개 묶음 1): 조직이 제 항목 몇을 묶음으로 내고, 낼 때마다 그때의 항목을 판 하나의 사본으로 둔다.
-- 판은 사실이라 고치지 않는다(앱 역할은 판·사본을 넣기만 하고 바꾸거나 지우지 못한다). 받는 쪽이 판을 고정해 받을 수 있게 하려는 것이다.
-- 지금은 제 조직만 본다. 다른 조직이 공개 판을 읽는 길은 받는 줄과 함께 따로 연다(계약이라 조정에게 먼저 보인다).
create table if not exists bundles (
  org_id text not null references orgs(id),
  id text not null,
  line text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  primary key (org_id, id)
);

create table if not exists bundle_versions (
  org_id text not null references orgs(id),
  bundle_id text not null,
  version integer not null check (version > 0),
  note text not null default '',
  by text,
  published_at timestamptz not null default clock_timestamp(),
  primary key (org_id, bundle_id, version),
  foreign key (org_id, bundle_id) references bundles(org_id, id)
);

create table if not exists bundle_items (
  org_id text not null references orgs(id),
  bundle_id text not null,
  version integer not null,
  item_id text not null,
  kind text not null,
  line text not null,
  body jsonb not null,
  rev integer not null,
  primary key (org_id, bundle_id, version, item_id),
  foreign key (org_id, bundle_id, version) references bundle_versions(org_id, bundle_id, version)
);

do $$ declare t text; begin
  foreach t in array array['bundles', 'bundle_versions', 'bundle_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists org_own on %I', t);
    execute format($p$create policy org_own on %I using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true))$p$, t);
  end loop;
end $$;

-- 묶음 줄의 update는 판 번호를 줄 세우는 잠금(select … for update)에만 쓴다
grant select, insert, update on bundles to neuron_app;
grant select, insert on bundle_versions, bundle_items to neuron_app;

-- 조직 지우기가 새 표도 지운다(가리키는 쪽부터)
create or replace function neuron_erase_org() returns integer
language plpgsql security definer set search_path = public as $$
declare
  org text := current_setting('neuron.org', true);
  n integer := 0;
  c integer;
  t text;
begin
  if org is null or org = '' then raise exception 'neuron.org가 정해지지 않았어요'; end if;
  foreach t in array array['bundle_items', 'bundle_versions', 'bundles', 'proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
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
