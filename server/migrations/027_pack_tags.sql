-- 묶음에 저절로 담는 태그: 글에 이 태그가 새로 붙으면 그 글이 든 새 버전이 선다(server/src/packs.ts takeTagged). 비면 손으로 고른 것만 있는 묶음이다.
-- 어느 글이 태그로 들어왔는지는 따로 적지 않는다: 들어온 뒤에는 손으로 고른 것과 같고, 빼면 다시 들어오지 않는다.
-- 이번 거래가 쓴 바뀐 기록만 읽으려고 at(거래가 시작한 때)에 색인을 둔다. 여러 번 돌려도 같다 @intent principle:data.facts-only@1 principle:data.safe-migrations@1
-- tags_rev는 태그를 고친 횟수: 태그만 바꾸면 버전이 오르지 않아, 둘이 같이 고치면 먼저 고친 것이 덮이는 것을 이것으로 막는다. tagged는 태그가 글을 들여 선 버전인가
alter table packs add column if not exists tags text[] not null default '{}';
alter table packs add column if not exists tags_rev integer not null default 0;
alter table pack_versions add column if not exists tagged boolean not null default false;
create index if not exists item_changes_at on item_changes (org_id, at);
