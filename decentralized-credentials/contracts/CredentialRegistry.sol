// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/**
 * @title CredentialRegistry
 * @dev Registry of Merkle roots issued by authorized issuers.
 * - Uses AccessControl for issuer management
 * - Uses packed storage for root info to reduce gas
 * - Supports EIP-712 signed root registration (register via issuer signature)
 * - Provides on-chain Merkle proof verify helper
 */
contract CredentialRegistry is AccessControl, EIP712, ReentrancyGuard {
    using ECDSA for bytes32;

    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    // Packed root info: lower 160 bits = issuer address
    // bit 160 = revoked flag
    // bits 161..224 = uint64 timestamp
    mapping(bytes32 => uint256) private roots;

    // Masks & shifts
    uint256 private constant ADDRESS_MASK = (uint256(1) << 160) - 1;
    uint256 private constant REVOKED_FLAG = uint256(1) << 160;
    uint256 private constant TIMESTAMP_SHIFT = 161;

    bytes32 private constant REGISTER_ROOT_TYPEHASH = keccak256("RegisterRoot(bytes32 root,uint64 timestamp)");

    event IssuerAdded(address indexed issuer);
    event IssuerRemoved(address indexed issuer);
    event RootRegistered(bytes32 indexed root, address indexed issuer, uint64 timestamp);
    event RootRevoked(bytes32 indexed root, address indexed issuer);

    constructor() EIP712("CredentialRegistry", "1") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /**
     * @dev Add an issuer (admin only)
     */
    function addIssuer(address _issuer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        grantRole(ISSUER_ROLE, _issuer);
        emit IssuerAdded(_issuer);
    }

    /**
     * @dev Remove an issuer (admin only)
     */
    function removeIssuer(address _issuer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        revokeRole(ISSUER_ROLE, _issuer);
        emit IssuerRemoved(_issuer);
    }

    /**
     * @dev Register a Merkle root (issuer only). Timestamp recorded as current block timestamp.
     */
    function registerRoot(bytes32 _root) external nonReentrant onlyRole(ISSUER_ROLE) {
        require(_root != bytes32(0), "Invalid root");
        _registerRoot(_root, msg.sender, uint64(block.timestamp));
    }

    /**
     * @dev Register a Merkle root using an EIP-712 signature produced by an authorized issuer.
     * Allows off-chain signing by issuer and on-chain registration by any relayer.
     */
    function registerRootWithSignature(bytes32 _root, uint64 timestamp, bytes calldata signature) external nonReentrant {
        require(_root != bytes32(0), "Invalid root");
        bytes32 structHash = keccak256(abi.encode(REGISTER_ROOT_TYPEHASH, _root, timestamp));
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer = ECDSA.recover(digest, signature);
        require(hasRole(ISSUER_ROLE, signer), "Signature not from authorized issuer");
        _registerRoot(_root, signer, timestamp);
    }

    function _registerRoot(bytes32 _root, address issuerAddr, uint64 timestamp) internal {
        require(_getIssuer(_root) == address(0), "Root already registered");
        uint256 packed = uint256(uint160(issuerAddr)) | (uint256(timestamp) << TIMESTAMP_SHIFT);
        roots[_root] = packed;
        emit RootRegistered(_root, issuerAddr, timestamp);
    }

    /**
     * @dev Revoke a previously registered root. Can be called by issuer who registered it or admin.
     */
    function revokeRoot(bytes32 _root) external nonReentrant {
        address rIssuer = _getIssuer(_root);
        require(rIssuer != address(0), "Root not found");
        require(msg.sender == rIssuer || hasRole(DEFAULT_ADMIN_ROLE, msg.sender), "Not authorized to revoke");
        // forge-lint: disable-next-line(unsafe-typecast)
        // Setting revoked flag in packed storage
        roots[_root] = roots[_root] | REVOKED_FLAG;
        emit RootRevoked(_root, rIssuer);
    }

    /**
     * @dev Check revocation status
     */
    function isRevoked(bytes32 _root) public view returns (bool) {
        return (roots[_root] & REVOKED_FLAG) != 0;
    }

    /**
     * @dev Return issuer who registered the root
     */
    function issuerOfRoot(bytes32 _root) public view returns (address) {
        return _getIssuer(_root);
    }

    function _getIssuer(bytes32 _root) internal view returns (address) {
        uint256 packed = roots[_root];
        return address(uint160(packed & ADDRESS_MASK));
    }

    /**
     * @dev Exposes the EIP-712 digest used by registerRootWithSignature.
     * This is useful for tests, scripts, and demos that need to show the exact signed message.
     */
    function getTypedDataHash(bytes32 root, uint64 timestamp) external view returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(REGISTER_ROOT_TYPEHASH, root, timestamp));
        return _hashTypedDataV4(structHash);
    }

    function getRootInfo(bytes32 _root) external view returns (address issuer, bool revokedFlag, uint64 timestamp) {
        uint256 packed = roots[_root];
        issuer = address(uint160(packed & ADDRESS_MASK));
        revokedFlag = (packed & REVOKED_FLAG) != 0;
        timestamp = uint64(packed >> TIMESTAMP_SHIFT);
    }

    /**
     * @dev On-chain helper to verify a Merkle proof (pure function). Useful for verifier UIs calling the contract.
     */
    function verifyProof(bytes32[] calldata proof, bytes32 root, bytes32 leaf) external pure returns (bool) {
        return MerkleProof.verifyCalldata(proof, root, leaf);
    }
}
