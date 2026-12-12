FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY migrations ./migrations
COPY scripts ./scripts
USER node
EXPOSE 3001
CMD ["node", "server/index.js"]
