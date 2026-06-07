const hre = require('hardhat');
const fs = require('fs');
const path = require('path');

async function main() {
  const outDir = path.join(process.cwd(), 'out');
  const rootFile = path.join(outDir, 'root.json');
  const registryFile = path.join(outDir, 'registry.json');

  if (!fs.existsSync(rootFile)) throw new Error('out/root.json not found; run scripts/issuer.js first');
  if (!fs.existsSync(registryFile)) throw new Error('out/registry.json not found; run scripts/deploy.js first');

  const rootData = JSON.parse(fs.readFileSync(rootFile));
  const registryInfo = JSON.parse(fs.readFileSync(registryFile));
  const registryAddr = registryInfo.address;

  const [deployer] = await hre.ethers.getSigners();
  console.log('Using deployer:', deployer.address);

  const registry = await hre.ethers.getContractAt('CredentialRegistry', registryAddr, deployer);

  // Ensure deployer is issuer
  try {
    const tx1 = await registry.addIssuer(deployer.address);
    await tx1.wait();
    console.log('addIssuer tx mined');
  } catch (err) {
    console.log('addIssuer likely skipped (already issuer):', err.message || err);
  }

  // Register root on-chain
  try {
    const tx2 = await registry.registerRoot(rootData.root);
    console.log('registerRoot tx sent:', tx2.hash);
    await tx2.wait();
    console.log('Root registered on-chain:', rootData.root);

    // write registration info
    fs.writeFileSync(path.join(outDir, 'registered.json'), JSON.stringify({ root: rootData.root, registry: registryAddr }, null, 2));
    console.log('Wrote out/registered.json');
  } catch (err) {
    console.error('registerRoot failed:', err.message || err);
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
