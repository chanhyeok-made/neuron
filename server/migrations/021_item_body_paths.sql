-- 원천 읽기(POST /v1/store op=read)가 몸의 길로 항목을 찾을 때 쓰는 색인: 원천 행 id(body.row.id), 위 문서(body.parent·body.doc·body.row.doc), 범위(scope_id).
-- 색인이 없어 찾을 때마다 조직 항목을 모두 훑고 몸(jsonb)을 풀었다: 몰림 때 풀 대기 0인데 질의 8~15회가 ~1초 걸렸다(2026-12-25, v0.661.2 뒤 24시간 느림 2517줄).
-- 더하기만 한다(여러 번 돌려도 같다). 마이그레이션이 트랜잭션 안이라 concurrently는 못 쓰고, 항목 표가 작아 쓰기 잠금은 짧다 @intent principle:data.safe-migrations@1
create index if not exists items_row_id on items (org_id, ((body->'row'->>'id')));
create index if not exists items_parent on items (org_id, ((body->>'parent')));
create index if not exists items_doc on items (org_id, ((body->>'doc')));
create index if not exists items_row_doc on items (org_id, ((body->'row'->>'doc')));
create index if not exists items_scope on items (org_id, scope_id);
