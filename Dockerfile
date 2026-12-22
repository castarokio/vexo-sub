FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY *.cjs ./
COPY assets ./assets
COPY emoji-cache ./emoji-cache
COPY ["premium imgoes", "./premium imgoes"]
RUN mkdir -p /data && chown -R node:node /app /data
USER node
VOLUME ["/data"]
ENV TAKILA_PREVIEW_FILE=/data/takila-preview.json
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "takila.cjs"]
