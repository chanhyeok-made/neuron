-- 조직 안 묶음(지식 화면의 「묶음」)과 버전, 에이전트마다 받는 법. 밖에 내는 공개 묶음(011·012, 누구나 읽는다)과 표를 나눈다: 여기 글은 조직 밖에서 읽히지 않는다(org_own만).
-- 버전은 담긴 글의 사본을 다시 두지 않고 그 글을 남긴 바뀐 기록(item_changes)의 줄을 가리킨다: 바뀐 기록은 고치거나 지우지 않아 옛 버전의 글이 그대로 읽힌다.
-- 에이전트가 쓰는 버전·기다리는 버전은 저장하지 않고 버전과 고름(pack_moves)을 순서대로 접어 계산한다(server/src/pack.ts). 그래서 둘이 순서표(pack_order) 하나를 나눠 쓴다.
-- 여러 번 돌려도 같다 @intent principle:data.facts-only@1 principle:data.safe-migrations@1 principle:meta.one-source@3
create sequence if not exists pack_order;
grant usage, select on sequence pack_order to neuron_app;

create table if not exists packs (
  org_id text not null references orgs(id),
  id text not null,
  line text not null,
  by text,
  by_number text,
  created_at timestamptz not null default clock_timestamp(),
  primary key (org_id, id)
);

create table if not exists pack_versions (
  org_id text not null,
  pack_id text not null,
  version integer not null check (version > 0),
  seq bigint not null default nextval('pack_order'),
  by text,
  by_number text,
  at timestamptz not null default clock_timestamp(),
  primary key (org_id, pack_id, version),
  foreign key (org_id, pack_id) references packs(org_id, id)
);

create table if not exists pack_version_items (
  org_id text not null,
  pack_id text not null,
  version integer not null,
  item_id text not null,
  change_seq bigint not null,
  primary key (org_id, pack_id, version, item_id),
  foreign key (org_id, pack_id, version) references pack_versions(org_id, pack_id, version),
  foreign key (org_id, change_seq) references item_changes(org_id, seq)
);
create index if not exists pack_version_items_item on pack_version_items (org_id, item_id);
-- 항목의 마지막 글을 남긴 줄 찾기(묶음에 담을 때와 버전을 올릴 때)
create index if not exists item_changes_item on item_changes (org_id, item_id, seq);

-- 에이전트 번호마다 고름: on·off 묶음 켜고 끄기, take 받는 법(auto·check), update·skip 본 버전으로 올리기·건너뛰기, back 앞 버전으로. 덧붙이기만 한다
create table if not exists pack_moves (
  org_id text not null references orgs(id),
  seq bigint not null default nextval('pack_order'),
  agent text not null,
  move text not null check (move in ('on', 'off', 'take', 'update', 'skip', 'back')),
  pack_id text,
  version integer,
  take text check (take in ('auto', 'check')),
  by text,
  by_number text,
  at timestamptz not null default clock_timestamp(),
  primary key (org_id, seq),
  foreign key (org_id, pack_id) references packs(org_id, id),
  check ((move = 'take') = (take is not null) and (move = 'take') = (pack_id is null)),
  check ((move in ('update', 'skip', 'back')) = (version is not null))
);
create index if not exists pack_moves_agent on pack_moves (org_id, agent, seq);

do $$ declare t text; begin
  foreach t in array array['packs', 'pack_versions', 'pack_version_items', 'pack_moves'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists org_own on %I', t);
    execute format($p$create policy org_own on %I using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true))$p$, t);
  end loop;
end $$;
grant select, insert, update on packs to neuron_app;
grant select, insert on pack_versions, pack_version_items, pack_moves to neuron_app;

-- 묶음에 든 글이 바뀌면 버전이 저절로 하나 오른다. 항목을 쓰는 길이 여럿이라 그 모두가 남기는 바뀐 기록에 건다.
-- 커밋 때 한 번(deferred) 돈다: 한 거래가 여러 글을 고쳐도 첫 줄이 모두 담은 버전 하나를 만들고, 나머지 줄은 다른 글이 없어 지나간다.
-- 글(종류·줄·몸)이 그대로인 다시 쓰기(범위만 바꿈)는 버전을 올리지 않는다. 부르는 쪽 권한으로 돈다(행 보안 그대로)
create or replace function neuron_pack_bump() returns trigger
language plpgsql set search_path = public as $$
declare
  was text := current_setting('neuron.org', true);
  p record;
begin
  perform set_config('neuron.org', new.org_id, true);
  for p in
    select i.pack_id, i.version from pack_version_items i
    where i.org_id = new.org_id and i.item_id = new.item_id
      and i.version = (select max(v.version) from pack_versions v where v.org_id = i.org_id and v.pack_id = i.pack_id)
  loop
    if exists (
      select 1 from pack_version_items i
        join item_changes o on o.org_id = i.org_id and o.seq = i.change_seq
        join lateral (select c.after from item_changes c where c.org_id = i.org_id and c.item_id = i.item_id and c.after ? 'rev' order by c.seq desc limit 1) n on true
      where i.org_id = new.org_id and i.pack_id = p.pack_id and i.version = p.version
        and (n.after - 'rev' - 'scope') is distinct from (o.after - 'rev' - 'scope')
    ) then
      insert into pack_versions(org_id, pack_id, version, by, by_number) values (new.org_id, p.pack_id, p.version + 1, new."by", new.by_number);
      insert into pack_version_items(org_id, pack_id, version, item_id, change_seq)
        select i.org_id, i.pack_id, p.version + 1, i.item_id,
          (select c.seq from item_changes c where c.org_id = i.org_id and c.item_id = i.item_id and c.after ? 'rev' order by c.seq desc limit 1)
        from pack_version_items i where i.org_id = new.org_id and i.pack_id = p.pack_id and i.version = p.version;
    end if;
  end loop;
  perform set_config('neuron.org', coalesce(was, ''), true);
  return null;
end $$;
drop trigger if exists pack_bump on item_changes;
create constraint trigger pack_bump after insert on item_changes deferrable initially deferred
  for each row when (new.after ? 'rev') execute function neuron_pack_bump();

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
  foreach t in array array['pack_moves', 'pack_version_items', 'pack_versions', 'packs', 'render_fills', 'bundle_receipts', 'bundle_items', 'bundle_versions', 'bundles', 'proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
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
