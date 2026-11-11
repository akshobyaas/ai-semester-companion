# Dev image: Vite dev server with hot reload (source is bind-mounted by docker-compose.dev.yml).
FROM node:22-alpine

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev"]
