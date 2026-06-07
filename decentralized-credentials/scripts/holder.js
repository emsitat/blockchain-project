#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { MerkleTree } = require('merkletreejs');
const keccak256 = require('keccak256');

function usage() {
  console.log(`Usage (env vars):
  TRANSCRIPT=transcript.json COURSE=CS101 GRADE=A REGISTRY=0x... RPC=http://127.0.0.1:8545 node scripts/holder.js [--verify]

Options:
  --verify   If set, call contract.verifyProof to double-check the proof on-chain (requires REGISTRY and RPC)

Output:
  Writes ./out/proof.json containing { root, leaf, proof }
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
    transcript = [
      { course: 'CS101', grade: 'A' },
      { course: 'MATH201', grade: 'B+' },
      { course: 'CS202', grade: 'A-' }
    ];
    console.log('No transcript found, using sample transcript.');
  }

  const course = process.env.COURSE || transcript[0].course;
  const grade = process.env.GRADE || transcript[0].grade;

  // Build leaves using same encoding as tests
  const leaves = transcript.map(e => keccak256(Buffer.from(`${e.course}|${e.grade}`)));
  const tree = new MerkleTree(leaves, keccak256, { sortPairs: true });
  const rootBuf = tree.getRoot();
  const rootHex = '0x' + (rootBuf ? rootBuf.toString('hex') : '00'.repeat(32));

  const leafBuf = keccak256(Buffer.from(`${course}|${grade}`));
  const proof = tree.getHexProof(leafBuf);

  const out = { root: rootHex, leaf: '0x' + leafBuf.toString('hex'), proof };
  if (!fs.existsSync('out')) fs.mkdirSync('out');
  fs.writeFileSync('out/proof.json', JSON.stringify(out, null, 2));
  console.log('Wrote out/proof.json');
  console.log('Root:', rootHex);
  console.log('Leaf:', out.leaf);
  console.log('Proof:', proof);

  if (args.includes('--verify')) {
    const registryAddr = process.env.REGISTRY;
    if (!registryAddr) return console.error('REGISTRY env var required for on-chain verify.');
    const rpc = process.env.RPC || 'http://127.0.0.1:8545';
    const provider = new ethers.providers.JsonRpcProvider(rpc);
    const abi = ['function verifyProof(bytes32[] calldata proof, bytes32 root, bytes32 leaf) external view returns (bool)'];
    const registry = new ethers.Contract(registryAddr, abi, provider);
    try {
      const ok = await registry.verifyProof(proof, rootHex, out.leaf);
      console.log('On-chain verify:', ok);
    } catch (err) {
      console.error('verifyProof failed:', err.message || err);
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
