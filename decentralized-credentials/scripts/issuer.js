#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { MerkleTree } = require('merkletreejs');
const keccak256 = require('keccak256');

function usage() {
  console.log(`Usage (env vars):
  TRANSCRIPT=transcript.json ISSUER_KEY=0x... RELAYER_KEY=0x... REGISTRY=0x... RPC=http://127.0.0.1:8545 node scripts/issuer.js [--register]

Options:
  --register   If set, attempt to register on-chain (direct as issuer or via relayer signature)

Output:
  Writes ./out/root.json containing { root, timestamp, signature }
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) return usage();

  const transcriptPath = process.env.TRANSCRIPT || path.join(process.cwd(), 'transcript.json');
  let transcript;
  if (fs.existsSync(transcriptPath)) {
    transcript = JSON.parse(fs.readFileSync(transcriptPath));
  } else {
    // default sample
    transcript = [
      { course: 'CS101', grade: 'A' },
      { course: 'MATH201', grade: 'B+' },
      { course: 'CS202', grade: 'A-' }
    ];
    console.log('No transcript found, using sample transcript.');
  }

  // Build leaves using same encoding as tests: keccak256(abi.encodePacked(course, "|", grade))
  const leaves = transcript.map(e => keccak256(Buffer.from(`${e.course}|${e.grade}`)));
  const tree = new MerkleTree(leaves, keccak256, { sortPairs: true });
  const rootBuf = tree.getRoot();
  const rootHex = '0x' + (rootBuf ? rootBuf.toString('hex') : '00'.repeat(32));
  const timestamp = Math.floor(Date.now() / 1000);

  console.log('Merkle root:', rootHex);

  // Prepare optional RPC provider (used to auto-detect chainId)
  const rpcEnv = process.env.RPC || null;
  let provider = null;
  if (rpcEnv) provider = new ethers.providers.JsonRpcProvider(rpcEnv);

  const issuerKey = process.env.ISSUER_KEY; // required for signing
  let signature = null;
  if (issuerKey) {
    const issuerWallet = new ethers.Wallet(issuerKey);

    // Determine verifyingContract: use env REGISTRY or out/registry.json if present
    let verifyingContract = process.env.REGISTRY;
    try {
      const registryPath = path.join(process.cwd(), 'out', 'registry.json');
      if (!verifyingContract && fs.existsSync(registryPath)) {
        const reg = JSON.parse(fs.readFileSync(registryPath));
        if (reg && reg.address) verifyingContract = reg.address;
      }
    } catch (e) {
      // ignore
    }
    if (!verifyingContract) verifyingContract = ethers.constants.AddressZero;

    // Determine chainId: prefer RPC provider, else env CHAIN_ID, else default to 31337 (Hardhat)
    let chainId;
    if (provider) {
      try {
        const net = await provider.getNetwork();
        chainId = net.chainId;
      } catch (e) {
        console.warn('Failed to detect chainId from RPC:', e.message || e);
      }
    }
    if (!chainId) chainId = process.env.CHAIN_ID ? parseInt(process.env.CHAIN_ID) : 31337;

    // EIP-712 domain must match contract. Use typed data: RegisterRoot(bytes32 root,uint64 timestamp)
    const domain = {
      name: 'CredentialRegistry',
      version: '1',
      chainId,
      verifyingContract
    };
    const types = {
      RegisterRoot: [
        { name: 'root', type: 'bytes32' },
        { name: 'timestamp', type: 'uint64' }
      ]
    };
    const value = { root: rootHex, timestamp };

    signature = await issuerWallet._signTypedData(domain, types, value);
    console.log('Signature (by issuer):', signature);
    console.log('EIP-712 domain used for signing:', domain);
  } else {
    console.warn('No ISSUER_KEY provided; skipping signature generation.');
  }

  const out = { root: rootHex, timestamp, signature };
  if (!fs.existsSync('out')) fs.mkdirSync('out');
  fs.writeFileSync('out/root.json', JSON.stringify(out, null, 2));
  console.log('Wrote out/root.json');

  // If register requested, attempt registration
  if (args.includes('--register')) {
    const registryAddr = process.env.REGISTRY;
    if (!registryAddr) return console.error('REGISTRY env var required to register on-chain.');
    const rpc = process.env.RPC || 'http://127.0.0.1:8545';
    const providerToUse = provider || new ethers.providers.JsonRpcProvider(rpc);

    // prefer relayer path if RELAYER_KEY + signature available
    const relayerKey = process.env.RELAYER_KEY;
    if (relayerKey && signature) {
      const relayerWallet = new ethers.Wallet(relayerKey, providerToUse);
      const abi = [
        'function registerRootWithSignature(bytes32,uint64,bytes)'
      ];
      const registry = new ethers.Contract(registryAddr, abi, relayerWallet);
      try {
        const tx = await registry.registerRootWithSignature(rootHex, timestamp, signature);
        console.log('Sent registerRootWithSignature tx:', tx.hash);
        await tx.wait();
        console.log('Registered via relayer.');
      } catch (err) {
        console.error('registerRootWithSignature failed:', err.message || err);
      }
      return;
    }

    // else try direct register with issuer key
    if (!issuerKey) return console.error('Provide ISSUER_KEY or RELAYER_KEY + ISSUER_KEY to register.');

    const issuerWallet = new ethers.Wallet(issuerKey, providerToUse);
    const abiDirect = [ 'function registerRoot(bytes32)' ];
    const registryDirect = new ethers.Contract(registryAddr, abiDirect, issuerWallet);
    try {
      const tx = await registryDirect.registerRoot(rootHex);
      console.log('Sent registerRoot tx:', tx.hash);
      await tx.wait();
      console.log('Registered directly by issuer.');
    } catch (err) {
      console.error('registerRoot failed:', err.message || err);
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
