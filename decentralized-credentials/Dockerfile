FROM node:18-bullseye-slim

WORKDIR /app

# Copy only package.json first for better caching
COPY package.json ./

# Install dependencies (including devDependencies for Hardhat)
RUN npm install --no-audit --no-fund

# Copy project files
COPY . .

# Pre-compile contracts
RUN npx hardhat compile

# Default command: run tests
CMD ["npx", "hardhat", "test", "--show-stack-traces"]
