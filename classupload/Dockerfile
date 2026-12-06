FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm test && npm run lint && npm run build
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/server.mjs ./server/server.mjs
COPY firebase-applet-config.json ./firebase-applet-config.json
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
ENV PORT=3000 CLASSUPLOAD_DATA=/data
CMD ["node","server/server.mjs"]
