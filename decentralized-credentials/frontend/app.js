const ABI = [
  "function registerRoot(bytes32 _root) external",
  "function registerRootWithSignature(bytes32 _root, uint64 timestamp, bytes signature) external",
  "function getTypedDataHash(bytes32 root, uint64 timestamp) external view returns (bytes32)",
  "function revokeRoot(bytes32 _root) external",
  "function issuerOfRoot(bytes32 _root) external view returns (address)",
  "function isRevoked(bytes32 _root) external view returns (bool)",
  "function verifyProof(bytes32[] proof, bytes32 root, bytes32 leaf) external pure returns (bool)",
  "function getRootInfo(bytes32 _root) external view returns (address issuer, bool revokedFlag, uint64 timestamp)"
];

const DEFAULT_REGISTRY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
let provider;
let signer;
let lastSignature = "";
let lastSignedRoot = "";
let lastSignedTimestamp = "";

const $ = (id) => document.getElementById(id);

function output(message) {
  const box = $("output");
  box.textContent = typeof message === "string" ? message : JSON.stringify(message, null, 2);
}

function short(address) {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function setPage(sectionId) {
  document.querySelectorAll(".page").forEach((page) => page.classList.remove("active-page"));
  document.querySelectorAll(".nav-link").forEach((button) => button.classList.remove("active"));
  const target = document.getElementById(sectionId);
  if (target) target.classList.add("active-page");
  document.querySelectorAll(`[data-section="${sectionId}"]`).forEach((button) => button.classList.add("active"));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function saveRegistryAddress() {
  localStorage.setItem("registryAddress", $("registryAddress").value.trim());
}

function getRegistryAddress() {
  const address = $("registryAddress").value.trim();
  if (!ethers.utils.isAddress(address)) {
    throw new Error("Invalid registry address. Paste the address printed after deployment.");
  }
  saveRegistryAddress();
  return address;
}

function getContract() {
  if (!provider) throw new Error("Please connect MetaMask first.");
  return new ethers.Contract(getRegistryAddress(), ABI, signer || provider);
}

async function ensureWallet() {
  if (!provider || !signer) {
    await connectWallet();
  }
  if (!provider || !signer) {
    throw new Error("Please connect MetaMask first.");
  }
}

function fillCurrentTimestamp() {
  const now = Math.floor(Date.now() / 1000);
  $("signatureTimestamp").value = String(now);
  return now;
}

function getSignatureTimestamp() {
  const raw = $("signatureTimestamp").value.trim() || String(fillCurrentTimestamp());
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("Timestamp must be a positive Unix timestamp.");
  }
  return value;
}

async function getEip712Payload() {
  await ensureWallet();
  const network = await provider.getNetwork();
  const root = getRoot();
  const timestamp = getSignatureTimestamp();
  const registryAddress = getRegistryAddress();

  const domain = {
    name: "CredentialRegistry",
    version: "1",
    chainId: network.chainId,
    verifyingContract: registryAddress
  };

  const types = {
    RegisterRoot: [
      { name: "root", type: "bytes32" },
      { name: "timestamp", type: "uint64" }
    ]
  };

  const value = { root, timestamp };
  return { domain, types, value, root, timestamp, registryAddress };
}

function getRoot() {
  const root = $("rootInput").value.trim();
  if (!ethers.utils.isHexString(root, 32)) {
    throw new Error("Merkle root must be bytes32: 0x + 64 hex characters.");
  }
  return root;
}

async function connectWallet() {
  try {
    if (!window.ethereum) throw new Error("MetaMask is not available in this browser.");
    provider = new ethers.providers.Web3Provider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    signer = provider.getSigner();
    const address = await signer.getAddress();
    const network = await provider.getNetwork();
    $("walletStatus").textContent = `Connected: ${short(address)} | Chain ID: ${network.chainId}`;
    $("connectBtn").textContent = short(address);
    output({ wallet: address, chainId: network.chainId, note: network.chainId === 31337 ? "Hardhat Local detected" : "Switch MetaMask to Hardhat Local if transactions fail." });
  } catch (err) {
    output(`Connect failed: ${err.message || err}`);
  }
}

async function waitTx(tx, successMessage) {
  output(`Submitted tx: ${tx.hash}\nWaiting for confirmation...`);
  const receipt = await tx.wait();
  output({ message: successMessage, transactionHash: receipt.transactionHash, status: receipt.status, gasUsed: receipt.gasUsed.toString() });
}

function cleanError(err) {
  const message = err?.reason || err?.data?.message || err?.error?.message || err?.message || String(err);
  if (message.includes("missing role")) {
    return "This wallet is not an authorized issuer. Run the demo launcher or grant ISSUER_ROLE to this MetaMask address, then try again.";
  }
  if (message.includes("Root already registered")) {
    return "Root already registered. Generate a new Merkle root or change the root value.";
  }
  return message;
}

function hashLeaf(studentId, courseCode, courseName, grade) {
  return ethers.utils.keccak256(
    ethers.utils.defaultAbiCoder.encode(
      ["string", "string", "string", "string"],
      [studentId, courseCode, courseName, grade]
    )
  );
}

function hashPair(a, b) {
  const [left, right] = BigInt(a) <= BigInt(b) ? [a, b] : [b, a];
  return ethers.utils.keccak256(ethers.utils.concat([left, right]));
}

function buildMerkleTree(leaves) {
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const current = levels[levels.length - 1];
    const next = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i];
      const right = current[i + 1] || current[i];
      next.push(hashPair(left, right));
    }
    levels.push(next);
  }
  return levels;
}

