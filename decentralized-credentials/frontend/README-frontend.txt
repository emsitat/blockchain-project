CredProof Frontend
==================

This frontend was redesigned as a polished CredProof demo UI with four sections:
- Home
- Issuer
- Student
- Verifier

Recommended flow:
1. Run Start_Blockchain_Demo.bat or run start-demo.sh inside WSL.
2. Open http://localhost:5173.
3. Connect MetaMask on the Hardhat Local network.
4. In Student tab, click Generate Merkle Root & Proof.
5. In Issuer tab, register the generated Merkle root.
6. In Verifier tab, verify the proof, check revocation, revoke root, and check status again.

Note:
MetaMask cannot be auto-connected or auto-confirmed for security reasons. The demo launcher can deploy the contract and grant ISSUER_ROLE automatically, but the user still needs to connect/confirm in MetaMask.


ECC / EIP-712 SIGNATURE FLOW
----------------------------
The issuer page now includes two flows:
1. Recommended flow: Sign Credential Root -> registerRootWithSignature(...).
   This demonstrates the project requirement that the university/issuer wallet signs the credential root using ECC/EIP-712.
   The smart contract recovers the signer and checks ISSUER_ROLE before accepting the root.
2. Direct fallback: Direct registerRoot(root).
   This is kept only for simple live testing when the connected wallet already has ISSUER_ROLE.

For presentation, use the recommended signature flow first.
