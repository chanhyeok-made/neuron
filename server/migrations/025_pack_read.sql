-- 켠 묶음을 읽는 법: always 늘 읽기(세션마다 전문), find 필요할 때 찾기(제목만). 켜기(on)의 줄에만 적고, 비면 고르지 않은 것이다(처음 켤 때는 늘 읽기, 이미 켠 묶음은 그대로).
-- 옛 판의 서버는 이 칸을 모르고, 이미 켠 묶음의 on 줄은 그냥 지나간다. 여러 번 돌려도 같다 @intent principle:data.safe-migrations@1 principle:code.api-compat@1
alter table pack_moves add column if not exists read text check (read is null or (move = 'on' and read in ('always', 'find')));
