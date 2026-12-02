import { getAddress } from 'ethers';
import { DEFAULT_IMPLEMENTATION_ADDRESS, validateAddress } from './erc1967';

export function generateFoundryScript(params: {
  contractName: string;
  implementationAddress: string;
  initDataHex: string;
  initBytecode: string;
}): string {
  const impl = validateAddress(params.implementationAddress).valid
    ? getAddress(params.implementationAddress)
    : DEFAULT_IMPLEMENTATION_ADDRESS;
  const safeName = params.contractName.replace(/[^A-Za-z0-9_]/g, '') || 'ERC1967Clone';
  const initData = params.initDataHex && params.initDataHex !== '0x' ? params.initDataHex : '0x';

  return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script} from "forge-std/Script.sol";
import {${safeName}} from "../src/${safeName}.sol";

contract Deploy${safeName} is Script {
    address constant IMPLEMENTATION = ${impl};
    bytes constant INIT_DATA = hex"${initData === '0x' ? '' : initData.slice(2)}";

    function run() external returns (${safeName} proxy) {
        vm.startBroadcast();
        proxy = new ${safeName}();
        vm.stopBroadcast();
    }
}

/*
 * Direct raw bytecode deployment via Foundry cast:
 * cast send --rpc-url $RPC_URL --private-key $PRIVATE_KEY \\
 *   --create ${params.initBytecode}
 */`;
}

export function generateViemDeploySnippet(params: {
  implementationAddress: string;
  initBytecode: string;
  abiJson: string;
}): string {
  const impl = validateAddress(params.implementationAddress).valid
    ? getAddress(params.implementationAddress)
    : DEFAULT_IMPLEMENTATION_ADDRESS;

  return `import { createWalletClient, createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mainnet } from 'viem/chains';

const IMPLEMENTATION = '${impl}';
const PROXY_BYTECODE = '${params.initBytecode}' as const;
const PROXY_ABI = ${params.abiJson} as const;

export async function deployERC1967Proxy(privateKey: \`0x\${string}\`, rpcUrl: string) {
  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ chain: mainnet, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: mainnet, transport: http(rpcUrl) });

  const hash = await walletClient.deployContract({
    abi: PROXY_ABI,
    bytecode: PROXY_BYTECODE,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return {
    proxyAddress: receipt.contractAddress,
    implementation: IMPLEMENTATION,
    transactionHash: hash,
  };
}`;
}
