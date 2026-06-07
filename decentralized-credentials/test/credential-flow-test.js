const { expect } = require("chai");
const { ethers } = require("hardhat");
const { MerkleTree } = require('merkletreejs');
const keccak256 = require('keccak256');

function hashEntry(entry) {
  return keccak256(Buffer.from(JSON.stringify(entry)));
}

describe("CredentialRegistry end-to-end flow", function () {
  it("issuer registers root and holder proves selective disclosure", async function () {
    const [owner, issuer, holder] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.connect(owner).deploy();
    await registry.deployed();

    // Owner authorizes issuer
    await registry.connect(owner).addIssuer(issuer.address);

    // Sample transcript (each course is a leaf)
    const transcript = [
      { course: "CS101", grade: "A" },
      { course: "MATH201", grade: "B+" },
      { course: "CS202", grade: "A-" }
    ];

    const leaves = transcript.map(hashEntry);
    const tree = new MerkleTree(leaves, keccak256, { hashLeaves: false, sortPairs: true });
    const root = tree.getRoot();
    const rootHex = '0x' + root.toString('hex');

    // Issuer signs the root using ECC (ethers signer)
    const signature = await issuer.signMessage(ethers.utils.arrayify(rootHex));

    // Issuer registers the root on-chain
    await registry.connect(issuer).registerRoot(rootHex);

    // Holder proves possession of CS101
    const leaf = leaves[0];
    const proof = tree.getHexProof(leaf);

    // Verify proof locally
    const validProof = tree.verify(proof, leaf, root);
    expect(validProof).to.equal(true);

    // Recover signer from signature and compare to issuer
    const recovered = ethers.utils.verifyMessage(ethers.utils.arrayify(rootHex), signature);
    expect(recovered.toLowerCase()).to.equal(issuer.address.toLowerCase());

    // Check on-chain registry
    const issuerOnChain = await registry.issuerOfRoot(rootHex);
    expect(issuerOnChain.toLowerCase()).to.equal(issuer.address.toLowerCase());
    const revoked = await registry.isRevoked(rootHex);
    expect(revoked).to.equal(false);
  });

  it("registerRootWithSignature (EIP-712) via relayer works", async function () {
    const [owner, issuer, relayer] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.connect(owner).deploy();
    await registry.deployed();

    // Owner authorizes issuer
    await registry.connect(owner).addIssuer(issuer.address);

    const transcript = [
      { course: "CS101", grade: "A" },
      { course: "MATH201", grade: "B+" }
    ];

    const leaves = transcript.map(hashEntry);
    const tree = new MerkleTree(leaves, keccak256, { hashLeaves: false, sortPairs: true });
    const root = tree.getRoot();
    const rootHex = '0x' + root.toString('hex');

    const timestamp = Math.floor(Date.now() / 1000);
    const network = await ethers.provider.getNetwork();
    const domain = {
      name: 'CredentialRegistry',
      version: '1',
      chainId: network.chainId,
      verifyingContract: registry.address,
    };
    const types = {
      RegisterRoot: [
        { name: 'root', type: 'bytes32' },
        { name: 'timestamp', type: 'uint64' }
      ]
    };

    // issuer signs typed data
    const signature = await issuer._signTypedData(domain, types, { root: rootHex, timestamp });

    // relayer submits the signature
    await registry.connect(relayer).registerRootWithSignature(rootHex, timestamp, signature);

    const issuerOnChain = await registry.issuerOfRoot(rootHex);
    expect(issuerOnChain.toLowerCase()).to.equal(issuer.address.toLowerCase());
  });

  it("registerRootWithSignature rejects signatures from non-issuers", async function () {
    const [owner, issuer, relayer, attacker] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.connect(owner).deploy();
    await registry.deployed();

    // Owner authorizes issuer only
    await registry.connect(owner).addIssuer(issuer.address);

    const transcript = [ { course: "CS101", grade: "A" } ];
    const leaves = transcript.map(hashEntry);
    const tree = new MerkleTree(leaves, keccak256, { hashLeaves: false, sortPairs: true });
    const root = tree.getRoot();
    const rootHex = '0x' + root.toString('hex');

    const timestamp = Math.floor(Date.now() / 1000);
    const network = await ethers.provider.getNetwork();
    const domain = {
      name: 'CredentialRegistry',
      version: '1',
      chainId: network.chainId,
      verifyingContract: registry.address,
    };
    const types = { RegisterRoot: [ { name: 'root', type: 'bytes32' }, { name: 'timestamp', type: 'uint64' } ] };

    // attacker (not authorized) signs
    const badSig = await attacker._signTypedData(domain, types, { root: rootHex, timestamp });

    await expect(
      registry.connect(relayer).registerRootWithSignature(rootHex, timestamp, badSig)
    ).to.be.revertedWith('Signature not from authorized issuer');
  });
});
