# Frontend Demo Guide

The frontend is a lightweight browser demo located in `frontend/`.

## Run

Terminal A:

```bash
npx hardhat node
```

Terminal B:

```bash
npx hardhat run --network localhost scripts/deploy.js
```

Copy the deployed registry address from `out/registry.json`.

Terminal C:

```bash
npx http-server frontend -p 5173
```

Open the printed local URL, connect MetaMask to the Hardhat local network, paste the registry address, and test:

1. `registerRoot(root)`
2. `issuerOfRoot(root)`
3. `isRevoked(root)`
4. `verifyProof(proof, root, leaf)`
5. `revokeRoot(root)`

This demonstrates frontend integration with the smart contract without changing the core contract logic.
