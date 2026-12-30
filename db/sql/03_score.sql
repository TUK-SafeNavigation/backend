-- 안심 점수. 구간마다 시설이 닿는 비율을 종류별로 구하고, 공식의 비중대로 더한다.

CREATE OR REPLACE FUNCTION calculate_edge_score(model text) RETURNS void
LANGUAGE plpgsql SET client_min_messages = warning AS $$
BEGIN
  IF abs(coalesce((SELECT sum(weight) FROM score_item WHERE model_version = model), 0) - 1) > 1e-9 THEN
    RAISE EXCEPTION '% 공식의 비중을 다 더한 값이 1이 아니다', model;
  END IF;
  DELETE FROM edge_score WHERE model_version = model;
  DELETE FROM edge_coverage WHERE model_version = model;

  -- ① 도로를 10m마다 점으로 나눈다
  DROP TABLE IF EXISTS sample_point, hit;
  CREATE TEMP TABLE sample_point ON COMMIT DROP AS
  SELECT row_number() OVER () AS id, e.edge_id, ST_LineInterpolatePoint(e.geom, i / n) AS geom
  FROM road_edge e
  CROSS JOIN LATERAL (SELECT greatest(1, ceil(e.length_m / 10)) AS n) k
  CROSS JOIN LATERAL generate_series(0, k.n::int) AS i;
  CREATE INDEX ON sample_point USING gist (geom);
  ANALYZE sample_point;

  -- ② 시설이 닿는 점. 같은 종류가 여러 개 겹치면 가장 큰 값 하나만 쓴다
  CREATE TEMP TABLE hit ON COMMIT DROP AS
  SELECT t.type, p.id, max(CASE WHEN f.is_partial THEN m.partial_value ELSE 1 END) AS value
  FROM score_model m
  JOIN score_item t ON t.model_version = m.version
  JOIN safety_facility f ON f.type = t.type
  JOIN sample_point p ON ST_DWithin(p.geom, f.geom, least(f.range_m, t.radius_m))
  WHERE m.version = model
  GROUP BY t.type, p.id;
  ANALYZE hit;

  -- ③ 구간마다 종류별로 닿는 비율
  INSERT INTO edge_coverage (edge_id, model_version, type, ratio)
  SELECT p.edge_id, model, t.type, avg(coalesce(h.value, 0))
  FROM score_item t
  CROSS JOIN sample_point p
  LEFT JOIN hit h ON h.type = t.type AND h.id = p.id
  WHERE t.model_version = model
  GROUP BY p.edge_id, t.type;

  -- ④ 비중대로 더한다 (least는 소수 계산 오차로 1을 아주 조금 넘는 것을 막는다)
  INSERT INTO edge_score (edge_id, model_version, score)
  SELECT c.edge_id, model, least(1, sum(t.weight * c.ratio))
  FROM edge_coverage c JOIN score_item t USING (model_version, type)
  WHERE c.model_version = model
  GROUP BY c.edge_id;
END
$$;

-- 시험할 공식. is_active가 true인 공식을 API가 쓴다.
INSERT INTO score_model (version, partial_value, is_active) VALUES
  ('cctv70-bell15-police10-fire5-v0', 0.5, true),
  ('cctv100-v0',                      0.5, false);      -- 비교용. CCTV만으로 계산한다

-- 공식에 들어가는 시설과 비중, 거리. 한 공식의 비중을 다 더하면 1이어야 한다.
-- 보안등(SECURITY_LIGHT)은 추후 추가 예정이다. 넣는 방법은 README에 있다.
INSERT INTO score_item (model_version, type, weight, radius_m) VALUES
  ('cctv70-bell15-police10-fire5-v0', 'CCTV',           0.70,  30),
  ('cctv70-bell15-police10-fire5-v0', 'EMERGENCY_BELL', 0.15,  50),
  ('cctv70-bell15-police10-fire5-v0', 'POLICE',         0.10, 300),
  ('cctv70-bell15-police10-fire5-v0', 'FIRE',           0.05, 300),
  ('cctv100-v0',                      'CCTV',           1.00,  30);

SELECT calculate_edge_score(version) FROM score_model \g /dev/null
ANALYZE edge_coverage;
ANALYZE edge_score;
