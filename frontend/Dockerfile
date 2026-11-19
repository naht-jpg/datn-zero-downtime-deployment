# Frontend Conduit (Angular RealWorld, mã nguồn mở, giấy phép MIT) cho ứng dụng mẫu của đồ án.
# Giai đoạn 1: build ra file tĩnh. Giai đoạn 2: Nginx nhỏ chỉ phục vụ file tĩnh.
FROM node:22-bookworm-slim AS build
WORKDIR /src
RUN npm install -g bun@1 --no-audit --no-fund
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN npx ng build

FROM nginx:1.30.7-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/angular-conduit/browser /usr/share/nginx/html
EXPOSE 80
