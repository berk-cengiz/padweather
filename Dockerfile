# PadWeather — Node + Debian's Chromium (headless) to render the screen images.
# The official Playwright image is avoided on purpose: it is large and blocked on some networks.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-dejavu-core fonts-noto-core ca-certificates tzdata \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .

ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8080 \
    CHROME_PATH=/usr/bin/chromium
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
LABEL org.opencontainers.image.title="PadWeather" \
      org.opencontainers.image.description="Turn old iPads into a beautiful weather display" \
      org.opencontainers.image.licenses="MIT"
CMD ["node", "server.js"]
