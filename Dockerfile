FROM node:22-alpine

# Install git & openssh-client so local Git CLI sync works inside the container
RUN apk add --no-cache git openssh-client ca-certificates curl

WORKDIR /app

# Install dependencies first for better layer caching
COPY package.json package-lock.json* ./
RUN npm ci || npm install

# Copy source code and build frontend production bundle
COPY . .
RUN npm run build

# Ensure persistent local data directory exists
RUN mkdir -p /app/.local-data/images

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3001/api/health || exit 1

CMD ["npm", "run", "start"]
