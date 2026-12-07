#!/usr/bin/env bash
# Chạy một câu SQL trên cơ sở dữ liệu đang dùng (PostgreSQL hoặc SQL Server trên Azure),
# qua Prisma Client trong container đang phục vụ: không cần cài thêm công cụ, không in mật khẩu.
#   ./scripts/db-query.sh "SELECT @@VERSION AS phien_ban"
#   ./scripts/db-query.sh "SELECT TOP 5 id, title, createdAt FROM Article ORDER BY id DESC"
#   ./scripts/db-query.sh "UPDATE [User] SET role = 'admin' WHERE email = 'ban@vi-du.com'"
set -euo pipefail
cd "$(dirname "$0")/.."
SQL="${1:?Cách dùng: ./scripts/db-query.sh \"<câu SQL>\"}"
APP=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf)
docker exec -w /app/api -e SQL="$SQL" "$APP" node -e '
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
const sql = process.env.SQL;
const show = (v) => typeof v === "bigint" ? Number(v)
  : v instanceof Date ? v.toISOString().replace("T", " ").slice(0, 19)
  : Buffer.isBuffer(v) ? `<${v.length} byte>` : v;
const run = /^\s*(select|with)\b/i.test(sql) ? p.$queryRawUnsafe(sql) : p.$executeRawUnsafe(sql);
run.then((r) => {
    if (Array.isArray(r)) {
      console.table(r.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, show(v)]))));
      console.log(r.length + " dòng");
    } else console.log("Số dòng bị ảnh hưởng:", r);
  })
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => p.$disconnect());'
