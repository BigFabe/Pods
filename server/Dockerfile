FROM node:20-alpine

WORKDIR /app

# Install build dependencies for native modules
RUN apk add --no-cache python3 make g++ py3-setuptools

# Copy package.json only (not node_modules or package-lock)
COPY package.json ./

# Install all dependencies (including devDependencies for build)
RUN npm install

# Copy source code (exclude node_modules via .dockerignore)
COPY src ./src
COPY tsconfig.json ./

# Build TypeScript
RUN npm run build

# Create data directory for SQLite database
RUN mkdir -p /app/data

EXPOSE 3001

CMD ["node", "dist/index.js"]
