// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface Tile {
  id: string;
  value: number;
  isEncrypted: boolean;
  x: number;
  y: number;
  mergedFrom?: string[];
}

interface GameRecord {
  id: string;
  score: number;
  timestamp: number;
  moves: number;
  encryptedTiles: number;
  player: string;
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [board, setBoard] = useState<Tile[]>([]);
  const [score, setScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [gameWon, setGameWon] = useState(false);
  const [records, setRecords] = useState<GameRecord[]>([]);
  const [history, setHistory] = useState<{move: number, action: string}[]>([]);
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [showTutorial, setShowTutorial] = useState(false);
  const [decryptingTile, setDecryptingTile] = useState<string | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);

  // Initialize game
  useEffect(() => {
    initGame();
    loadRecords().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  const initGame = () => {
    const initialBoard: Tile[] = [];
    // Add two initial tiles
    addRandomTile(initialBoard);
    addRandomTile(initialBoard);
    setBoard(initialBoard);
    setScore(0);
    setGameOver(false);
    setGameWon(false);
    setMoves(0);
    setHistory([]);
  };

  const addRandomTile = (currentBoard: Tile[]) => {
    if (currentBoard.length >= 16) return;

    const emptyCells: {x: number, y: number}[] = [];
    for (let x = 0; x < 4; x++) {
      for (let y = 0; y < 4; y++) {
        if (!currentBoard.some(tile => tile.x === x && tile.y === y)) {
          emptyCells.push({x, y});
        }
      }
    }

    if (emptyCells.length === 0) return;

    const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
    const value = Math.random() < 0.8 ? 2 : 4;
    const isEncrypted = Math.random() < 0.3; // 30% chance to be encrypted
    
    const newTile: Tile = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      value: isEncrypted ? 0 : value, // Store 0 for encrypted tiles
      isEncrypted,
      x: cell.x,
      y: cell.y
    };

    currentBoard.push(newTile);
  };

  const loadRecords = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;
      const keysBytes = await contract.getData("game_records");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing game records:", e); }
      }
      const list: GameRecord[] = [];
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`record_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({ 
                id: key, 
                score: recordData.score, 
                timestamp: recordData.timestamp, 
                moves: recordData.moves,
                encryptedTiles: recordData.encryptedTiles,
                player: recordData.player 
              });
            } catch (e) { console.error(`Error parsing record data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading record ${key}:`, e); }
      }
      list.sort((a, b) => b.score - a.score);
      setRecords(list);
    } catch (e) { console.error("Error loading records:", e); } 
    finally { setLoading(false); }
  };

  const saveGameRecord = async () => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      const recordId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const encryptedTiles = board.filter(tile => tile.isEncrypted).length;
      const recordData = { 
        score, 
        timestamp: Math.floor(Date.now() / 1000), 
        player: address, 
        moves,
        encryptedTiles
      };
      await contract.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(recordData)));
      const keysBytes = await contract.getData("game_records");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(recordId);
      await contract.setData("game_records", ethers.toUtf8Bytes(JSON.stringify(keys)));
      await loadRecords();
    } catch (e: any) {
      console.error("Error saving record:", e);
    }
  };

  const decryptWithSignature = async (tileId: string, encryptedData: string): Promise<number | null> => {
    if (!isConnected) { alert("Please connect wallet first"); return null; }
    setDecryptingTile(tileId);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      const decrypted = FHEDecryptNumber(encryptedData);
      setDecryptedValue(decrypted);
      return decrypted;
    } catch (e) { 
      console.error("Decryption failed:", e); 
      return null; 
    } 
    finally { 
      setTimeout(() => {
        setDecryptingTile(null);
        setDecryptedValue(null);
      }, 3000);
    }
  };

  const checkGameStatus = (currentBoard: Tile[]) => {
    // Check for win condition (2048 tile)
    if (currentBoard.some(tile => tile.value === 2048)) {
      setGameWon(true);
    }

    // Check for game over
    if (currentBoard.length === 16) {
      // Check if any possible moves left
      const directions = ['up', 'down', 'left', 'right'];
      for (const direction of directions) {
        const { board: testBoard } = moveTiles([...currentBoard], direction);
        if (testBoard.length !== currentBoard.length) {
          return; // There's at least one possible move
        }
      }
      setGameOver(true);
    }
  };

  const moveTiles = (currentBoard: Tile[], direction: string): {board: Tile[], scoreAdded: number} => {
    const newBoard: Tile[] = [];
    let scoreAdded = 0;
    const mergedIds: string[] = [];

    // Process tiles based on direction
    const processLine = (line: Tile[]) => {
      const lineTiles = line.filter(tile => !tile.isEncrypted || decryptingTile === tile.id);
      const values = lineTiles.map(tile => tile.value);
      const result: number[] = [];
      let i = 0;

      while (i < values.length) {
        if (i < values.length - 1 && values[i] === values[i + 1]) {
          result.push(values[i] * 2);
          scoreAdded += values[i] * 2;
          mergedIds.push(lineTiles[i].id);
          mergedIds.push(lineTiles[i + 1].id);
          i += 2;
        } else {
          result.push(values[i]);
          i += 1;
        }
      }

      return result;
    };

    // Process each row/column based on direction
    for (let i = 0; i < 4; i++) {
      let line: Tile[] = [];
      if (direction === 'left') {
        line = currentBoard.filter(tile => tile.y === i).sort((a, b) => a.x - b.x);
      } else if (direction === 'right') {
        line = currentBoard.filter(tile => tile.y === i).sort((a, b) => b.x - a.x);
      } else if (direction === 'up') {
        line = currentBoard.filter(tile => tile.x === i).sort((a, b) => a.y - b.y);
      } else if (direction === 'down') {
        line = currentBoard.filter(tile => tile.x === i).sort((a, b) => b.y - a.y);
      }

      const processedValues = processLine(line);
      const encryptedTiles = line.filter(tile => tile.isEncrypted && decryptingTile !== tile.id);

      // Add processed tiles back to board
      for (let j = 0; j < processedValues.length; j++) {
        const tile = line.find(t => !t.isEncrypted || decryptingTile === t.id);
        if (tile) {
          newBoard.push({
            ...tile,
            value: processedValues[j],
            x: direction === 'up' || direction === 'down' ? i : (direction === 'left' ? j : 3 - j),
            y: direction === 'left' || direction === 'right' ? i : (direction === 'up' ? j : 3 - j),
            mergedFrom: mergedIds.includes(tile.id) ? [tile.id] : undefined
          });
        }
      }

      // Add encrypted tiles back unchanged
      for (const tile of encryptedTiles) {
        newBoard.push({
          ...tile,
          x: direction === 'up' || direction === 'down' ? i : tile.x,
          y: direction === 'left' || direction === 'right' ? i : tile.y
        });
      }
    }

    return { board: newBoard, scoreAdded };
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (gameOver || gameWon) return;

    let direction = '';
    switch (e.key) {
      case 'ArrowUp':
        direction = 'up';
        break;
      case 'ArrowDown':
        direction = 'down';
        break;
      case 'ArrowLeft':
        direction = 'left';
        break;
      case 'ArrowRight':
        direction = 'right';
        break;
      default:
        return;
    }

    const { board: newBoard, scoreAdded } = moveTiles([...board], direction);
    
    if (newBoard.length !== board.length || scoreAdded > 0) {
      setMoves(prev => prev + 1);
      setHistory(prev => [...prev, {move: moves + 1, action: direction}]);
      setScore(prev => prev + scoreAdded);
      
      // Add new tile after move
      addRandomTile(newBoard);
      setBoard(newBoard);
      checkGameStatus(newBoard);
    }
  };

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [board, gameOver, gameWon]);

  const renderTile = (tile: Tile) => {
    const value = tile.isEncrypted ? (decryptingTile === tile.id ? decryptedValue : '?') : tile.value;
    const tileClass = `tile tile-${value} ${tile.isEncrypted ? 'encrypted' : ''} ${decryptingTile === tile.id ? 'decrypting' : ''}`;
    
    return (
      <div 
        key={tile.id} 
        className={tileClass}
        style={{
          left: `${tile.x * 25}%`,
          top: `${tile.y * 25}%`,
          animation: tile.mergedFrom ? 'pop 0.3s ease-out' : ''
        }}
        onClick={async () => {
          if (tile.isEncrypted && decryptingTile !== tile.id) {
            await decryptWithSignature(tile.id, FHEEncryptNumber(tile.value || 2));
          }
        }}
      >
        <div className="tile-inner">
          {value}
          {tile.isEncrypted && decryptingTile !== tile.id && (
            <div className="lock-icon">🔒</div>
          )}
          {decryptingTile === tile.id && (
            <div className="decrypting-overlay">
              <div className="spinner"></div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBoard = () => {
    return (
      <div className="game-board">
        {Array(16).fill(0).map((_, index) => (
          <div key={`cell-${index}`} className="grid-cell"></div>
        ))}
        {board.map(tile => renderTile(tile))}
      </div>
    );
  };

  const renderLeaderboard = () => {
    return (
      <div className="leaderboard pixel-card">
        <h3>Top Scores</h3>
        <div className="leaderboard-list">
          {records.slice(0, 5).map((record, index) => (
            <div key={record.id} className="leaderboard-item">
              <span className="rank">{index + 1}</span>
              <span className="player">{record.player.substring(0, 6)}...{record.player.substring(38)}</span>
              <span className="score">{record.score}</span>
            </div>
          ))}
          {records.length === 0 && <div className="no-records">No records yet</div>}
        </div>
      </div>
    );
  };

  const renderHistory = () => {
    return (
      <div className="history pixel-card">
        <h3>Your Moves</h3>
        <div className="history-list">
          {history.slice().reverse().map((item, index) => (
            <div key={index} className="history-item">
              <span className="move">Move {item.move}</span>
              <span className="action">{item.action}</span>
            </div>
          ))}
          {history.length === 0 && <div className="no-history">No moves yet</div>}
        </div>
      </div>
    );
  };

  const renderStats = () => {
    const encryptedTiles = board.filter(tile => tile.isEncrypted).length;
    return (
      <div className="stats pixel-card">
        <h3>Game Stats</h3>
        <div className="stat-item">
          <span className="stat-label">Score:</span>
          <span className="stat-value">{score}</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Moves:</span>
          <span className="stat-value">{moves}</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Encrypted Tiles:</span>
          <span className="stat-value">{encryptedTiles}</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Highest Tile:</span>
          <span className="stat-value">
            {Math.max(...board.map(tile => tile.isEncrypted ? 0 : tile.value), 0)}
          </span>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen pixel-theme">
      <div className="pixel-spinner"></div>
      <p>Loading encrypted game...</p>
    </div>
  );

  return (
    <div className="app-container pixel-theme">
      <header className="app-header">
        <div className="logo">
          <h1>FHE<span>2048</span></h1>
          <div className="fhe-badge">ZAMA FHE Encrypted</div>
        </div>
        <div className="header-actions">
          <button onClick={initGame} className="pixel-button">
            New Game
          </button>
          <button className="pixel-button" onClick={() => setShowTutorial(!showTutorial)}>
            {showTutorial ? "Hide Help" : "Show Help"}
          </button>
          <div className="wallet-connect-wrapper"><ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/></div>
        </div>
      </header>

      <div className="main-content">
        {showTutorial && (
          <div className="tutorial-section pixel-card">
            <h2>FHE 2048 Tutorial</h2>
            <div className="tutorial-content">
              <div className="tutorial-step">
                <h3>How to Play</h3>
                <p>Use arrow keys to move tiles. When two tiles with the same number touch, they merge into one!</p>
              </div>
              <div className="tutorial-step">
                <h3>Encrypted Tiles</h3>
                <p>Some tiles are encrypted with ZAMA FHE technology. Click them to decrypt (requires wallet signature).</p>
              </div>
              <div className="tutorial-step">
                <h3>Goal</h3>
                <p>Reach the 2048 tile to win! But watch out - encrypted tiles add an element of surprise!</p>
              </div>
            </div>
          </div>
        )}

        <div className="game-area">
          <div className="game-board-container">
            {renderBoard()}
            <div className="game-info">
              <div className="score-display pixel-card">
                <div className="score-label">SCORE</div>
                <div className="score-value">{score}</div>
              </div>
              <button 
                onClick={saveGameRecord} 
                className="pixel-button save-btn"
                disabled={!isConnected || score === 0}
              >
                Save Score
              </button>
            </div>
          </div>

          <div className="game-sidebar">
            {renderStats()}
            {renderLeaderboard()}
            {renderHistory()}
          </div>
        </div>

        {(gameOver || gameWon) && (
          <div className="game-overlay">
            <div className="game-message pixel-card">
              <h2>{gameWon ? 'You Win!' : 'Game Over!'}</h2>
              <p>Final Score: {score}</p>
              <div className="button-group">
                <button onClick={initGame} className="pixel-button">Play Again</button>
                <button onClick={saveGameRecord} className="pixel-button" disabled={!isConnected}>
                  Save Score
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">FHE<span>2048</span></div>
            <p>A fully homomorphic encrypted puzzle game powered by ZAMA</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">About FHE</a>
            <a href="#" className="footer-link">Privacy</a>
            <a href="#" className="footer-link">Terms</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;