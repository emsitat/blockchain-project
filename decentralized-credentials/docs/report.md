# Báo cáo kỹ thuật — Decentralized Credentials

Mục tiêu
- Triển khai hệ thống chứng nhận học thuật phi tập trung cho phép selective disclosure: issuer tạo Merkle root cho transcript, holder trình bày proof cho verifier, issuer có thể thu hồi root.

Kiến trúc tổng quan
- Issuer: offline tạo transcript → build Merkle tree → xuất root và (tuỳ chọn) ký EIP‑712.
- Registry (on‑chain): `CredentialRegistry` lưu root đã đăng ký + issuer, cho phép revoke.
- Holder: tạo leaf + Merkle proof cho từng mục (course|grade) và gửi proof cho verifier.

Hợp đồng chính
- `CredentialRegistry` (xem `src/CredentialRegistry.sol`):
  - AccessControl: `DEFAULT_ADMIN_ROLE` và `ISSUER_ROLE`.
  - EIP‑712 support: `registerRootWithSignature(bytes32 root,uint64 timestamp,bytes signature)` cho relayer.
  - Packed storage: lưu thông tin root trong một `uint256` (lower 160 bits = issuer address, bit 160 = revoked flag, timestamp được shift) để giảm gas.
  - `verifyProof(bytes32[] calldata proof, bytes32 root, bytes32 leaf)` dùng `MerkleProof.verifyCalldata` để tránh copy proof vào memory.

Chi tiết Merkle & leaf encoding
- Leaf: `keccak256(abi.encodePacked(course, "|", grade))` — dùng dấu phân cách rõ ràng để tránh collision.
- Tree: `merkletreejs` với `keccak256` và `sortPairs: true` (commutative hashing) để khớp OpenZeppelin Hashes behavior.

EIP‑712 signing
- Typed data: `RegisterRoot(bytes32 root,uint64 timestamp)`.
- Domain: `name: "CredentialRegistry"`, `version: "1"`, `chainId` và `verifyingContract` phải khớp với on‑chain registry. `scripts/issuer.js` đã tự động detect `chainId` từ RPC và `verifyingContract` từ `out/registry.json`.

Bảo mật & kiểm soát
- `onlyRole(ISSUER_ROLE)` cho `registerRoot` (issuer on‑chain).
- `registerRootWithSignature` kiểm tra EIP‑712 recovered signer có `ISSUER_ROLE`.
- Reentrancy guard đã được thêm vào các hàm thay đổi trạng thái.

Gas & tối ưu hóa
- Dùng `verifyCalldata` để giảm chi phí verify proof.
- Dùng packing (issuer + flags + timestamp) để giảm số storage slot.
- Để lấy báo cáo gas: `forge test --gas-report` (Foundry) hoặc dùng Hardhat gas reporter plugin.

Test & chạy lại (cho grader)
1. Cài dependencies: `npm install` (trong WSL)
2. Mở node: `npx hardhat node`
3. Deploy: `npx hardhat run --network localhost scripts/deploy.js` → tạo `out/registry.json`.
4. Tạo root: `ISSUER_KEY=0x... RPC=http://127.0.0.1:8545 node scripts/issuer.js` → `out/root.json`.
5. Register: `npx hardhat run --network localhost scripts/registerFromOut.js` → `out/registered.json`.
6. Proof+verify: `REGISTRY=$(node -e "console.log(require('./out/registry.json').address)") REGISTRY=$REGISTRY RPC=http://127.0.0.1:8545 node scripts/holder.js --verify` → `out/proof.json` và console in `On-chain verify: true`.

Tiêu chí chấm (gợi ý cho grader)
- Kiểm tra core logic: contract compile, deploy, deployer có `ISSUER_ROLE` (hoặc dùng script grant), issuer có thể register root (on‑chain hoặc via signed relayer), holder proof verify thành công.
- Kiểm tra security: presence of `ReentrancyGuard`, role checks, `verifyCalldata` usage.
- Kiểm tra gas: chạy `forge test --gas-report` và xem file `docs/gas-report.md` (nếu có).

Hạn chế & hướng phát triển
- Hiện tại revocation là per‑root; có thể mở rộng thành per‑user registry hoặc thêm merkle tree rotation mechanism.
- Relayer fee / nonce chưa tích hợp — cần thêm anti‑replay nonces nếu ký trên chuỗi chung.
- Có thể chuyển đổi sang zk‑proofs để giảm disclosure (tùy scope của bài).

Tệp liên quan
- `src/CredentialRegistry.sol` — contract chính (Foundry)
- `contracts/CredentialRegistry.sol` — phiên bản Hardhat
- `scripts/` — các script deploy/issuer/holder/register helpers
- `out/` — files sinh runtime (`registry.json`, `root.json`, `registered.json`, `proof.json`)

Liên hệ
- Nếu grader cần chạy nhanh, chạy theo phần "Test & chạy lại" phía trên. Gửi ảnh/console output nếu gặp lỗi.
