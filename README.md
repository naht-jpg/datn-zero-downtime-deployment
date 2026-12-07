# Hệ thống triển khai ứng dụng không gián đoạn trên nền tảng Docker

Source code đồ án tốt nghiệp **"Nghiên cứu và xây dựng hệ thống triển khai ứng dụng không gián đoạn trên nền tảng Docker"**.

- Sinh viên thực hiện: Trần Minh Nhật – MSSV 1150080068 – Lớp 11CNPM1
- Giảng viên hướng dẫn: ThS. Nguyễn Thanh Truyền
- Khoa Công nghệ Thông tin, Trường Đại học Tài nguyên và Môi trường TP. Hồ Chí Minh
- Hệ thống đang chạy: https://datn.nhatdev.site (Grafana để theo dõi: https://datn.nhatdev.site/grafana/)

## Giới thiệu

Cách cập nhật thông thường với ứng dụng Docker là dừng container cũ rồi tạo container mới. Trong lúc container mới khởi động, mọi request đều lỗi; nếu phiên bản mới có lỗi, ứng dụng hỏng cho tới khi có người phát hiện và sửa tay.

Đồ án xây dựng một hệ thống triển khai gọn nhẹ, chạy trên **một máy chủ** với Docker Compose và script Bash, không cần Kubernetes:

- **Blue-Green với Nginx:** hai phiên bản chạy song song, kiểm tra xong mới chuyển lưu lượng, bản cũ luôn được giữ làm dự phòng.
- **Tự kiểm tra trước khi chuyển:** container healthy, đúng phiên bản, smoke test các API đọc chính.
- **Theo dõi sau khi chuyển và tự rollback:** lỗi 5xx > 5 %, độ trễ trung bình > 1000 ms hoặc health check lỗi 3 lần liên tiếp thì quay về bản cũ trong chưa đầy 1 giây.
- **Canary với Traefik:** chuyển dần lưu lượng 10 – 25 – 50 – 100 %, mỗi bước đều được đánh giá.
- **Thay đổi cơ sở dữ liệu khi đang phục vụ:** migration theo nguyên tắc expand–contract, chạy ở trạng thái `MIGRATING` trước khi khởi động bản mới.
- **Bộ công cụ đo:** k6 và Playwright mô phỏng người dùng; các script Python tính thời gian gián đoạn, số người dùng gặp lỗi, số thao tác ghi bị mất.

