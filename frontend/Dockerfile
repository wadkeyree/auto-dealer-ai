FROM node:24-bookworm-slim AS build
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY app app
COPY next.config.mjs tsconfig.json ./
ARG NEXT_PUBLIC_AUTH0_DOMAIN
ARG NEXT_PUBLIC_AUTH0_CLIENT_ID
ARG NEXT_PUBLIC_AUTH0_AUDIENCE
ARG API_ORIGIN
RUN test -n "$NEXT_PUBLIC_AUTH0_DOMAIN" && test -n "$NEXT_PUBLIC_AUTH0_CLIENT_ID" && test -n "$NEXT_PUBLIC_AUTH0_AUDIENCE" && test -n "$API_ORIGIN" && npm run build
FROM node:24-bookworm-slim
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
COPY --from=build /srv/package*.json ./
COPY --from=build /srv/node_modules node_modules
COPY --from=build --chown=node:node /srv/.next .next
COPY --from=build /srv/next.config.mjs ./
USER node
EXPOSE 3000
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","3000"]
