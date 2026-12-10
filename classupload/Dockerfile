FROM node:22-alpine
RUN apk add --no-cache ffmpeg poppler-utils
WORKDIR /app
COPY dist ./dist
COPY server/server.mjs ./server/server.mjs
COPY firebase-applet-config.json ./firebase-applet-config.json
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
ENV PORT=3000 CLASSUPLOAD_DATA=/data
CMD ["node","server/server.mjs"]