Ứng dụng mẫu được xây dựng trên nền dự án mã nguồn mở [RealWorld](https://github.com/gothinkster/realworld) ("Conduit"): backend Node.js, Express, Prisma, PostgreSQL; frontend Angular. Phiên bản v3 bổ sung thông báo, đọc sau, báo cáo vi phạm, trang khám phá và khu vực quản trị.

### Kết quả chính

Đo trên máy chủ 2 vCPU, 4 GB RAM, mỗi kịch bản lặp 3 – 5 lần và luôn có đối chứng với cách triển khai thông thường:

| Tình huống | Triển khai thông thường | Có hệ thống (Blue-Green) |
|---|---|---|
| Cập nhật phiên bản tốt, 60 người dùng | 51,7 % người dùng gặp lỗi | 0 % (0 request lỗi / 48 003 request, 8 lần đo) |
| Phiên bản mới trả lỗi 500 | 100 % người dùng gặp lỗi, kéo dài 92 – 113 s | Tự huỷ sau 16 – 17 s, 5,6 % người dùng bị ảnh hưởng |
| Phiên bản mới chậm 1,5 s | 75,6 % người dùng gặp lỗi | 0 %, rollback sau 17 – 18 s |
| Container đang phục vụ bị dừng đột ngột | 100 % người dùng lỗi trong 23,3 s, 157 thao tác ghi bị mất | 0 % người dùng lỗi, 0 thao tác ghi bị mất |

## Kiến trúc

```
                  Internet (HTTPS :443)
                          │
                    ┌─────▼──────┐        ┌──────────────┐
                    │ nginx-proxy│───────▶│   frontend   │  (Angular, file tĩnh)
                    └─────┬──────┘        └──────────────┘
          upstream: 1 server chính + 1 server dự phòng (backup)
                ┌─────────┴─────────┐
          ┌─────▼─────┐       ┌─────▼─────┐
          │ app-blue  │       │ app-green │   ← traefik-proxy chia theo trọng số (Canary)
          └─────┬─────┘       └─────┬─────┘
                └────────┬──────────┘
                  ┌──────▼───────┐
                  │ postgres-datn│  (dùng chung)
                  └──────────────┘
   prometheus ◀── /metrics, node-exporter      grafana (dashboard, annotation)
```

Mọi thành phần là container trong mạng `datn-net`. Chỉ `nginx-proxy` mở cổng 80, 443 ra ngoài; PostgreSQL, Prometheus, Grafana, Traefik chỉ nghe trên `127.0.0.1`.

## Công nghệ

| Thành phần | Phiên bản |
|---|---|
| Docker Engine, Docker Compose | Ubuntu Server 24.04 LTS |
| Backend | Node.js 22, Express 4, Prisma 4, TypeScript, Nx |
| Frontend | Angular 21 |
| Cơ sở dữ liệu | PostgreSQL 16 (cấu hình chính, trong VPS); SQL Server trên Azure SQL Database (cấu hình thứ hai) |
| Reverse proxy | Nginx 1.30 (Blue-Green), Traefik 3.7 (Canary) |
| Giám sát | Prometheus 3.5, node-exporter 1.9, Grafana 12 |
| Đo lường | k6, Playwright, Python 3 |

## Cấu trúc thư mục

| Thư mục / file | Nội dung |
|---|---|
| `docker-compose.yml` | Toàn bộ dịch vụ: postgres, app-blue, app-green, nginx, traefik, frontend, prometheus, node-exporter, grafana |
| `docker-compose.mssql.yml` | Ghép lên `docker-compose.yml` để app-blue, app-green kết nối Azure SQL Database thay cho PostgreSQL |
| `Dockerfile` | Image backend (multi-stage), nhận `APP_VERSION` và `DB_PROVIDER` (`postgresql` hoặc `sqlserver`) khi build |
| `src/` | Backend RealWorld API; `src/main.ts` có `/health`, metrics Prometheus, chèn lỗi (`FAULT_MODE`), tắt máy an toàn |
| `src/prisma/` | `schema.prisma` và các migration cho PostgreSQL; `sqlserver/` là schema và migration tương ứng cho SQL Server |
| `frontend/` | Giao diện Angular |
| `nginx/` | `conf.d/upstream.conf` (do `switch.sh` ghi), `app.conf`, `https.conf`, `snippets/` |
| `traefik/` | `traefik.yml`, `dynamic/app.yml` (do `canary.sh` ghi), `dynamic/frontend.yml` |
| `monitoring/` | Cấu hình Prometheus, provisioning và dashboard Grafana |
| `scripts/` | Các script triển khai, đo và phân tích (xem bên dưới) |
| `loadtest/` | Kịch bản k6: `k6-deploy.js` (tải cố định), `k6-users.js` (người dùng mô phỏng), `seed.js` |
| `uitest/` | `journey.mjs`: người dùng mô phỏng trên giao diện bằng Playwright |

### Các script trong `scripts/`

| Script | Chức năng |
|---|---|
| `deploy.sh <tag>` | Triển khai Blue-Green: `INIT → MIGRATING → DEPLOYING → HEALTH_CHECKING → SWITCHING → VERIFYING → MONITORING → CLEANUP` |
| `canary.sh <tag>` | Triển khai Canary qua Traefik theo các bước trọng số |
| `switch.sh <blue\|green>` | Kiểm tra sức khoẻ, ghi `upstream.conf`, `nginx -t` rồi reload; lỗi thì khôi phục cấu hình cũ |
| `rollback.sh` | Rollback thủ công về bản dự phòng |
| `smoke-test.sh <blue\|green>` | Gọi thẳng các API đọc chính của một màu, không qua proxy |
| `migrate.sh [deploy\|status\|check]` | Áp dụng hoặc kiểm tra migration Prisma của CSDL đang chọn (`DB_PROVIDER`) |
| `build-image.sh <tag> [postgresql\|sqlserver]` | Build backend và image `realworld-app:<tag>` cho một trong hai CSDL |
| `db-net.sh <lệnh>` | Đo đường mạng tới CSDL (DNS, bắt tay TCP, độ trễ API) và tạo sự cố mạng (trễ, mất gói, chặn cổng) |
| `deploy-baseline.sh <tag>` | Kịch bản đối chứng: triển khai kiểu thông thường, chỉ một container |
| `run-scenario.sh <kịch bản> <tag> <nhãn>` | Một lần đo: tạo tải bằng k6 rồi chạy kịch bản triển khai |
| `crash-test.sh <nhãn> [nobackup]` | Thử sự cố: dừng đột ngột container đang phục vụ |
| `seed.sh` | Nạp dữ liệu mô phỏng (mặc định 200 người dùng) qua API |
| `downtime.py`, `impact.py`, `summarize.py`, `uisummary.py` | Phân tích kết quả: gián đoạn, tác động tới người dùng, tổng hợp theo nhóm |

## Cài đặt trên máy chủ

Yêu cầu: Linux có Docker Engine và Docker Compose plugin; Node.js 22 để build backend.

**1. Tạo file `.env`** ở thư mục gốc (file này không có trong Git, không chia sẻ):

```
POSTGRES_PASSWORD=<mật khẩu cơ sở dữ liệu>
JWT_SECRET=<chuỗi bí mật ký JWT>
GRAFANA_PASSWORD=<mật khẩu admin Grafana>
BLUE_TAG=v1.0.0
GREEN_TAG=v1.0.0
```

`BLUE_TAG`, `GREEN_TAG` do `deploy.sh` và `canary.sh` tự cập nhật sau mỗi lần triển khai.

**2. Build image backend** (đặt `APP_VERSION` trùng với tag để hệ thống kiểm tra đúng phiên bản):

```bash
npm ci
npx nx build
docker build --build-arg APP_VERSION=1.0.0 -t realworld-app:v1.0.0 .
```

**3. Khởi động hệ thống**

```bash
docker volume create postgres-data
docker compose up -d
./scripts/migrate.sh            # áp dụng migration lần đầu
```

HTTPS dùng chứng chỉ Let's Encrypt, đặt trong `certbot/` (không có trong Git).

## Cấu hình thứ hai: SQL Server trên Azure SQL Database

Cơ chế triển khai không phụ thuộc hệ quản trị CSDL: chỉ chuỗi kết nối và Prisma Client thay đổi, mọi script triển khai giữ nguyên.
Ứng dụng trong VPS kết nối tới Azure SQL Database (vùng Southeast Asia) qua Internet, cổng TCP 1433, mã hoá TLS;
tường lửa của Azure SQL chỉ cho phép địa chỉ IP công khai của VPS.

| | PostgreSQL (cấu hình chính) | SQL Server (cấu hình thứ hai) |
|---|---|---|
| Vị trí | Container `postgres-datn` trong VPS | Azure SQL Database, ngoài VPS |
| Đường kết nối | Mạng bridge `datn-net` | Internet, TCP 1433, TLS |
| Schema, migration | `src/prisma/schema.prisma`, `src/prisma/migrations` | `src/prisma/sqlserver/` |
| Khoá ngoại | Trong CSDL | Prisma Client thực hiện (`relationMode = "prisma"`), vì SQL Server không cho phép một bảng nhận `ON DELETE CASCADE` theo nhiều đường |
| Image | `realworld-app:v3.1.0` | `realworld-app:v3.1.0-mssql` |

**Bật cấu hình SQL Server:** thêm vào `.env`

```
COMPOSE_FILE=docker-compose.yml:docker-compose.mssql.yml
DB_PROVIDER=sqlserver
MSSQL_HOST=<tên server>.database.windows.net
MSSQL_USER=<tài khoản SQL>
MSSQL_PASSWORD=<mật khẩu, không chứa $ hoặc }>
```

rồi build image, tạo bảng và triển khai lần lượt vào hai màu:

```bash
./scripts/db-net.sh info                     # DNS, IP công khai của VPS
./scripts/db-net.sh rtt                      # kiểm tra cổng 1433 mở được
./scripts/build-image.sh v3.1.0-mssql sqlserver
./scripts/build-image.sh v3.1.1-mssql sqlserver
./scripts/migrate.sh && ./scripts/migrate.sh check
./scripts/deploy.sh v3.1.0-mssql && ./scripts/deploy.sh v3.1.1-mssql
SEED_USERS=30 ./scripts/seed.sh
```

**Trở lại PostgreSQL:** xoá hoặc đặt dấu `#` trước hai dòng `COMPOSE_FILE`, `DB_PROVIDER`, rồi `./scripts/deploy.sh v3.1.0` hai lần.

## Sử dụng

| Mục đích | Lệnh |
|---|---|
| Triển khai phiên bản mới (Blue-Green) | `./scripts/deploy.sh v3.1.0` |
| Triển khai có migration cơ sở dữ liệu | `MIGRATE=1 ./scripts/deploy.sh v3.1.0` |
| Triển khai Canary qua Traefik | `./scripts/canary.sh v3.1.0` |
| Rollback thủ công | `./scripts/rollback.sh` |
| Kiểm tra migration, schema | `./scripts/migrate.sh status`, `./scripts/migrate.sh check` |
| Xem phiên bản đang phục vụ | `curl -s https://datn.nhatdev.site/health` |
| Xem nhật ký triển khai | `tail -f deploy/deploy.log` |
| Chèn lỗi vào phiên bản mới khi thử nghiệm | `FAULT_MODE=error FAULT_PATH=/api ./scripts/deploy.sh v3.1.0` |
| Chạy một lần đo | `LOAD=users VUS=60 ./scripts/run-scenario.sh bluegreen v3.1.0 <nhãn>` |
| Thử sự cố bất ngờ | `./scripts/crash-test.sh <nhãn> [nobackup]` |
| Đo đường mạng tới CSDL; tạo sự cố mạng | `./scripts/db-net.sh rtt`, `./scripts/db-net.sh api`; `sudo ./scripts/db-net.sh delay 100`, `loss 5`, `block`, `clear` |
| Mở Grafana quyền quản trị, Prometheus từ máy cá nhân | `ssh -L 3003:127.0.0.1:3003 -L 9090:127.0.0.1:9090 <máy chủ>` |

### Tham số chính

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SMOKE_TEST` | `1` | Chạy smoke test trước khi chuyển lưu lượng (`0`: tắt) |
| `MIGRATE` | `0` | `1`: chạy migration ở trạng thái `MIGRATING` |
| `CANARY_STEPS` | `10 25 50 100` | Các bước trọng số của Canary (%) |
| `STEP_SECONDS` | `15` | Thời gian theo dõi mỗi bước Canary (giây) |
| `FAULT_MODE`, `FAULT_PATH`, `FAULT_DELAY_MS` | – | Chèn lỗi vào phiên bản mới để thử nghiệm: `error` trả 500, `delay` làm chậm `FAULT_DELAY_MS` ms (mặc định 3000); `FAULT_PATH` giới hạn đường dẫn bị ảnh hưởng |

Các ngưỡng của `deploy.sh` (khai báo đầu file): chờ healthy tối đa 90 s; xác minh 20 request sau khi chuyển; theo dõi 60 s, chu kỳ 5 s; rollback khi lỗi 5xx > 5 %, độ trễ trung bình > 1000 ms hoặc health check lỗi 3 lần liên tiếp; giữ lại 2 image cũ.

## Nguyên tắc khi phát triển

- **Migration chỉ được thêm** (expand–contract): thêm bảng, thêm cột có `DEFAULT` hoặc cho phép `NULL`; không đổi tên, không xoá cột hay bảng cũ, vì phiên bản cũ vẫn chạy trên cùng cơ sở dữ liệu khi chuyển đổi và khi rollback.
- **Hai schema song song:** mọi thay đổi ở `src/prisma/schema.prisma` phải làm tương ứng ở `src/prisma/sqlserver/schema.prisma`, kèm migration trong thư mục `migrations` của từng bên.
- **Frontend phải chạy được với backend cũ:** tính năng dùng API mới tự ẩn khi API trả 404.
- **Không đưa vào Git:** `.env`, `certbot/`, `deploy/`, `results/`.

## Giấy phép và nguồn tham khảo

- Backend dựa trên [node-express-realworld-example-app](https://github.com/anishkny/node-express-realworld-example-app), phát hành theo giấy phép GPL-3.0 (xem `LICENSE`).
- Frontend dựa trên Angular RealWorld, giấy phép MIT (xem `frontend/LICENSE`).
- Đặc tả API: [RealWorld](https://github.com/gothinkster/realworld).
