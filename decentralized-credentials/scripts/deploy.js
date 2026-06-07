const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);

  const Registry = await hre.ethers.getContractFactory("CredentialRegistry");
  const registry = await Registry.deploy();
  await registry.deployed();

  console.log("CredentialRegistry deployed to:", registry.address);
    // Grant deployer the issuer role (so deployer can register roots)
    try {
      const tx = await registry.addIssuer(deployer.address);
      await tx.wait();
      console.log('Granted ISSUER_ROLE to deployer:', deployer.address);
    } catch (err) {
      console.warn('addIssuer failed (maybe already granted):', err.message || err);
    }

    // Write deployed address to out/registry.json for other scripts
    const fs = require('fs');
    const path = require('path');
    const outDir = path.join(process.cwd(), 'out');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
    fs.writeFileSync(path.join(outDir, 'registry.json'), JSON.stringify({ address: registry.address }, null, 2));
    console.log('Wrote out/registry.json');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
