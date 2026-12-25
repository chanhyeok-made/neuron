-- 원천 읽기가 몸의 길(body.row.id·body.parent·body.doc·body.row.doc)로 찾는 값을 저장 생성 칸으로 꺼내 색인한다.
-- 021의 식 색인은 운영에서 쓰이지 않았다: 앱 역할은 행 보안(FORCE RLS) 아래라, 플래너가 leakproof가 아닌 jsonb 함수(->·->>)의 조건을
-- 보안 조건 앞의 색인 조건으로 못 쓰고 조직 항목을 모두 훑으며 거른다(EXPLAIN로 확인, 2026-12-25: DB 로그에 1줄 찾기 200~250ms).
-- 칸 비교(text =)는 leakproof라 행 보안 아래에서도 색인 조건이 된다. 값은 DB가 body에서만 만들어 어긋날 수 없고, 앱은 이 칸을 쓰지 않는다(찾기 조건에만 쓴다)
-- 여러 번 돌려도 같다. 칸 더하기는 표를 한 번 다시 쓰지만 항목 표가 작아 잠금이 짧다 @intent principle:data.safe-migrations@1
alter table items add column if not exists body_row_id text generated always as ((body->'row'->>'id')) stored;
alter table items add column if not exists body_parent text generated always as ((body->>'parent')) stored;
alter table items add column if not exists body_doc text generated always as ((body->>'doc')) stored;
alter table items add column if not exists body_row_doc text generated always as ((body->'row'->>'doc')) stored;
create index if not exists items_body_row_id on items (org_id, body_row_id);
create index if not exists items_body_parent on items (org_id, body_parent);
create index if not exists items_body_doc on items (org_id, body_doc);
create index if not exists items_body_row_doc on items (org_id, body_row_doc);
-- 행 보안 아래에서 쓰이지 않는 021의 식 색인은 쓰기 값만 들어 걷는다(items_scope는 칸 색인이라 남긴다)
drop index if exists items_row_id;
drop index if exists items_parent;
drop index if exists items_doc;
drop index if exists items_row_doc;
