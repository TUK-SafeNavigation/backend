-- 도로가 제대로 이어졌는지, A*가 가장 싼 길을 찾는지 확인한다. npm run db:setup 뒤에 실행한다.
BEGIN;
DO $$
DECLARE
  wrong int;
BEGIN
  SELECT count(*) INTO wrong
  FROM road_edge e JOIN road_node a ON a.node_id = e.source JOIN road_node b ON b.node_id = e.target
  WHERE NOT ST_DWithin(ST_StartPoint(e.geom), a.geom, 0.01) OR NOT ST_DWithin(ST_EndPoint(e.geom), b.geom, 0.01);
  ASSERT wrong = 0, format('양 끝이 교차점과 다른 구간 %s개', wrong);

  SELECT count(*) INTO wrong FROM edge_score s JOIN score_model m ON m.version = s.model_version WHERE m.is_active;
  ASSERT wrong = (SELECT count(*) FROM road_edge), '점수가 없는 구간이 있다';
END
$$;

-- 교차점 20쌍 × λ 4개 = 80번, 전부 뒤져 보는 다익스트라와 비용을 비교한다
CREATE TEMP TABLE compared ON COMMIT DROP AS
WITH model AS (SELECT version FROM score_model WHERE is_active),
pair AS (
  SELECT a.node_id AS from_node, b.node_id AS to_node, ST_Expand(ST_Envelope(ST_Collect(a.geom, b.geom)), 500) AS area
  FROM (SELECT * FROM road_node ORDER BY md5(node_id::text) LIMIT 20) a
  CROSS JOIN LATERAL (
    SELECT * FROM road_node n WHERE ST_DWithin(n.geom, a.geom, 2000) AND NOT ST_DWithin(n.geom, a.geom, 500)
    ORDER BY md5(n.node_id::text || a.node_id::text) LIMIT 1) b
)
SELECT (SELECT sum(r.length_m * (1 + lambda * (1 - r.score)))
        FROM find_route(from_node, to_node, lambda, model.version, 500) r) AS a_star,
       (SELECT sum(cost) FROM pgr_dijkstra(format(
          'SELECT e.edge_id AS id, e.source, e.target, e.length_m * (1 + %s * (1 - s.score)) AS cost
           FROM road_edge e JOIN edge_score s ON s.edge_id = e.edge_id AND s.model_version = %L WHERE e.geom && %L::geometry',
          lambda, model.version, area), from_node, to_node, directed => false)) AS dijkstra
FROM model, pair, unnest(ARRAY[0, 1, 4, 16]::float8[]) AS lambda;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM compared) = 80, '비교한 횟수가 80번이 아니다';
  ASSERT (SELECT count(a_star) FROM compared) > 60, '길을 찾지 못한 쌍이 너무 많다';
  ASSERT NOT EXISTS (SELECT 1 FROM compared WHERE abs(a_star - dijkstra) > 0.01 OR (a_star IS NULL) <> (dijkstra IS NULL)),
         'A*와 다익스트라의 비용이 다르다';
END
$$;
ROLLBACK;
