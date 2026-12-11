FROM node:20-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node . .
RUN mkdir -p /data/uploads/gallery /data/backups \
    && chown -R node:node /data

USER node
EXPOSE 3000

CMD ["npm", "start"]
