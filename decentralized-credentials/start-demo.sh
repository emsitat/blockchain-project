#!/usr/bin/env bash
set -e

cd ~/blockchain-prj/decentralized-credentials
DEMO_ISSUER="${DEMO_ISSUER:-0xB11A02e3942DD4c240A4363825dAAE3b357501c4}"

echo "Stopping old local servers if any..."
fuser -k 8545/tcp >/dev/null 2>&1 || true
fuser -k 5173/tcp >/dev/null 2>&1 || true

echo "Starting Hardhat local node..."
npx hardhat node > .demo-hardhat.log 2>&1 &
HARDHAT_PID=$!
sleep 5

echo "Deploying CredentialRegistry..."
DEPLOY_OUTPUT=$(npx hardhat run --network localhost scripts/deploy.js)
echo "$DEPLOY_OUTPUT"
REGISTRY_ADDRESS=$(echo "$DEPLOY_OUTPUT" | awk '/CredentialRegistry deployed to:/ {print $NF}')
if [ -z "$REGISTRY_ADDRESS" ]; then
  REGISTRY_ADDRESS="0x5FbDB2315678afecb367f032d93F642f64180aa3"
fi

echo "Granting ISSUER_ROLE to demo MetaMask account..."
REGISTRY_ADDRESS="$REGISTRY_ADDRESS" DEMO_ISSUER="$DEMO_ISSUER" npx hardhat run --network localhost scripts/grant-demo-issuer.js || true

echo "$REGISTRY_ADDRESS" > .demo-registry-address.txt

echo "Starting frontend..."
npx --yes http-server frontend -p 5173 -c-1 > .demo-frontend.log 2>&1 &
FRONTEND_PID=$!
sleep 2

echo "Opening frontend in browser..."
explorer.exe http://localhost:5173 >/dev/null 2>&1 || true

echo ""
echo "============================================"
echo "DEMO IS READY"
echo "Frontend: http://localhost:5173"
echo "Registry address: $REGISTRY_ADDRESS"
echo "Issuer wallet: $DEMO_ISSUER"
echo "Hardhat log: .demo-hardhat.log"
echo "Frontend log: .demo-frontend.log"
echo "============================================"
echo ""
echo "Do not close this terminal while demo is running."
echo "Press Ctrl+C to stop."

trap "echo 'Stopping demo...'; kill $HARDHAT_PID $FRONTEND_PID >/dev/null 2>&1 || true; exit" INT
wait