function getProof(levels, index) {
  const proof = [];
  let idx = index;
  for (let level = 0; level < levels.length - 1; level++) {
    const nodes = levels[level];
    const pairIndex = idx % 2 === 0 ? idx + 1 : idx - 1;
    if (pairIndex < nodes.length) proof.push(nodes[pairIndex]);
    idx = Math.floor(idx / 2);
  }
  return proof;
}

function generateMerkleProof() {
  try {
    const selected = {
      studentId: $("studentId").value.trim(),
      courseCode: $("courseCode").value.trim(),
      courseName: $("courseName").value.trim(),
      grade: $("grade").value.trim()
    };

    const transcript = [
      selected,
      { studentId: selected.studentId, courseCode: "IT3020", courseName: "Database Systems", grade: "B+" },
      { studentId: selected.studentId, courseCode: "IT3030", courseName: "Network Security", grade: "A-" },
      { studentId: selected.studentId, courseCode: "IT3040", courseName: "Software Engineering", grade: "B" }
    ];

    const leaves = transcript.map((item) => hashLeaf(item.studentId, item.courseCode, item.courseName, item.grade));
    const levels = buildMerkleTree(leaves);
    const root = levels[levels.length - 1][0];
    const proof = getProof(levels, 0);

    $("rootInput").value = root;
    $("leafInput").value = leaves[0];
    $("proofInput").value = JSON.stringify(proof, null, 2);

    output({
      generatedFor: selected,
      leaf: leaves[0],
      merkleRoot: root,
      proof,
      explanation: "Only this course leaf and its Merkle proof need to be shared. The rest of the transcript remains private."
    });
    setPage("issuer");
  } catch (err) {
    output(`Generate proof failed: ${cleanError(err)}`);
  }
}


async function signCredentialRoot() {
  try {
    const { domain, types, value, root, timestamp, registryAddress } = await getEip712Payload();
    const issuer = await signer.getAddress();
    const signature = await signer._signTypedData(domain, types, value);
    lastSignature = signature;
    lastSignedRoot = root;
    lastSignedTimestamp = String(timestamp);
    $("signatureOutput").value = signature;

    let digest = "";
    try {
      digest = await getContract().getTypedDataHash(root, timestamp);
    } catch (_) {
      digest = "Unable to read digest from contract, but signature was created.";
    }

    output({
      message: "Credential root signed with issuer wallet using ECC / EIP-712.",
      issuerWallet: issuer,
      registryAddress,
      root,
      timestamp,
      signature,
      typedDataDigest: digest,
      note: "This proves that the university/authorized issuer wallet approved this Merkle root before on-chain registration."
    });
  } catch (err) {
    output(`Sign failed: ${cleanError(err)}`);
  }
}

