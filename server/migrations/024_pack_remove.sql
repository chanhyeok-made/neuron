-- 치운 묶음: 줄을 지우지 않고 치운 때와 치운 이를 남긴다(버전과 에이전트의 고름이 이 줄을 가리킨다). 비면 쓰는 묶음이다.
-- 여러 번 돌려도 같다 @intent principle:data.no-loss@1 principle:data.safe-migrations@1
alter table packs add column if not exists removed_at timestamptz;
alter table packs add column if not exists removed_by text;
alter table packs add column if not exists removed_by_number text;
