-- 승인 정책과 제안(설계 판 2 2절, 걸음 1c). 저장하는 것은 사실뿐이다: 구성원·역할·정책 줄·제안(고른 줄을 그때 그대로)·표·사건.
-- "지금 누구 차례인가"는 저장하지 않고 이 사실과 지금 시각에서 계산한다(server/src/policy.ts turnOf).
-- 조직 범위(맨 위)는 범위 표에 행이 없고 scope = ''로 적는다.

alter table keys add column if not exists who text;
alter table orgs add column if not exists policy_at timestamptz;

create table if not exists members (
  org_id text not null references orgs(id),
  who text not null,
  kind text not null check (kind in ('person', 'agent')),
  primary key (org_id, who)
);

create table if not exists roles (
  org_id text not null references orgs(id),
  scope text not null default '',
  who text not null,
  role text not null check (role in ('owner', 'admin', 'edit', 'read')),
  primary key (org_id, scope, who),
  foreign key (org_id, who) references members(org_id, who)
);

create table if not exists policy_lines (
  org_id text not null references orgs(id),
  scope text not null default '',
  id text not null,
  match jsonb not null default '{}'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  primary key (org_id, scope, id)
);

-- 제안: line은 고를 때의 줄 그대로(정책이 나중에 바뀌어도 이 제안의 단계는 그대로), blocked는 막힌 까닭(맞는 줄 없음 등)
create table if not exists proposals (
  org_id text not null references orgs(id),
  id text not null,
  scope text not null,
  action text not null,
  kind text not null,
  tags jsonb not null default '[]'::jsonb,
  payload jsonb not null,
  origin jsonb not null,
  by text not null,
  policy_scope text,
  line jsonb,
  blocked text,
  created_at timestamptz not null default clock_timestamp(),
  primary key (org_id, id)
);

-- 표 하나: 누가·언제·무엇을(받음·돌려보냄)·왜, 조직 주인이 대신 정했나, 그때 필요한 수(need, 지날 수 없으면 null)
create table if not exists proposal_votes (
  org_id text not null references orgs(id),
  seq bigint generated always as identity,
  proposal_id text not null,
  stage integer not null,
  who text not null,
  decision text not null check (decision in ('approve', 'reject')),
  why text,
  on_behalf boolean not null default false,
  need integer,
  at timestamptz not null default clock_timestamp(),
  primary key (org_id, seq),
  unique (org_id, proposal_id, stage, who),
  foreign key (org_id, proposal_id) references proposals(org_id, id)
);

-- 사건: 틀은 "승인 바람"(wanted) 같은 사건만 내고, 사람·에이전트에게 닿게 하는 것은 그 사건을 받는 쪽이 한다
create table if not exists events (
  org_id text not null references orgs(id),
  seq bigint generated always as identity,
  kind text not null,
  proposal_id text not null,
  stage integer not null default -1,
  data jsonb not null default '{}'::jsonb,
  at timestamptz not null default clock_timestamp(),
  primary key (org_id, seq),
  unique (org_id, proposal_id, kind, stage)
);

-- 다음 기한: 시각이 와야 일어나는 일(기한 지남)만 쓸기가 찾는다. 쓸기는 조직을 모르고 들어오므로 읽기는 모든 조직에 열려 있다(조직 id·제안 id·시각만 있다)
create table if not exists proposal_due (
  org_id text not null references orgs(id),
  proposal_id text not null,
  due_at timestamptz not null,
  primary key (org_id, proposal_id)
);

do $$ declare t text; begin
  foreach t in array array['members', 'roles', 'policy_lines', 'proposals', 'proposal_votes', 'events', 'proposal_due'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists org_own on %I', t);
    execute format($p$create policy org_own on %I using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true))$p$, t);
  end loop;
end $$;
drop policy if exists due_sweep on proposal_due;
create policy due_sweep on proposal_due for select using (true);

grant select, insert, update, delete on members, roles, policy_lines, proposal_due to neuron_app;
grant select, insert on proposals, proposal_votes, events to neuron_app;
