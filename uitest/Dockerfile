# Image chạy kịch bản người dùng bằng Playwright (Chromium có sẵn trong image gốc)
FROM mcr.microsoft.com/playwright:v1.60.0-noble
WORKDIR /ui
COPY package.json package-lock.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY journey.mjs ./
CMD ["node", "journey.mjs"]
