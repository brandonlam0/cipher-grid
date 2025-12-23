import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { CipherGrid, CipherGrid__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("CipherGrid")) as CipherGrid__factory;
  const cipherGrid = (await factory.deploy()) as CipherGrid;
  const cipherGridAddress = await cipherGrid.getAddress();

  return { cipherGrid, cipherGridAddress };
}

describe("CipherGrid", function () {
  let signers: Signers;
  let cipherGrid: CipherGrid;
  let cipherGridAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ cipherGrid, cipherGridAddress } = await deployFixture());
  });

  it("allows a player to join and initializes score to 0", async function () {
    const tx = await cipherGrid.connect(signers.alice).joinGame();
    await tx.wait();

    const joined = await cipherGrid.isJoined(signers.alice.address);
    expect(joined).to.eq(true);

    const encryptedScore = await cipherGrid.getScore(signers.alice.address);
    const clearScore = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedScore,
      cipherGridAddress,
      signers.alice,
    );

    expect(clearScore).to.eq(0);
  });

  it("marks a dug cell and adds a random reward between 1 and 100", async function () {
    let tx = await cipherGrid.connect(signers.alice).joinGame();
    await tx.wait();

    tx = await cipherGrid.connect(signers.alice).dig(1, 1);
    await tx.wait();

    const dug = await cipherGrid.hasDug(signers.alice.address, 1, 1);
    expect(dug).to.eq(true);

    const encryptedScore = await cipherGrid.getScore(signers.alice.address);
    const clearScore = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedScore,
      cipherGridAddress,
      signers.alice,
    );

    expect(clearScore).to.be.greaterThanOrEqual(1);
    expect(clearScore).to.be.lessThanOrEqual(100);
  });

  it("prevents digging the same cell twice", async function () {
    let tx = await cipherGrid.connect(signers.alice).joinGame();
    await tx.wait();

    tx = await cipherGrid.connect(signers.alice).dig(2, 2);
    await tx.wait();

    await expect(cipherGrid.connect(signers.alice).dig(2, 2)).to.be.revertedWithCustomError(
      cipherGrid,
      "CellAlreadyDug",
    );
  });
});
