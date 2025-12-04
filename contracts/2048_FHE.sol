pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract TwentyFortyEightFHE is SepoliaConfig {
    using FHE for *;

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error InvalidBatchState();
    error InvalidCoordinates();
    error InvalidValue();
    error GameNotActive();
    error InvalidMove();
    error ReplayDetected();
    error StateMismatch();
    error DecryptionFailed();

    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event GamePaused(address indexed account);
    event GameUnpaused(address indexed account);
    event CooldownChanged(uint256 oldCooldown, uint256 newCooldown);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event GameStarted(uint256 indexed gameId, address indexed player);
    event MoveMade(uint256 indexed gameId, address indexed player, uint256 moveDirection);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed gameId);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed gameId, uint256 score);

    enum Direction { Up, Down, Left, Right }

    struct DecryptionContext {
        uint256 gameId;
        bytes32 stateHash;
        bool processed;
    }

    struct Game {
        address player;
        uint256 lastMoveTime;
        mapping(uint8 /* x */ => mapping(uint8 /* y */ => euint32)) board;
        bool active;
        bool gameOver;
    }

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    uint256 public currentBatchId;
    bool public batchOpen;
    mapping(uint256 => DecryptionContext) public decryptionContexts;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;
    mapping(uint256 => Game) public games;
    uint256 public gameCounter;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown() {
        uint256 currentTime = block.timestamp;
        if (currentTime - lastSubmissionTime[msg.sender] < cooldownSeconds) {
            revert CooldownActive();
        }
        lastSubmissionTime[msg.sender] = currentTime;
        _;
    }

    modifier checkDecryptionCooldown() {
        uint256 currentTime = block.timestamp;
        if (currentTime - lastDecryptionRequestTime[msg.sender] < cooldownSeconds) {
            revert CooldownActive();
        }
        lastDecryptionRequestTime[msg.sender] = currentTime;
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        cooldownSeconds = 30;
        gameCounter = 0;
    }

    function addProvider(address provider) external onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        isProvider[provider] = false;
        emit ProviderRemoved(provider);
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit GamePaused(msg.sender);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit GameUnpaused(msg.sender);
    }

    function setCooldown(uint256 newCooldown) external onlyOwner {
        uint256 oldCooldown = cooldownSeconds;
        cooldownSeconds = newCooldown;
        emit CooldownChanged(oldCooldown, newCooldown);
    }

    function openBatch() external onlyOwner {
        if (batchOpen) revert InvalidBatchState();
        currentBatchId++;
        batchOpen = true;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() external onlyOwner {
        if (!batchOpen) revert InvalidBatchState();
        batchOpen = false;
        emit BatchClosed(currentBatchId);
    }

    function startGame() external whenNotPaused checkCooldown {
        gameCounter++;
        Game storage game = games[gameCounter];
        game.player = msg.sender;
        game.lastMoveTime = block.timestamp;
        game.active = true;
        game.gameOver = false;
        _initBoard(gameCounter);
        emit GameStarted(gameCounter, msg.sender);
    }

    function _initBoard(uint256 gameId) internal {
        Game storage game = games[gameCounter];
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 0; y < 4; y++) {
                game.board[x][y] = FHE.asEuint32(0);
            }
        }
        _addRandomTile(gameId);
        _addRandomTile(gameId);
    }

    function _addRandomTile(uint256 gameId) internal {
        Game storage game = games[gameId];
        uint8[2] memory emptySpots;
        uint8 count = 0;
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 0; y < 4; y++) {
                if (FHE.eq(game.board[x][y], FHE.asEuint32(0))) {
                    emptySpots[count] = x;
                    emptySpots[count + 1] = y;
                    count++;
                    break;
                }
            }
            if (count > 0) break;
        }

        if (count == 0) return;

        uint8 index = uint8(block.timestamp) % count;
        uint8 x = emptySpots[index * 2];
        uint8 y = emptySpots[index * 2 + 1];

        euint32 memory value = FHE.asEuint32(block.timestamp % 2 == 0 ? 2 : 4);
        game.board[x][y] = value;
    }

    function makeMove(uint256 gameId, Direction direction) external whenNotPaused checkCooldown {
        Game storage game = games[gameId];
        if (msg.sender != game.player) revert NotOwner();
        if (!game.active || game.gameOver) revert GameNotActive();

        game.lastMoveTime = block.timestamp;

        bool moved = false;
        if (direction == Direction.Up) {
            moved = _moveUp(gameId);
        } else if (direction == Direction.Down) {
            moved = _moveDown(gameId);
        } else if (direction == Direction.Left) {
            moved = _moveLeft(gameId);
        } else if (direction == Direction.Right) {
            moved = _moveRight(gameId);
        } else {
            revert InvalidMove();
        }

        if (moved) {
            _addRandomTile(gameId);
            emit MoveMade(gameId, msg.sender, uint256(direction));
        }
    }

    function _moveUp(uint256 gameId) internal returns (bool) {
        Game storage game = games[gameId];
        bool moved = false;
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 1; y < 4; y++) {
                euint32 storage current = game.board[x][y];
                if (FHE.eq(current, FHE.asEuint32(0))) continue;

                uint8 newY = y;
                while (newY > 0) {
                    euint32 storage above = game.board[x][newY - 1];
                    if (FHE.eq(above, FHE.asEuint32(0))) {
                        game.board[x][newY - 1] = current;
                        game.board[x][newY] = FHE.asEuint32(0);
                        current = above;
                        moved = true;
                        newY--;
                    } else {
                        ebool memory equal = FHE.eq(above, current);
                        if (FHE.isInitialized(equal)) {
                            game.board[x][newY - 1] = FHE.add(above, current);
                            game.board[x][newY] = FHE.asEuint32(0);
                            moved = true;
                        }
                        break;
                    }
                }
            }
        }
        return moved;
    }

    function _moveDown(uint256 gameId) internal returns (bool) {
        Game storage game = games[gameId];
        bool moved = false;
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 2; y < 4; y++) {
                euint32 storage current = game.board[x][y];
                if (FHE.eq(current, FHE.asEuint32(0))) continue;

                uint8 newY = y;
                while (newY < 3) {
                    euint32 storage below = game.board[x][newY + 1];
                    if (FHE.eq(below, FHE.asEuint32(0))) {
                        game.board[x][newY + 1] = current;
                        game.board[x][newY] = FHE.asEuint32(0);
                        current = below;
                        moved = true;
                        newY++;
                    } else {
                        ebool memory equal = FHE.eq(below, current);
                        if (FHE.isInitialized(equal)) {
                            game.board[x][newY + 1] = FHE.add(below, current);
                            game.board[x][newY] = FHE.asEuint32(0);
                            moved = true;
                        }
                        break;
                    }
                }
            }
        }
        return moved;
    }

    function _moveLeft(uint256 gameId) internal returns (bool) {
        Game storage game = games[gameId];
        bool moved = false;
        for (uint8 y = 0; y < 4; y++) {
            for (uint8 x = 1; x < 4; x++) {
                euint32 storage current = game.board[x][y];
                if (FHE.eq(current, FHE.asEuint32(0))) continue;

                uint8 newX = x;
                while (newX > 0) {
                    euint32 storage left = game.board[newX - 1][y];
                    if (FHE.eq(left, FHE.asEuint32(0))) {
                        game.board[newX - 1][y] = current;
                        game.board[newX][y] = FHE.asEuint32(0);
                        current = left;
                        moved = true;
                        newX--;
                    } else {
                        ebool memory equal = FHE.eq(left, current);
                        if (FHE.isInitialized(equal)) {
                            game.board[newX - 1][y] = FHE.add(left, current);
                            game.board[newX][y] = FHE.asEuint32(0);
                            moved = true;
                        }
                        break;
                    }
                }
            }
        }
        return moved;
    }

    function _moveRight(uint256 gameId) internal returns (bool) {
        Game storage game = games[gameId];
        bool moved = false;
        for (uint8 y = 0; y < 4; y++) {
            for (uint8 x = 2; x < 4; x++) {
                euint32 storage current = game.board[x][y];
                if (FHE.eq(current, FHE.asEuint32(0))) continue;

                uint8 newX = x;
                while (newX < 3) {
                    euint32 storage right = game.board[newX + 1][y];
                    if (FHE.eq(right, FHE.asEuint32(0))) {
                        game.board[newX + 1][y] = current;
                        game.board[newX][y] = FHE.asEuint32(0);
                        current = right;
                        moved = true;
                        newX++;
                    } else {
                        ebool memory equal = FHE.eq(right, current);
                        if (FHE.isInitialized(equal)) {
                            game.board[newX + 1][y] = FHE.add(right, current);
                            game.board[newX][y] = FHE.asEuint32(0);
                            moved = true;
                        }
                        break;
                    }
                }
            }
        }
        return moved;
    }

    function requestScoreDecryption(uint256 gameId) external whenNotPaused checkDecryptionCooldown {
        Game storage game = games[gameId];
        if (msg.sender != game.player) revert NotOwner();
        if (!game.active || game.gameOver) revert GameNotActive();

        euint32 memory score = FHE.asEuint32(0);
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 0; y < 4; y++) {
                score = FHE.add(score, game.board[x][y]);
            }
        }

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(score);

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);
        decryptionContexts[requestId] = DecryptionContext(gameId, stateHash, false);
        emit DecryptionRequested(requestId, gameId);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal view returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function myCallback(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        if (decryptionContexts[requestId].processed) revert ReplayDetected();
        if (keccak256(abi.encode(_rebuildCiphertexts(decryptionContexts[requestId].gameId), address(this))) != decryptionContexts[requestId].stateHash) {
            revert StateMismatch();
        }
        if (!FHE.checkSignatures(requestId, cleartexts, proof)) {
            revert DecryptionFailed();
        }

        uint256 score = abi.decode(cleartexts, (uint256));
        decryptionContexts[requestId].processed = true;
        emit DecryptionCompleted(requestId, decryptionContexts[requestId].gameId, score);
    }

    function _rebuildCiphertexts(uint256 gameId) internal view returns (bytes32[] memory) {
        Game storage game = games[gameId];
        euint32 memory score = FHE.asEuint32(0);
        for (uint8 x = 0; x < 4; x++) {
            for (uint8 y = 0; y < 4; y++) {
                score = FHE.add(score, game.board[x][y]);
            }
        }
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(score);
        return cts;
    }

    function _initIfNeeded(euint32 storage value, uint32 initValue) internal {
        if (!FHE.isInitialized(value)) {
            value = FHE.asEuint32(initValue);
        }
    }

    function _requireInitialized(euint32 storage value) internal view {
        if (!FHE.isInitialized(value)) {
            revert("FHE: value not initialized");
        }
    }
}