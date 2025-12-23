// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title CipherGrid
/// @notice 10x10 treasure grid where players dig for encrypted rewards
contract CipherGrid is ZamaEthereumConfig {
    uint8 public constant GRID_SIZE = 10;

    struct PlayerState {
        bool joined;
        uint256 dugMask;
        euint32 score;
    }

    mapping(address => PlayerState) private _players;

    error AlreadyJoined();
    error NotJoined();
    error InvalidCoordinate(uint8 x, uint8 y);
    error CellAlreadyDug(uint8 x, uint8 y);

    event PlayerJoined(address indexed player);
    event TreasureDug(address indexed player, uint8 x, uint8 y);

    /// @notice Join the game and initialize the encrypted score
    function joinGame() external {
        PlayerState storage player = _players[msg.sender];
        if (player.joined) {
            revert AlreadyJoined();
        }

        player.joined = true;
        player.score = FHE.asEuint32(0);

        FHE.allowThis(player.score);
        FHE.allow(player.score, msg.sender);

        emit PlayerJoined(msg.sender);
    }

    /// @notice Dig for treasure at a grid coordinate
    /// @param x The x coordinate (1-10)
    /// @param y The y coordinate (1-10)
    function dig(uint8 x, uint8 y) external {
        PlayerState storage player = _players[msg.sender];
        if (!player.joined) {
            revert NotJoined();
        }

        uint8 index = _cellIndex(x, y);
        uint256 mask = uint256(1) << index;
        if (player.dugMask & mask != 0) {
            revert CellAlreadyDug(x, y);
        }

        player.dugMask |= mask;

        euint32 reward = FHE.randEuint32(100);
        reward = FHE.add(reward, FHE.asEuint32(1));
        player.score = FHE.add(player.score, reward);

        FHE.allowThis(player.score);
        FHE.allow(player.score, msg.sender);

        emit TreasureDug(msg.sender, x, y);
    }

    /// @notice Returns whether a player has joined
    function isJoined(address player) external view returns (bool) {
        return _players[player].joined;
    }

    /// @notice Returns the bitmask of dug cells for a player
    function getDugMask(address player) external view returns (uint256) {
        return _players[player].dugMask;
    }

    /// @notice Returns whether a player has dug a specific cell
    function hasDug(address player, uint8 x, uint8 y) external view returns (bool) {
        uint8 index = _cellIndex(x, y);
        uint256 mask = uint256(1) << index;
        return _players[player].dugMask & mask != 0;
    }

    /// @notice Returns the encrypted score for a player
    function getScore(address player) external view returns (euint32) {
        return _players[player].score;
    }

    function _cellIndex(uint8 x, uint8 y) internal pure returns (uint8) {
        if (x < 1 || x > GRID_SIZE || y < 1 || y > GRID_SIZE) {
            revert InvalidCoordinate(x, y);
        }
        return uint8((uint16(y) - 1) * GRID_SIZE + (x - 1));
    }
}
