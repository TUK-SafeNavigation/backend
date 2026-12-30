#!/bin/bash
# SQL 시험. 실행: npm run db:test  (끝나면 되돌리므로 데이터는 바뀌지 않는다)
set -euo pipefail
cd "$(dirname "$0")"
for file in score.sql route.sql; do
  psql -X -q -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-postgres}" -o /dev/null -f "$file"
  echo "통과: $file"
done
