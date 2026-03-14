# Stage 1: 构建前端
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ .
RUN npm run build

# Stage 2: 构建后端
FROM node:20-alpine AS backend-builder
RUN apk add --no-cache python3 make g++
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm install
COPY backend/ .
COPY --from=frontend-builder /app/frontend/dist ./frontend-dist
RUN npm run build

# Stage 3: 运行时
FROM node:20-alpine AS runner
RUN apk add --no-cache python3 make g++
WORKDIR /app

COPY --from=backend-builder /app/backend/node_modules ./node_modules

COPY --from=backend-builder /app/backend/dist ./dist
COPY --from=backend-builder /app/backend/frontend-dist ./frontend-dist

ENV PORT=8082
ENV NODE_ENV=production
ENV DATA_DIR=/app/data

RUN mkdir -p /app/data

EXPOSE 8082

CMD ["node", "dist/app.js"]
