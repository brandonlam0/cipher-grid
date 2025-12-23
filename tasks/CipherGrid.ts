import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

/**
 * Example usage:
 *   - npx hardhat --network hardhat task:grid-address
 *   - npx hardhat --network sepolia task:grid-address
 */
task("task:grid-address", "Prints the CipherGrid address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;

  const cipherGrid = await deployments.get("CipherGrid");

  console.log("CipherGrid address is " + cipherGrid.address);
});

/**
 * Example usage:
 *   - npx hardhat --network hardhat task:join-game
 *   - npx hardhat --network sepolia task:join-game
 */
task("task:join-game", "Calls joinGame() on CipherGrid")
  .addOptionalParam("address", "Optionally specify the CipherGrid contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("CipherGrid");
    console.log(`CipherGrid: ${deployment.address}`);

    const signers = await ethers.getSigners();
    const cipherGrid = await ethers.getContractAt("CipherGrid", deployment.address);

    const tx = await cipherGrid.connect(signers[0]).joinGame();
    console.log(`Wait for tx:${tx.hash}...`);

    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);

    console.log("CipherGrid joinGame() succeeded!");
  });

/**
 * Example usage:
 *   - npx hardhat --network hardhat task:dig --x 3 --y 5
 *   - npx hardhat --network sepolia task:dig --x 3 --y 5
 */
task("task:dig", "Calls dig(x, y) on CipherGrid")
  .addOptionalParam("address", "Optionally specify the CipherGrid contract address")
  .addParam("x", "The x coordinate (1-10)")
  .addParam("y", "The y coordinate (1-10)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;

    const x = parseInt(taskArguments.x);
    const y = parseInt(taskArguments.y);
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      throw new Error(`Arguments --x and --y must be integers`);
    }
    if (x < 1 || x > 10 || y < 1 || y > 10) {
      throw new Error(`Arguments --x and --y must be within 1-10`);
    }

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("CipherGrid");
    console.log(`CipherGrid: ${deployment.address}`);

    const signers = await ethers.getSigners();
    const cipherGrid = await ethers.getContractAt("CipherGrid", deployment.address);

    const tx = await cipherGrid.connect(signers[0]).dig(x, y);
    console.log(`Wait for tx:${tx.hash}...`);

    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);

    console.log(`CipherGrid dig(${x}, ${y}) succeeded!`);
  });

/**
 * Example usage:
 *   - npx hardhat --network hardhat task:decrypt-score
 *   - npx hardhat --network sepolia task:decrypt-score
 */
task("task:decrypt-score", "Decrypts the caller score from CipherGrid")
  .addOptionalParam("address", "Optionally specify the CipherGrid contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("CipherGrid");
    console.log(`CipherGrid: ${deployment.address}`);

    const signers = await ethers.getSigners();
    const cipherGrid = await ethers.getContractAt("CipherGrid", deployment.address);

    const encryptedScore = await cipherGrid.getScore(signers[0].address);
    if (encryptedScore === ethers.ZeroHash) {
      console.log(`encrypted score: ${encryptedScore}`);
      console.log("clear score    : 0");
      return;
    }

    const clearScore = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedScore,
      deployment.address,
      signers[0],
    );
    console.log(`Encrypted score: ${encryptedScore}`);
    console.log(`Clear score    : ${clearScore}`);
  });
