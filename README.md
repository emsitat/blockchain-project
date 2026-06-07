
# Decentralized Academic Credential System

This project demonstrates a minimal, highly secure decentralized academic credentialing system utilizing **Selective Disclosure**. It allows educational institutions to issue verifiable credentials and enables students to share specific grades with employers without exposing their entire academic transcript.

## 🌟 Core Features

* **ECC Signatures (EIP-712):** Cryptographically secures credential roots, ensuring they are signed by an authorized issuer.
* **Merkle Tree Selective Disclosure:** Hashes individual courses/grades into Merkle leaves, allowing students to generate selective proofs for specific data points.
* **On-chain Registry & Revocation:** A Solidity smart contract (`CredentialRegistry.sol`) that manages authorized issuers (Role-Based Access Control) and tracks revoked or duplicated credentials (Anti-Clone).

---

## ⚙️ Prerequisites

For local testing and development, ensure your environment meets the following requirements:

* **OS:** WSL / Ubuntu (Highly Recommended), macOS, or Linux.
* **Node.js:** LTS version with `npm`.
* **Hardhat:** Included in `devDependencies`.
* **Foundry:** (Optional but recommended) for running `forge test` and generating gas reports.

---

## 🚀 Installation & Setup

1. **Clone the repository and install dependencies:**

```bash
# If using Windows, it is recommended to run this inside WSL
cd path/to/decentralized-credentials
npm install

```

---

## 💻 Local Testing & CLI Workflow

### Step 1: Start a Local Node

Open **Terminal A** and start the local Hardhat network:

```bash
npx hardhat node

```

*(Keep this terminal running. Note: Do not commit the private keys generated here. They are for local testing only).*

### Step 2: Deploy the Smart Contract

Open **Terminal B** and deploy the registry contract:

```bash
npx hardhat run --network localhost scripts/deploy.js
cat out/registry.json

```

*This deploys the contract and grants the `ISSUER_ROLE` to the deployer address.*

### Step 3: Generate a Merkle Root from Transcript

Generate the root, sign it via EIP-712, and export it to `out/root.json`:

```bash
# Export the registry address and RPC URL
export RPC="http://127.0.0.1:8545"
export REGISTRY=$(node -e "console.log(require('./out/registry.json').address)")

# (Optional) Export a specific private key from Terminal A to act as the issuer
export ISSUER_KEY="0x..." 

node scripts/issuer.js
cat out/root.json

```

### Step 4: Register the Root On-Chain

Register the generated Merkle root to the blockchain:

```bash
npx hardhat run --network localhost scripts/registerFromOut.js
cat out/registered.json

```

*Troubleshooting:* If you receive a `Signature not from authorized issuer` error, ensure the signer's address has been granted the `ISSUER_ROLE` before the relayer calls the register function.

### Step 5: Generate Proof & Verify On-Chain

Act as the student (holder) to generate a selective proof, and verify it on-chain:

```bash
export REGISTRY=$(node -e "console.log(require('./out/registry.json').address)")
REGISTRY=$REGISTRY RPC=http://127.0.0.1:8545 node scripts/holder.js --verify
cat out/proof.json

```

---

## 🌐 Frontend Web3 Demo

To run the interactive UI (Workbench) for Issuers, Students, and Verifiers:

1. Ensure your Hardhat node is running and the contract is deployed (Steps 1 & 2 above).
2. Start the local frontend server:

```bash
npx http-server frontend -p 5173

```

3. Open your browser and navigate to the provided localhost URL.
4. **Demo Flow:** Connect your MetaMask wallet, paste the deployed `Registry Address`, and test the UI flows (Root Registration, Selective Disclosure Proof Generation, and Revocation Verification).

---

## 🧪 Testing & Gas Optimization

### 1. Hardhat Tests (JavaScript)

Run the end-to-end JavaScript test suite (covers Merkle tree generation, ECC signing, registration, and verification):

```bash
npm test

```

### 2. Foundry Tests (Solidity & Benchmarks)

If you have Foundry installed, you can run native Solidity tests and generate a Gas Report:

```bash
# Install OpenZeppelin for Foundry if you haven't already
forge install OpenZeppelin/openzeppelin-contracts

# Run tests and output gas usage
forge test --ffi --gas-report

```

---

## 🛡️ Security Audit (Static Analysis)

We use **Slither** to ensure the smart contract is free of standard vulnerabilities. Run the following command:

```bash
slither . --filter-paths "node_modules|lib|test|scripts|artifacts|cache|out"

```

*Note:* If Slither previously flagged `ReentrancyGuard.sol`, ensure you are using the updated `foundry.toml` in this version. The warning was due to an OpenZeppelin v4/v5 path mismatch, not a core contract vulnerability.

---

## 🐳 Docker Support (No Node Required)

If you prefer not to install Node.js locally, you can run the test suite via Docker.

**Windows (PowerShell):**

```powershell
.\run-tests.ps1

```

**Linux/macOS:**

```bash
./run-tests.sh

```

*(These scripts automatically build a Docker image, install dependencies, and run `npx hardhat test` inside the container).*

---

## 📂 Project Structure

* `contracts/CredentialRegistry.sol` - The core Smart Contract (Hardhat environment).
* `src/CredentialRegistry.sol` - The core Smart Contract (Foundry environment).
* `scripts/` - Node.js helper scripts for deployment, issuing, and holding credentials.
* `test/` - End-to-end JavaScript tests (`.js`) and Foundry tests (`.t.sol`).
* `frontend/` - The Web3 UI for demo purposes.
* `docs/` - Project documentation and academic reports.