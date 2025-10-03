FROM node:20

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# Compile TypeScript code
RUN npm run build

# Run the built JavaScript code directly
CMD ["node", "dist/index.js"]