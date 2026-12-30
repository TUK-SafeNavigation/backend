-- 잘 들어갔는지 확인
SELECT version AS "데이터 버전",
       (SELECT count(*) FROM road_node) AS "교차점",
       (SELECT count(*) FROM road_edge) AS "도로 구간",
       (SELECT count(*) FROM cctv) AS "CCTV",
       (SELECT count(*) FROM facility WHERE type = 'EMERGENCY_BELL') AS "방범벨",
       (SELECT count(*) FROM facility WHERE type = 'POLICE') AS "경찰서",
       (SELECT count(*) FROM facility WHERE type = 'FIRE') AS "소방서",
       (SELECT count(*) FROM facility WHERE type = 'SECURITY_LIGHT') AS "보안등 (추후 추가)"
FROM dataset_version WHERE is_active;

SELECT s.model_version AS "점수 공식", m.is_active AS "사용",
       (SELECT string_agg(format('%s %s점(%sm)', type, 100 * weight, radius_m), ' + ' ORDER BY weight DESC)
        FROM score_item WHERE model_version = s.model_version) AS "계산",
       round((100 * sum(s.score * e.length_m) / sum(e.length_m))::numeric, 1) AS "평균 점수"
FROM edge_score s JOIN road_edge e USING (edge_id) JOIN score_model m ON m.version = s.model_version
GROUP BY 1, 2 ORDER BY 2 DESC;
