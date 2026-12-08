-- 바닥: 조직·범위·열쇠·항목·바뀐 기록. 모든 행에 조직 id가 있고, 행 보안이 조직 하나만 보게 막는다.
-- 앱은 요청마다 트랜잭션 안에서 neuron.org(조직)나 neuron.key(열쇠 해시)를 정하고, 정책이 그 값만 통과시킨다.
-- FORCE: 표 주인도 정책을 따른다(슈퍼유저만 우회). 앱 역할 neuron_app은 표 주인이 아니고 BYPASSRLS가 없다.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'neuron_app') then create role neuron_app nologin; end if;
end $$;

create table if not exists orgs (
  id text primary key,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table if not exists scopes (
  org_id text not null references orgs(id),
  id text not null,
  parent_id text,
  owner text,
  primary key (org_id, id),
  foreign key (org_id, parent_id) references scopes(org_id, id)
);

create table if not exists keys (
  org_id text not null references orgs(id),
  id text not null,
  key_hash text not null unique,
  scope_id text,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (org_id, id)
);

create table if not exists items (
  org_id text not null references orgs(id),
  id text not null,
  kind text not null,
  scope_id text,
  rev integer not null default 1,
  line text not null default '',
  body jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (org_id, id)
);

create table if not exists item_changes (
  org_id text not null references orgs(id),
  seq bigint generated always as identity,
  item_id text not null,
  before jsonb,
  after jsonb,
  why text,
  by text,
  at timestamptz not null default now(),
  primary key (org_id, seq)
);

alter table orgs enable row level security;
alter table orgs force row level security;
drop policy if exists org_own on orgs;
create policy org_own on orgs using (id = current_setting('neuron.org', true)) with check (id = current_setting('neuron.org', true));

-- 열쇠는 제 조직 안에서, 또는 들고 온 열쇠의 해시 하나로만 보인다(열쇠로 조직을 찾는 길)
alter table keys enable row level security;
alter table keys force row level security;
drop policy if exists key_own on keys;
create policy key_own on keys
  using (org_id = current_setting('neuron.org', true) or key_hash = current_setting('neuron.key', true))
  with check (org_id = current_setting('neuron.org', true));

do $$ declare t text; begin
  foreach t in array array['scopes', 'items', 'item_changes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists org_own on %I', t);
    execute format($p$create policy org_own on %I using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true))$p$, t);
  end loop;
end $$;

grant select, insert, update on orgs, scopes, keys, items to neuron_app;
grant select, insert on item_changes to neuron_app;
grant usage, select on all sequences in schema public to neuron_app;
alter default privileges in schema public grant usage, select on sequences to neuron_app;
