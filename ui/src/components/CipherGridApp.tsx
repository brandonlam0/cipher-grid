import { useCallback, useEffect, useMemo, useState } from 'react';
import { Contract } from 'ethers';
import { useAccount } from 'wagmi';
import { Header } from './Header';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import { publicClient } from '../config/viem';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import '../styles/CipherGridApp.css';

const GRID_SIZE = 10;
// const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ZERO_HASH = `0x${'0'.repeat(64)}`;

const shortenHex = (value: string, head = 6, tail = 4) => {
  if (value.length <= head + tail) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
};

export function CipherGridApp() {
  const { address, isConnected } = useAccount();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [joined, setJoined] = useState(false);
  const [dugMask, setDugMask] = useState<bigint>(0n);
  const [encryptedScore, setEncryptedScore] = useState<string>(ZERO_HASH);
  const [clearScore, setClearScore] = useState<number | null>(null);
  const [activity, setActivity] = useState<string>('');
  const [isJoining, setIsJoining] = useState(false);
  const [isDigging, setIsDigging] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);

  const cells = useMemo(
    () =>
      Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => ({
        index,
        x: (index % GRID_SIZE) + 1,
        y: Math.floor(index / GRID_SIZE) + 1,
      })),
    [],
  );

  const dugCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i += 1) {
      if ((dugMask & (1n << BigInt(i))) !== 0n) {
        count += 1;
      }
    }
    return count;
  }, [dugMask]);

  const refreshPlayerState = useCallback(async () => {
    if (!address) {
      setJoined(false);
      setDugMask(0n);
      setEncryptedScore(ZERO_HASH);
      setClearScore(null);
      return;
    }
    // if (CONTRACT_ADDRESS === ZERO_ADDRESS) {
    //   setJoined(false);
    //   setDugMask(0n);
    //   setEncryptedScore(ZERO_HASH);
    //   setClearScore(null);
    //   setActivity('Set the contract address to load your state.');
    //   return;
    // }

    try {
      const [joinedStatus, dug, score] = await Promise.all([
        publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'isJoined',
          args: [address],
        }),
        publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'getDugMask',
          args: [address],
        }),
        publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'getScore',
          args: [address],
        }),
      ]);

      const joinedValue = Boolean(joinedStatus);
      setJoined(joinedValue);
      setDugMask((dug as bigint) ?? 0n);
      setEncryptedScore((score as string) ?? ZERO_HASH);
      if (!joinedValue) {        setClearScore(null);    }
    } catch (error) {
      console.error('Failed to refresh player state:', error);
      setActivity('Unable to read on-chain data.');
    }
  }, [address]);

  useEffect(() => {
    if (!isConnected) {
      setJoined(false);
      setDugMask(0n);
      setEncryptedScore(ZERO_HASH);
      setClearScore(null);
      setActivity('Connect a wallet to start digging.');
      return;
    }

    setActivity('');
    refreshPlayerState();
  }, [isConnected, refreshPlayerState]);

  const handleJoin = async () => {
    if (!contractReady) {
      setActivity('Set the contract address before joining.');
      return;
    }
    if (!address || !signerPromise) {
      setActivity('Wallet not ready for joining.');
      return;
    }

    try {
      setIsJoining(true);
      setActivity('Joining the grid...');
      const signer = await signerPromise;
      if (!signer) throw new Error('Signer unavailable');
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.joinGame();
      setActivity('Confirm the join transaction in your wallet.');
      await tx.wait();
      setActivity('Joined. Choose a tile to dig.');
      setClearScore(null);
      await refreshPlayerState();
    } catch (error) {
      console.error('Join failed:', error);
      setActivity('Join failed. Please try again.');
    } finally {
      setIsJoining(false);
    }
  };

  const handleDig = async (x: number, y: number, isDug: boolean) => {
    if (!contractReady) {
      setActivity('Set the contract address before digging.');
      return;
    }
    if (!joined) {
      setActivity('Join first to unlock the grid.');
      return;
    }
    if (isDug) {
      setActivity('That tile is already explored.');
      return;
    }
    if (!address || !signerPromise) {
      setActivity('Wallet not ready for digging.');
      return;
    }

    try {
      setIsDigging(true);
      setActivity(`Digging (${x}, ${y})...`);
      const signer = await signerPromise;
      if (!signer) throw new Error('Signer unavailable');
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.dig(x, y);
      await tx.wait();
      setActivity('Treasure locked in your encrypted score.');
      setClearScore(null);
      await refreshPlayerState();
    } catch (error) {
      console.error('Dig failed:', error);
      setActivity('Dig failed. Pick another tile.');
    } finally {
      setIsDigging(false);
    }
  };

  const handleDecryptScore = async () => {
    if (!contractReady) {
      setActivity('Set the contract address before decrypting.');
      return;
    }
    if (!instance || !address || !signerPromise) {
      setActivity('Relayer or wallet not ready.');
      return;
    }
    if (encryptedScore === ZERO_HASH) {
      setClearScore(0);
      setActivity('Score is still zero.');
      return;
    }

    try {
      setIsDecrypting(true);
      setActivity('Preparing decryption request...');
      const signer = await signerPromise;
      if (!signer) throw new Error('Signer unavailable');

      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        {
          handle: encryptedScore,
          contractAddress: CONTRACT_ADDRESS,
        },
      ];
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '7';
      const contractAddresses = [CONTRACT_ADDRESS];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      setActivity('Decrypting your score...');
      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const clearValue = result[encryptedScore];
      if (clearValue === undefined) {
        throw new Error('Missing decrypted value');
      }
      const numericValue = typeof clearValue === 'bigint' ? Number(clearValue) : Number(clearValue);
      setClearScore(numericValue);
      setActivity('Score unlocked locally.');
    } catch (error) {
      console.error('Decryption failed:', error);
      setActivity('Decryption failed. Try again.');
    } finally {
      setIsDecrypting(false);
    }
  };

  const relayerStatus = zamaLoading
    ? 'Relayer linking...'
    : zamaError
      ? 'Relayer unavailable'
      : 'Relayer ready';

  const contractReady = true;

  return (
    <div className="grid-app">
      <Header />
      <main className="grid-main">
        <section className="grid-left">
          <div className="grid-card">
            <div className="grid-card-header">
              <div>
                <p className="eyebrow">Field status</p>
                <h2 className="grid-title">Treasure Field</h2>
                <p className="grid-subtitle">Each tile hides a random reward encrypted on-chain.</p>
              </div>
              <div className="grid-legend">
                <span className="legend-item"><span className="legend-dot" />Undug</span>
                <span className="legend-item"><span className="legend-dot dug" />Dug</span>
              </div>
            </div>
            <div className="grid-board" role="grid">
              {cells.map((cell) => {
                const mask = 1n << BigInt(cell.index);
                const isDug = (dugMask & mask) !== 0n;
                return (
                  <button
                    key={`${cell.x}-${cell.y}`}
                    type="button"
                    className={`grid-cell ${isDug ? 'dug' : 'fresh'} ${!joined ? 'locked' : ''}`}
                    onClick={() => handleDig(cell.x, cell.y, isDug)}
                    disabled={!joined || isDigging || isJoining || !contractReady}
                    aria-label={`Dig at ${cell.x}, ${cell.y}`}
                    style={{ animationDelay: `${cell.index * 12}ms` }}
                  >
                    <span className="cell-index">{cell.x},{cell.y}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="grid-right">
          <div className="panel-card">
            <p className="eyebrow">Player console</p>
            <h3>Start your run</h3>
            <p className="panel-text">
              Join once, then click any tile. Rewards update your encrypted score automatically.
            </p>
            <div className="panel-actions">
              <button
                type="button"
                className="primary-button"
                onClick={handleJoin}
                disabled={!isConnected || joined || isJoining || !contractReady}
              >
                {joined ? 'Joined' : isJoining ? 'Joining...' : 'Join Game'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={handleDecryptScore}
                disabled={!isConnected || isDecrypting || zamaLoading || Boolean(zamaError) || !contractReady}
              >
                {isDecrypting ? 'Decrypting...' : 'Reveal Score'}
              </button>
            </div>
            <div className="panel-status">
              <div>
                <span className="status-label">Relayer</span>
                <span className={`status-value ${zamaError ? 'warn' : ''}`}>{relayerStatus}</span>
              </div>
              <div>
                <span className="status-label">Wallet</span>
                <span className="status-value">{isConnected && address ? shortenHex(address) : 'Disconnected'}</span>
              </div>
              <div>
                <span className="status-label">Contract</span>
                <span className={`status-value ${contractReady ? '' : 'warn'}`}>
                  {contractReady ? shortenHex(CONTRACT_ADDRESS) : 'Set address'}
                </span>
              </div>
            </div>
            {activity && <p className="panel-activity">{activity}</p>}
          </div>

          <div className="panel-card stats-card">
            <p className="eyebrow">Encrypted stats</p>
            <div className="stats-grid">
              <div className="stat-item">
                <span className="stat-label">Joined</span>
                <span className="stat-value">{joined ? 'Yes' : 'No'}</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Tiles dug</span>
                <span className="stat-value">{dugCount}/100</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Encrypted score</span>
                <span className="stat-value mono">
                  {encryptedScore === ZERO_HASH ? '0x00' : shortenHex(encryptedScore)}
                </span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Clear score</span>
                <span className="stat-value">{clearScore ?? 'Hidden'}</span>
              </div>
            </div>
            <div className="note-box">
              <p>
                The score stays encrypted on-chain. Only your wallet can request a local decrypt via the relayer.
              </p>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
