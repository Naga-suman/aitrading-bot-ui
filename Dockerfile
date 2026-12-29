# syntax=docker/dockerfile:1.7
# Build the static UI, then serve it with nginx, which also forwards /svc/<service>/...
# to the backend containers the way the Vite dev server does locally (see vite.config.ts).
FROM node:22.18-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
