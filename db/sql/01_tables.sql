-- 표 만들기. 위치는 모두 EPSG:5179(미터)로 저장한다.

CREATE TABLE dataset_version (              -- 어떤 데이터로 만들었는지
  version    text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  manifest   jsonb NOT NULL,                -- 원본 파일 이름, 출처, 해시, 개수
  is_active  boolean NOT NULL
);
CREATE UNIQUE INDEX ON dataset_version (is_active) WHERE is_active;   -- 쓰는 버전은 하나뿐

CREATE TABLE road_node (                    -- 교차점
  node_id bigint PRIMARY KEY,
  geom    geometry(Point, 5179) NOT NULL
);

CREATE TABLE road_edge (                    -- 교차점과 교차점 사이의 도로 구간
  edge_id    bigint PRIMARY KEY,
  source     bigint NOT NULL REFERENCES road_node,
  target     bigint NOT NULL REFERENCES road_node,
  osm_way_id bigint NOT NULL,               -- 원본 길 번호. 오류를 찾아갈 때 쓴다
  highway    text NOT NULL,                 -- 도로 종류. steps는 계단
  name       text,
  length_m   float8 NOT NULL CHECK (length_m > 0),
  x1 float8 NOT NULL, y1 float8 NOT NULL,   -- 양 끝 좌표. A*가 직선거리를 잴 때 쓴다
  x2 float8 NOT NULL, y2 float8 NOT NULL,
  geom       geometry(LineString, 5179) NOT NULL
);

CREATE TABLE cctv (
  cctv_id        text PRIMARY KEY,
  city           text NOT NULL,
  purpose        text NOT NULL,
  address        text,
  camera_count   int  NOT NULL,             -- 대수일 뿐, 감시 범위가 아니다
  view_type      text NOT NULL CHECK (view_type IN ('AROUND', 'ROAD', 'UNKNOWN')),  -- 사방, 차도용, 방향 모름
  range_m        float8 NOT NULL,           -- 원본에 더 짧게 적혀 있으면 그 거리, 아니면 30m
  source         text NOT NULL,
  source_ids     text NOT NULL,             -- 원본 관리번호. 합친 줄은 번호가 여러 개
  reference_date date NOT NULL,
  geom           geometry(Point, 5179) NOT NULL
);

CREATE TABLE facility (
  facility_id    text PRIMARY KEY,
  type           text NOT NULL CHECK (type IN ('EMERGENCY_BELL', 'POLICE', 'FIRE', 'SECURITY_LIGHT')),   -- SECURITY_LIGHT(보안등)는 추후 추가 예정
  city           text NOT NULL,
  name           text NOT NULL,
  address        text,
  agency         text,
  operating_info text,                      -- 모르면 비운다
  source         text NOT NULL,
  source_id      text NOT NULL,
  reference_date date NOT NULL,
  note           text,                      -- 정제하면서 고친 내용
  geom           geometry(Point, 5179) NOT NULL
);

CREATE VIEW safety_facility AS              -- 점수를 낼 때 CCTV와 나머지 시설을 같은 모양으로 본다
  SELECT cctv_id AS facility_id, 'CCTV' AS type, range_m, view_type <> 'AROUND' AS is_partial, geom FROM cctv
  UNION ALL
  SELECT facility_id, type, NULL, false, geom FROM facility;

CREATE TABLE score_model (                  -- 안심 점수 공식
  version       text PRIMARY KEY,
  partial_value float8 NOT NULL,            -- 차도용이거나 방향을 모르는 CCTV를 얼마로 칠지
  is_active     boolean NOT NULL
);
CREATE UNIQUE INDEX ON score_model (is_active) WHERE is_active;       -- 쓰는 공식은 하나뿐

CREATE TABLE score_item (                   -- 공식에 들어가는 시설. 한 줄이 시설 한 종류다
  model_version text   NOT NULL REFERENCES score_model,
  type          text   NOT NULL,            -- safety_facility의 type
  weight        float8 NOT NULL CHECK (weight > 0),                   -- 비중. 공식마다 다 더하면 1
  radius_m      float8 NOT NULL CHECK (radius_m > 0),                 -- 이 거리 안이면 닿는다고 본다
  PRIMARY KEY (model_version, type)
);

CREATE TABLE edge_coverage (                -- 구간마다 시설이 닿는 비율 (0~1)
  edge_id       bigint NOT NULL REFERENCES road_edge,
  model_version text   NOT NULL,
  type          text   NOT NULL,
  ratio         float8 NOT NULL CHECK (ratio BETWEEN 0 AND 1),
  PRIMARY KEY (edge_id, model_version, type),
  FOREIGN KEY (model_version, type) REFERENCES score_item
);

CREATE TABLE edge_score (                   -- 비율을 비중대로 더한 구간 점수 (0~1)
  edge_id       bigint NOT NULL REFERENCES road_edge,
  model_version text   NOT NULL REFERENCES score_model,
  score         float8 NOT NULL CHECK (score BETWEEN 0 AND 1),
  PRIMARY KEY (edge_id, model_version)
);

CREATE INDEX ON road_node USING gist (geom);
CREATE INDEX ON road_edge USING gist (geom);
CREATE INDEX ON cctv      USING gist (geom);
CREATE INDEX ON facility  USING gist (geom);
