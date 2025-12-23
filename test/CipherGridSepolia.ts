import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { CipherGrid } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  alice: HardhatEthersSigner;
};

describe("CipherGridSepolia", function () {
  let signers: Signers;
  let cipherGrid: CipherGrid;
  let cipherGridAddress: string;
  let step: number;
  let steps: number;

  function progress(message: string) {
    console.log(`${++step}/${steps} ${message}`);
  }

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const cipherGridDeployment = await deployments.get("CipherGrid");
      cipherGridAddress = cipherGridDeployment.address;
      cipherGrid = await ethers.getContractAt("CipherGrid", cipherGridDeployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { alice: ethSigners[0] };
  });

  beforeEach(async () => {
    step = 0;
    steps = 0;
  });

  it("joins and digs once", async function () {
    steps = 12;

    this.timeout(4 * 40000);

    progress("Checking join status...");
    const alreadyJoined = await cipherGrid.isJoined(signers.alice.address);
    if (!alreadyJoined) {
      progress("Calling joinGame()...");
      const joinTx = await cipherGrid.connect(signers.alice).joinGame();
      await joinTx.wait();
    } else {
      progress("Already joined.");
    }

    progress("Finding an undug tile...");
    const dugMask = await cipherGrid.getDugMask(signers.alice.address);
    let targetIndex = -1;
    for (let i = 0; i < 100; i += 1) {
      if ((dugMask & (1n << BigInt(i))) === 0n) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      throw new Error("No undug tiles left for this player.");
    }
    const targetX = (targetIndex % 10) + 1;
    const targetY = Math.floor(targetIndex / 10) + 1;

    progress(`Calling dig(${targetX}, ${targetY})...`);
    let tx = await cipherGrid.connect(signers.alice).dig(targetX, targetY);
    await tx.wait();

    progress("Checking hasDug()...");
    const dug = await cipherGrid.hasDug(signers.alice.address, targetX, targetY);
    expect(dug).to.eq(true);

    progress("Fetching encrypted score...");
    const encryptedScore = await cipherGrid.getScore(signers.alice.address);

    progress(`Decrypting score ${encryptedScore}...`);
    const clearScore = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedScore,
      cipherGridAddress,
      signers.alice,
    );
    progress(`Clear score=${clearScore}`);

    expect(clearScore).to.be.greaterThan(0);
  });
});
