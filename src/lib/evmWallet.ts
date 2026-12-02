import { BrowserProvider, JsonRpcProvider, getAddress } from 'ethers';
import { ERC1967_SLOTS, validateAddress } from './erc1967';

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export interface WalletSession {
  address: string;
  chainId: number;
  chainName: string;
}

export interface SlotInspectionResult {
  targetAddress: string;
  chainId: number;
  codeSizeBytes: number;
  isContract: boolean;
  implementationSlotValue: string;
  decodedImplementation: string | null;
  adminSlotValue: string;
  decodedAdmin: string | null;
  beaconSlotValue: string;
  decodedBeacon: string | null;
}

export const COMMON_RPCS: Array<{ label: string; chainId: number; url: string }> = [
  { label: 'Ethereum Mainnet (PublicNode)', chainId: 1, url: 'https://ethereum-rpc.publicnode.com' },
  { label: 'Sepolia Testnet (PublicNode)', chainId: 11155111, url: 'https://ethereum-sepolia-rpc.publicnode.com' },
  { label: 'Base Mainnet', chainId: 8453, url: 'https://mainnet.base.org' },
  { label: 'Arbitrum One', chainId: 42161, url: 'https://arb1.arbitrum.io/rpc' },
  { label: 'Optimism Mainnet', chainId: 10, url: 'https://mainnet.optimism.io' },
];

export function formatChainName(chainId: number): string {
  const map: Record<number, string> = {
    1: 'Ethereum Mainnet',
    10: 'Optimism',
    137: 'Polygon',
    8453: 'Base',
    42161: 'Arbitrum One',
    11155111: 'Sepolia Testnet',
    31337: 'Local Anvil / Hardhat',
  };
  return map[chainId] ?? `Chain #${chainId}`;
}

export function extractAddressFromSlot(slotHex: string): string | null {
  if (!slotHex || !slotHex.startsWith('0x') || slotHex.length !== 66) return null;
  const tail = '0x' + slotHex.slice(26);
  if (tail === '0x0000000000000000000000000000000000000000') return null;
  try {
    return getAddress(tail);
  } catch {
    return null;
  }
}

export async function connectBrowserWallet(): Promise<WalletSession> {
  if (!window.ethereum) {
    throw new Error('No EIP-1193 browser wallet detected. Install MetaMask or Rabby to deploy on-chain.');
  }
  const provider = new BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []);
  const signer = await provider.getSigner();
  const network = await provider.getNetwork();
  const chainId = Number(network.chainId);
  return {
    address: await signer.getAddress(),
    chainId,
    chainName: formatChainName(chainId),
  };
}

export async function deployBytecodeWithWallet(initCode: string): Promise<{
  txHash: string;
  contractAddress: string | null;
  chainId: number;
}> {
  if (!window.ethereum) {
    throw new Error('No browser wallet detected.');
  }
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const network = await provider.getNetwork();

  const tx = await signer.sendTransaction({
    data: initCode,
  });

  const receipt = await tx.wait();
  return {
    txHash: tx.hash,
    contractAddress: receipt?.contractAddress ?? null,
    chainId: Number(network.chainId),
  };
}

export async function inspectOnChainAddress(params: {
  address: string;
  rpcUrl?: string;
  useConnectedWallet?: boolean;
}): Promise<SlotInspectionResult> {
  const check = validateAddress(params.address);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid target address.');
  }
  const target = check.checksummed;

  const provider =
    params.useConnectedWallet && window.ethereum
      ? new BrowserProvider(window.ethereum)
      : new JsonRpcProvider(params.rpcUrl || COMMON_RPCS[0].url);

  const [network, code, implRaw, adminRaw, beaconRaw] = await Promise.all([
    provider.getNetwork(),
    provider.getCode(target),
    provider.getStorage(target, ERC1967_SLOTS.IMPLEMENTATION),
    provider.getStorage(target, ERC1967_SLOTS.ADMIN),
    provider.getStorage(target, ERC1967_SLOTS.BEACON),
  ]);

  const codeByteLen = code && code.length > 2 ? (code.length - 2) / 2 : 0;

  return {
    targetAddress: target,
    chainId: Number(network.chainId),
    codeSizeBytes: codeByteLen,
    isContract: codeByteLen > 0,
    implementationSlotValue: implRaw,
    decodedImplementation: extractAddressFromSlot(implRaw),
    adminSlotValue: adminRaw,
    decodedAdmin: extractAddressFromSlot(adminRaw),
    beaconSlotValue: beaconRaw,
    decodedBeacon: extractAddressFromSlot(beaconRaw),
  };
}
