#!/bin/bash
# 라우팅 표를 새로 만들고, 정제 데이터를 넣고, 안심 점수를 계산한다.
# 실행: npm run db:setup  (몇 번을 다시 실행해도 된다. 라우팅 표만 지우고 다시 만든다)
set -euo pipefail
cd "$(dirname "$0")"
DATA_DIR="${DATA_DIR:-/data}"
run() { psql -X -q -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-postgres}" "$@"; }
SQL="$PWD/sql"

echo "1/4 표 만들기"
run -c "SET client_min_messages = warning" -c "DROP TABLE IF EXISTS edge_score, edge_coverage, score_item, score_model, road_edge, road_node, cctv, facility, dataset_version CASCADE"
run -f "$SQL/01_tables.sql"
echo "2/4 데이터 넣기"
(cd "$DATA_DIR" && run -f "$SQL/02_load.sql")
echo "3/4 안심 점수 계산하기 (10초 안팎)"
run -f "$SQL/03_score.sql"
echo "4/4 길찾기 함수 만들기"
run -f "$SQL/04_route.sql"
run -f "$SQL/05_summary.sql"
echo "끝났습니다."
