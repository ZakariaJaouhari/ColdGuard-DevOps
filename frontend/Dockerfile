# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL=/api
ARG VITE_WS_URL=/ws
RUN npm run build

FROM alpine:3.24
RUN apk add --no-cache 'nginx>=1.30.7-r0' \
    && apk --no-cache upgrade
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
USER 101:101
RUN nginx -e stderr -t && nginx -v
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=10 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
CMD ["nginx", "-e", "stderr", "-g", "daemon off;"]
