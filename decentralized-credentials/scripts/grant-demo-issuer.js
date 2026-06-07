const { ethers } = require("hardhat");

async function main() {
  const registryAddress = process.env.REGISTRY_ADDRESS;
  const issuerAddress = process.env.DEMO_ISSUER;

  if (!registryAddress) throw new Error("Missing REGISTRY_ADDRESS");
  if (!issuerAddress) throw new Error("Missing DEMO_ISSUER");

  const registry = await ethers.getContractAt("CredentialRegistry", registryAddress);
  const tx = await registry.addIssuer(issuerAddress);
  await tx.wait();
  console.log("Granted ISSUER_ROLE to:", issuerAddress);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
