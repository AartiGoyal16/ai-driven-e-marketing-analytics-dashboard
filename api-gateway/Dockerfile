FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --only=production

COPY server.js ./
COPY resetPassword.js ./
COPY config ./config
COPY graphql ./graphql
COPY models ./models

EXPOSE 4000

CMD ["node", "server.js"]
