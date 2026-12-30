-- 정제 데이터 넣기. data 폴더에서 실행한다. CSV를 임시 표에 담은 뒤 좌표를 미터로 바꿔 옮긴다.
BEGIN;

CREATE TEMP TABLE manifest_line (n serial, line text);
\copy manifest_line (line) FROM 'manifest.json' WITH (FORMAT csv, DELIMITER E'\x01', QUOTE E'\x02', ENCODING 'UTF8')
INSERT INTO dataset_version (version, manifest, is_active)
SELECT m ->> 'version', m, true
FROM (SELECT string_agg(line, E'\n' ORDER BY n)::jsonb AS m FROM manifest_line) t;

CREATE TEMP TABLE node_csv (node_id bigint, lon float8, lat float8);
\copy node_csv FROM 'road_node.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
INSERT INTO road_node
SELECT node_id, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 5179) FROM node_csv;

CREATE TEMP TABLE edge_csv (edge_id bigint, source bigint, target bigint, osm_way_id bigint, highway text, name text, wkt text);
\copy edge_csv FROM 'road_edge.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
INSERT INTO road_edge
SELECT edge_id, source, target, osm_way_id, highway, name, ST_Length(g),
       ST_X(ST_StartPoint(g)), ST_Y(ST_StartPoint(g)), ST_X(ST_EndPoint(g)), ST_Y(ST_EndPoint(g)), g
FROM (SELECT *, ST_Transform(ST_GeomFromText(wkt, 4326), 5179) AS g FROM edge_csv) e;

CREATE TEMP TABLE cctv_csv (cctv_id text, city text, purpose text, address text, camera_count int, view_type text, view_text text,
                            range_m float8, lat float8, lon float8, source text, source_ids text, reference_date date, note text);
\copy cctv_csv FROM 'cctv.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
INSERT INTO cctv
SELECT cctv_id, city, purpose, address, camera_count, view_type, range_m, source, source_ids, reference_date,
       ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 5179)
FROM cctv_csv;

CREATE TEMP TABLE facility_csv (facility_id text, type text, city text, name text, address text, agency text, operating_info text,
                                lat float8, lon float8, source text, source_id text, reference_date date, note text);
\copy facility_csv FROM 'facility.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
INSERT INTO facility
SELECT facility_id, type, city, name, address, agency, operating_info, source, source_id, reference_date, note,
       ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 5179)
FROM facility_csv;

COMMIT;
ANALYZE;