async function registerRootWithSignature() {
  try {
    await ensureWallet();
    const contract = getContract();
    const root = getRoot();
    const timestamp = getSignatureTimestamp();
    const signature = $("signatureOutput").value.trim();

    if (!signature || !ethers.utils.isHexString(signature)) {
      throw new Error("Missing signature. Click 'Sign Credential Root' first.");
    }
    if (lastSignedRoot && lastSignedRoot.toLowerCase() !== root.toLowerCase()) {
      throw new Error("The signature was created for a different root. Sign the current root again.");
    }
    if (lastSignedTimestamp && lastSignedTimestamp !== String(timestamp)) {
      throw new Error("The signature timestamp changed. Sign again before registering.");
    }

    await waitTx(
      await contract.registerRootWithSignature(root, timestamp, signature),
      "Credential root registered successfully using issuer EIP-712 signature."
    );
  } catch (err) {
    output(`Register with signature failed: ${cleanError(err)}`);
  }
}

async function registerRoot() {
  try {
    const contract = getContract();
    await waitTx(await contract.registerRoot(getRoot()), "Credential root registered successfully by direct issuer transaction.");
  } catch (err) {
    output(`Register failed: ${cleanError(err)}`);
  }
}

async function checkIssuer() {
  try {
    const issuer = await getContract().issuerOfRoot(getRoot());
    output({ root: getRoot(), issuer, registered: issuer !== ethers.constants.AddressZero });
  } catch (err) {
    output(`Check issuer failed: ${cleanError(err)}`);
  }
}

async function checkRevoked() {
  try {
    const contract = getContract();
    const root = getRoot();
    const info = await contract.getRootInfo(root);
    output({ root, issuer: info.issuer, revoked: info.revokedFlag, timestamp: info.timestamp.toString() });
  } catch (err) {
    output(`Check revoked failed: ${cleanError(err)}`);
  }
}

async function revokeRoot() {
  try {
    await waitTx(await getContract().revokeRoot(getRoot()), "Credential root revoked successfully.");
  } catch (err) {
    output(`Revoke failed: ${cleanError(err)}`);
  }
}

async function verifyProof() {
  try {
    const leaf = $("leafInput").value.trim();
    if (!ethers.utils.isHexString(leaf, 32)) throw new Error("Leaf must be bytes32.");
    const proof = JSON.parse($("proofInput").value || "[]");
    const ok = await getContract().verifyProof(proof, getRoot(), leaf);
    output({ proofValid: ok, selectiveDisclosure: ok ? "The disclosed course belongs to the registered transcript root." : "Proof is invalid for this root/leaf." });
  } catch (err) {
    output(`Verify failed: ${cleanError(err)}`);
  }
}

window.addEventListener("load", () => {
  $("registryAddress").value = localStorage.getItem("registryAddress") || DEFAULT_REGISTRY;

  document.querySelectorAll("[data-section]").forEach((item) => {
    item.addEventListener("click", () => setPage(item.dataset.section));
  });

  $("connectBtn").onclick = connectWallet;
  const connectBtn2 = $("connectBtn2");
  if (connectBtn2) connectBtn2.onclick = connectWallet;
  $("defaultAddressBtn").onclick = () => {
    $("registryAddress").value = DEFAULT_REGISTRY;
    saveRegistryAddress();
    output(`Registry address set to ${DEFAULT_REGISTRY}`);
  };
  $("registryAddress").addEventListener("change", saveRegistryAddress);

  $("generateProofBtn").onclick = generateMerkleProof;
  $("fillTimestampBtn").onclick = () => {
    fillCurrentTimestamp();
    output("Current Unix timestamp filled for EIP-712 signing.");
  };
  $("signRootBtn").onclick = signCredentialRoot;
  $("registerSignedBtn").onclick = registerRootWithSignature;
  fillCurrentTimestamp();
  $("registerBtn").onclick = registerRoot;
  $("issuerBtn").onclick = checkIssuer;
  $("revokedBtn").onclick = checkRevoked;
  $("revokeBtn").onclick = revokeRoot;
  $("verifyBtn").onclick = verifyProof;
});
