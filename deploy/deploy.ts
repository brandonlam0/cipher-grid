import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedCipherGrid = await deploy("CipherGrid", {
    from: deployer,
    log: true,
  });

  console.log(`CipherGrid contract: `, deployedCipherGrid.address);
};
export default func;
func.id = "deploy_cipherGrid"; // id required to prevent reexecution
func.tags = ["CipherGrid"];
