-- 안심 점수를 작은 예제 도로에서 손으로 계산한 값과 비교한다.
BEGIN;
SET LOCAL client_min_messages = warning;
CREATE SCHEMA score_test;
SET LOCAL search_path = score_test, public;       -- 진짜 표는 건드리지 않는다
\ir ../sql/01_tables.sql

INSERT INTO road_node VALUES
  (1, 'SRID=5179;POINT(950000 1950000)'), (2, 'SRID=5179;POINT(950100 1950000)'),
  (3, 'SRID=5179;POINT(950000 1950200)'), (4, 'SRID=5179;POINT(950100 1950200)');
INSERT INTO road_edge
SELECT v.id, v.s, v.t, 0, 'residential', NULL, 100, ST_X(a.geom), ST_Y(a.geom), ST_X(b.geom), ST_Y(b.geom), ST_MakeLine(a.geom, b.geom)
FROM (VALUES (1, 1, 2), (2, 3, 4)) AS v (id, s, t)             -- 100m 길 두 개. 200m 떨어져 나란하다
JOIN road_node a ON a.node_id = v.s JOIN road_node b ON b.node_id = v.t;
INSERT INTO cctv VALUES
  ('사방1',   '시흥시', '방범', NULL, 1, 'AROUND',  30, '시험', '1', '2026-01-01', 'SRID=5179;POINT(950000 1950000)'),
  ('사방2',   '시흥시', '방범', NULL, 1, 'AROUND',  30, '시험', '2', '2026-01-01', 'SRID=5179;POINT(950000 1950000)'),
  ('방향모름', '시흥시', '방범', NULL, 1, 'UNKNOWN', 30, '시험', '3', '2026-01-01', 'SRID=5179;POINT(950100 1950000)');
INSERT INTO facility (facility_id, type, city, name, source, source_id, reference_date, geom) VALUES
  ('방범벨', 'EMERGENCY_BELL', '시흥시', '시험', '시험', '1', '2026-01-01', 'SRID=5179;POINT(950090 1950000)'),
  ('경찰서', 'POLICE',         '시흥시', '시험', '시험', '1', '2026-01-01', 'SRID=5179;POINT(950000 1950290)'),
  ('소방서', 'FIRE',           '시흥시', '시험', '시험', '1', '2026-01-01', 'SRID=5179;POINT(960000 1950000)'),
  ('보안등', 'SECURITY_LIGHT', '시흥시', '시험', '시험', '1', '2026-01-01', 'SRID=5179;POINT(950050 1950000)');

\ir ../sql/03_score.sql

-- 보안등을 넣은 공식 (추후 추가 예정). 시설 자료와 score_item 한 줄만 있으면 계산된다
INSERT INTO score_model VALUES ('보안등까지', 0.5, false), ('비중 틀림', 0.5, false);
INSERT INTO score_item VALUES ('보안등까지', 'CCTV', 0.8, 30), ('보안등까지', 'SECURITY_LIGHT', 0.2, 15), ('비중 틀림', 'CCTV', 0.9, 30);
SELECT calculate_edge_score('보안등까지');

DO $$
DECLARE
  first_road jsonb; second_road jsonb; with_lamp jsonb;
  score_of text := 'SELECT score FROM edge_score WHERE edge_id = $1 AND model_version = $2';
  ratios_of text := 'SELECT jsonb_object_agg(type, ratio) FROM edge_coverage WHERE edge_id = $1 AND model_version = $2';
  model text := (SELECT version FROM score_model WHERE is_active);
  score float8;
BEGIN
  EXECUTE ratios_of INTO first_road USING 1, model;
  EXECUTE ratios_of INTO second_road USING 2, model;

  -- 첫째 길 100m = 점 11개(0, 10, ..., 100m)
  -- 사방 CCTV는 0~30m의 점 4개에 1점. 같은 자리에 두 대가 있어도 한 번만 센다
  -- 방향을 모르는 CCTV는 70~100m의 점 4개에 0.5점 → (4 + 2) / 11
  ASSERT abs((first_road ->> 'CCTV')::float8 - 6 / 11.0) < 1e-9, format('CCTV 비율이 %s', first_road ->> 'CCTV');
  -- 방범벨은 90m 자리에서 50m 안 → 40~100m의 점 7개
  ASSERT abs((first_road ->> 'EMERGENCY_BELL')::float8 - 7 / 11.0) < 1e-9, format('방범벨 비율이 %s', first_road ->> 'EMERGENCY_BELL');
  -- 경찰서는 옆으로 290m 떨어져 있어, 300m 안에 드는 점은 0~70m의 8개
  ASSERT abs((first_road ->> 'POLICE')::float8 - 8 / 11.0) < 1e-9, format('경찰서 비율이 %s', first_road ->> 'POLICE');
  ASSERT (first_road ->> 'FIRE')::float8 = 0, '소방서는 멀어서 0이어야 한다';
  EXECUTE score_of INTO score USING 1, model;
  ASSERT abs(score - (0.7 * 6 + 0.15 * 7 + 0.1 * 8) / 11.0) < 1e-9, format('첫째 길 점수가 %s', score);

  EXECUTE score_of INTO score USING 2, model;
  ASSERT (second_road ->> 'POLICE')::float8 = 1 AND abs(score - 0.1) < 1e-9, '둘째 길은 경찰서만 닿아 0.1이어야 한다';

  ASSERT NOT first_road ? 'SECURITY_LIGHT', '보안등은 아직 점수에 들어가지 않는다';
  EXECUTE ratios_of INTO with_lamp USING 1, '보안등까지';
  ASSERT abs((with_lamp ->> 'SECURITY_LIGHT')::float8 - 3 / 11.0) < 1e-9, '보안등은 40, 50, 60m의 점 3개에 닿는다';

  BEGIN
    PERFORM calculate_edge_score('비중 틀림');
    ASSERT false, '비중을 다 더해 1이 아니면 계산하지 않아야 한다';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
END
$$;
ROLLBACK;
