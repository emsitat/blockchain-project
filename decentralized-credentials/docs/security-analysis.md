# Security Analysis and Slither Notes

## Current Slither issue

The previous Slither run failed before analysis because Foundry resolved OpenZeppelin through `lib/openzeppelin-contracts`, which is version 5.x, while the contract imports the OpenZeppelin 4.x path:

```solidity
@openzeppelin/contracts/security/ReentrancyGuard.sol
```

OpenZeppelin 5 moved `ReentrancyGuard` to `utils/ReentrancyGuard.sol`, so Slither/Foundry could not compile the project. The project already uses OpenZeppelin 4.9.x through npm, so the clean fix is to make Foundry resolve `@openzeppelin/contracts/` from `node_modules/@openzeppelin/contracts/`.

## Fixed configuration

`foundry.toml` now uses:

```toml
[profile.default]
src = "contracts"
libs = ["node_modules", "lib"]
remappings = [
  "@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/",
  "forge-std/=lib/forge-std/src/"
]
```

This keeps Hardhat and Foundry on the same contract source and the same OpenZeppelin version.

## Commands

```bash
npm install
npx hardhat test
forge test --gas-report
slither . --filter-paths "node_modules|lib|test|scripts|artifacts|cache|out"
```

## Security controls implemented

- Role-based issuer authorization using `AccessControl`.
- `registerRoot` is restricted to accounts with `ISSUER_ROLE`.
- `registerRootWithSignature` recovers the EIP-712 signer and rejects signatures from non-issuers.
- Duplicate roots are rejected.
- Zero Merkle roots are rejected.
- Revocation is limited to the original issuer or admin.
- `nonReentrant` is applied to state-changing root registration and revocation functions.
- The root record is packed into a single storage slot: issuer address, revoked flag, and timestamp.

## Expected Slither interpretation

Some informational findings may point to inherited OpenZeppelin code. These are not project-specific vulnerabilities. The project-specific checks to highlight in the report are access control, replay/duplicate prevention, revocation permissions, and reentrancy protection around state updates.
