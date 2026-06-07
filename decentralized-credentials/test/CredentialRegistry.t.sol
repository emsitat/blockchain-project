// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../contracts/CredentialRegistry.sol";

contract CredentialRegistryTest is Test {
    CredentialRegistry registry;

    address owner;
    address issuer;
    address holder;
    address relayer;
    address attacker;

    bytes32 constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    function setUp() public {
        owner = vm.addr(1);
        issuer = vm.addr(2);
        holder = vm.addr(3);
        relayer = vm.addr(4);
        attacker = vm.addr(5);

        vm.prank(owner);
        registry = new CredentialRegistry();

        vm.prank(owner);
        registry.addIssuer(issuer);
    }

    function _leaf(string memory course, string memory grade) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(course, "|", grade));
    }

    function _hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function _computeRoot(bytes32[] memory nodes) internal pure returns (bytes32) {
        uint256 n = nodes.length;
        if (n == 0) return bytes32(0);
        while (n > 1) {
            uint256 j = 0;
            for (uint256 i = 0; i < n; i += 2) {
                bytes32 left = nodes[i];
                bytes32 right = (i + 1 < n) ? nodes[i + 1] : nodes[i];
                nodes[j++] = _hashPair(left, right);
            }
            n = j;
        }
        return nodes[0];
    }

    function _getProof(bytes32[] memory original, uint256 index) internal pure returns (bytes32[] memory) {
        bytes32[] memory nodes = new bytes32[](original.length);
        for (uint256 i = 0; i < original.length; i++) nodes[i] = original[i];

        uint256 n = nodes.length;
        bytes32[] memory proof = new bytes32[](256);
        uint256 proofLen = 0;
        uint256 idx = index;

        while (n > 1) {
            uint256 m = (n + 1) / 2;
            bytes32[] memory next = new bytes32[](m);
            for (uint256 i = 0; i < n; i += 2) {
                bytes32 left = nodes[i];
                bytes32 right = (i + 1 < n) ? nodes[i + 1] : nodes[i];
                next[i / 2] = _hashPair(left, right);
                if (i == idx) {
                    proof[proofLen++] = right;
                    idx = i / 2;
                } else if (i + 1 == idx) {
                    proof[proofLen++] = left;
                    idx = i / 2;
                }
            }
            nodes = next;
            n = nodes.length;
        }

        bytes32[] memory out = new bytes32[](proofLen);
        for (uint256 i = 0; i < proofLen; i++) out[i] = proof[i];
        return out;
    }

    function _sampleRootAndProof(uint256 proveIndex)
        internal
        pure
        returns (bytes32 root, bytes32 leaf, bytes32[] memory proof)
    {
        bytes32[] memory leaves = new bytes32[](4);
        leaves[0] = _leaf("CS101", "A");
        leaves[1] = _leaf("MATH201", "B+");
        leaves[2] = _leaf("CS202", "A-");
        leaves[3] = _leaf("HIST100", "B");

        bytes32[] memory tmp = new bytes32[](4);
        for (uint256 i = 0; i < leaves.length; i++) tmp[i] = leaves[i];
        root = _computeRoot(tmp);
        leaf = leaves[proveIndex];
        proof = _getProof(leaves, proveIndex);
    }

    function test_register_and_verify() public {
        (bytes32 root, bytes32 leaf, bytes32[] memory proof) = _sampleRootAndProof(0);

        vm.prank(issuer);
        registry.registerRoot(root);

        assertTrue(registry.verifyProof(proof, root, leaf), "proof should verify");
        assertEq(registry.issuerOfRoot(root), issuer, "issuer should match");
        assertFalse(registry.isRevoked(root), "should not be revoked");
    }

    function test_register_rejects_duplicate_root() public {
        (bytes32 root,,) = _sampleRootAndProof(1);

        vm.prank(issuer);
        registry.registerRoot(root);

        vm.prank(issuer);
        vm.expectRevert(bytes("Root already registered"));
        registry.registerRoot(root);
    }

    function test_register_rejects_zero_root() public {
        vm.prank(issuer);
        vm.expectRevert(bytes("Invalid root"));
        registry.registerRoot(bytes32(0));
    }

    function test_register_requires_issuer_role() public {
        (bytes32 root,,) = _sampleRootAndProof(2);

        vm.prank(holder);
        vm.expectRevert();
        registry.registerRoot(root);
    }

    function test_register_with_signature_success() public {
        (bytes32 root,,) = _sampleRootAndProof(2);
        uint64 timestamp = uint64(block.timestamp);
        bytes32 digest = registry.getTypedDataHash(root, timestamp);

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(2, digest);
        bytes memory sig = abi.encodePacked(r, s, v);

        vm.prank(relayer);
        registry.registerRootWithSignature(root, timestamp, sig);

        assertEq(registry.issuerOfRoot(root), issuer, "issuer should match after signature registration");
    }

    function test_register_with_signature_rejects_non_issuer() public {
        (bytes32 root,,) = _sampleRootAndProof(0);
        uint64 timestamp = uint64(block.timestamp);
        bytes32 digest = registry.getTypedDataHash(root, timestamp);

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(5, digest);
        bytes memory sig = abi.encodePacked(r, s, v);

        vm.prank(relayer);
        vm.expectRevert(bytes("Signature not from authorized issuer"));
        registry.registerRootWithSignature(root, timestamp, sig);
    }

    function test_revoke_and_permissions() public {
        (bytes32 root,,) = _sampleRootAndProof(0);

        vm.prank(issuer);
        registry.registerRoot(root);

        vm.prank(holder);
        vm.expectRevert(bytes("Not authorized to revoke"));
        registry.revokeRoot(root);

        vm.prank(issuer);
        registry.revokeRoot(root);
        assertTrue(registry.isRevoked(root), "should be revoked");
    }

    function test_admin_can_revoke() public {
        (bytes32 root,,) = _sampleRootAndProof(1);

        vm.prank(issuer);
        registry.registerRoot(root);

        vm.prank(owner);
        registry.revokeRoot(root);
        assertTrue(registry.isRevoked(root), "admin should revoke");
    }

    function test_verify_proof_negative_cases() public view {
        (bytes32 root, bytes32 leaf, bytes32[] memory proof) = _sampleRootAndProof(0);

        bytes32 fakeLeaf = _leaf("CS101", "F");
        assertFalse(registry.verifyProof(proof, root, fakeLeaf), "tampered leaf should not verify");

        bytes32[] memory emptyProof = new bytes32[](0);
        assertFalse(registry.verifyProof(emptyProof, root, leaf), "empty proof should not verify");
    }
}
