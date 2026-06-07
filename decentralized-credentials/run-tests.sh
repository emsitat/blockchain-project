#!/bin/sh
# Build and run tests inside Docker
# Requires Docker installed

docker build -t decentralized-credentials .
docker run --rm decentralized-credentials
