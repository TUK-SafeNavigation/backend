-- 길찾기 함수

-- 누른 곳에서 가장 가까운 교차점. 500m 안에 없으면 비어 있다.
CREATE OR REPLACE FUNCTION nearest_node(lng float8, lat float8) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT n.node_id
  FROM road_node n, (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(lng, lat), 4326), 5179) AS geom) here
  WHERE ST_DWithin(n.geom, here.geom, 500)
  ORDER BY n.geom <-> here.geom
  LIMIT 1
$$;

-- 길 하나를 찾아 지나가는 구간을 순서대로 돌려준다.
--   비용 = 길이 × (1 + λ × (1 − 안심 점수))
--   avoid에 든 구간은 1.5배 비싸게 한다 (다른 길을 찾을 때)
--   비용이 길이보다 작아지지 않아야 A*가 맞는 답을 준다. 그래서 깎아 주는 규칙은 넣지 않는다.
SET client_min_messages = warning;
DROP FUNCTION IF EXISTS find_route;           -- 돌려주는 칸을 바꿔도 다시 만들 수 있게 지우고 만든다
CREATE FUNCTION find_route(
  from_node bigint, to_node bigint, lambda float8, model text, margin_m float8, avoid bigint[] DEFAULT '{}')
RETURNS TABLE (step int, edge_id bigint, length_m float8, score float8, geom geometry)
LANGUAGE sql STABLE AS $$
  SELECT r.path_seq, e.edge_id, e.length_m, s.score,
         CASE WHEN r.node = e.source THEN e.geom ELSE ST_Reverse(e.geom) END      -- 걷는 방향으로 맞춘다
  FROM pgr_aStar(
    format(
      'SELECT e.edge_id AS id, e.source, e.target, e.x1, e.y1, e.x2, e.y2,
              e.length_m * (1 + %s * (1 - s.score)) * CASE WHEN e.edge_id = ANY (%L::bigint[]) THEN 1.5 ELSE 1 END AS cost
       FROM road_edge e JOIN edge_score s ON s.edge_id = e.edge_id AND s.model_version = %L
       WHERE e.geom && %L::geometry',
      lambda, avoid, model,
      (SELECT ST_Expand(ST_Envelope(ST_Collect(n.geom)), margin_m) FROM road_node n WHERE n.node_id IN (from_node, to_node))),
    from_node, to_node, directed => false, heuristic => 4) r                      -- 4 = 직선거리
  JOIN road_edge e ON e.edge_id = r.edge
  JOIN edge_score s ON s.edge_id = e.edge_id AND s.model_version = model
$$;
