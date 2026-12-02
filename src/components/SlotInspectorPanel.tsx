import { useState } from 'react';
import { Check, Copy, Search, Loader2 } from 'lucide-react';
import { ERC1967_SLOTS } from '../lib/erc1967';
import {
  COMMON_RPCS,
  SlotInspectionResult,
  WalletSession,
  inspectOnChainAddress,
} from '../lib/evmWallet';

interface SlotInspectorPanelProps {
  defaultAddress: string;
  deployedProxyAddress: string | null;
  wallet: WalletSession | null;
}

export function SlotInspectorPanel({
  defaultAddress,
  deployedProxyAddress,
  wallet,
}: SlotInspectorPanelProps) {
  const [queryAddress, setQueryAddress] = useState(deployedProxyAddress || defaultAddress);
  const [rpcSource, setRpcSource] = useState<string>(COMMON_RPCS[0].url);
  const [useWalletRpc, setUseWalletRpc] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SlotInspectionResult | null>(null);
  const [copiedSlot, setCopiedSlot] = useState<string | null>(null);

  const handleInspect = async (overrideAddr?: string) => {
    const target = overrideAddr ?? queryAddress;
    if (overrideAddr) setQueryAddress(overrideAddr);
    setLoading(true);
    setError(null);
    try {
      const data = await inspectOnChainAddress({
        address: target,
        rpcUrl: rpcSource,
        useConnectedWallet: useWalletRpc && Boolean(wallet),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to query EVM JSON-RPC node.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const copyValue = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedSlot(key);
      window.setTimeout(() => setCopiedSlot(null), 1500);
    } catch {
      // ignore
    }
  };

  const slotRows = [
    {
      key: 'impl',
      label: 'Implementation Slot',
      formula: 'bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1)',
      slot: ERC1967_SLOTS.IMPLEMENTATION,
    },
    {
      key: 'admin',
      label: 'Admin Slot',
      formula: 'bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1)',
      slot: ERC1967_SLOTS.ADMIN,
    },
    {
      key: 'beacon',
      label: 'Beacon Slot',
      formula: 'bytes32(uint256(keccak256("eip1967.proxy.beacon")) - 1)',
      slot: ERC1967_SLOTS.BEACON,
    },
  ];

  return (
    <section id="slot-inspector" className="space-y-8">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          03. ERC-1967 Storage Slots &amp; On-Chain Inspector
        </h2>
        <p className="text-sm text-slate-600">
          Cryptographically derived EIP-1967 storage pointers prevent slot collisions with implementation state variables.
        </p>
      </div>

      {/* Canonical Slot Reference Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Slot Role</th>
                <th className="py-3 px-5 font-medium">Keccak-256 Derivation</th>
                <th className="py-3 px-5 font-medium">Storage Pointer (bytes32)</th>
                <th className="py-3 px-5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slotRows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/60">
                  <td className="py-3.5 px-5 font-medium text-slate-900 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-slate-600">
                    {row.formula}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-slate-900">
                    {row.slot}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => copyValue(row.key, row.slot)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                    >
                      {copiedSlot === row.key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedSlot === row.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live RPC Slot Reader */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Live On-Chain Storage Slot Probe</h3>
            <p className="text-xs text-slate-500 mt-1">
              Verify contract bytecode size and read EIP-1967 storage slots directly via EVM JSON-RPC.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleInspect(defaultAddress)}
              className="px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Inspect Implementation
            </button>
            {deployedProxyAddress && (
              <button
                type="button"
                onClick={() => handleInspect(deployedProxyAddress)}
                className="px-3 py-1.5 font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Inspect Deployed Proxy
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="probe-address" className="block text-xs font-medium text-slate-700">
              Target Contract Address
            </label>
            <input
              id="probe-address"
              type="text"
              value={queryAddress}
              onChange={(e) => setQueryAddress(e.target.value)}
              placeholder="0x..."
              className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="probe-network" className="block text-xs font-medium text-slate-700">
              JSON-RPC Network
            </label>
            <select
              id="probe-network"
              value={useWalletRpc && wallet ? '__wallet' : rpcSource}
              onChange={(e) => {
                if (e.target.value === '__wallet') {
                  setUseWalletRpc(true);
                } else {
                  setUseWalletRpc(false);
                  setRpcSource(e.target.value);
                }
              }}
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {wallet && (
                <option value="__wallet">
                  Connected Wallet ({wallet.chainName})
                </option>
              )}
              {COMMON_RPCS.map((rpc) => (
                <option key={rpc.url} value={rpc.url}>
                  {rpc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleInspect()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{loading ? 'Reading' : 'Read Slots'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        {!result && !loading && !error && (
          <div className="p-5 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
            Select a network and click Read Slots to verify on-chain bytecode presence and ERC-1967 slot values.
          </div>
        )}

        {loading && (
          <div className="space-y-2.5 animate-pulse">
            <div className="h-10 bg-slate-100 rounded-lg" />
            <div className="h-10 bg-slate-100 rounded-lg" />
            <div className="h-10 bg-slate-100 rounded-lg" />
          </div>
        )}

        {result && !loading && (
          <div className="pt-2 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                Target: <span className="font-mono text-slate-900">{result.targetAddress}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Chain ID {result.chainId}</span>
              <span aria-hidden="true">·</span>
              <span className={result.isContract ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                {result.isContract
                  ? `Contract verified (${result.codeSizeBytes.toLocaleString()} bytes)`
                  : 'EOA / Empty code (0 bytes)'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="font-medium text-slate-700">Implementation Slot</div>
                <div className="font-mono text-slate-900 break-all">
                  {result.decodedImplementation ?? 'Zero / Unset'}
                </div>
                <div className="font-mono text-[11px] text-slate-500 break-all">
                  {result.implementationSlotValue}
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="font-medium text-slate-700">Admin Slot</div>
                <div className="font-mono text-slate-900 break-all">
                  {result.decodedAdmin ?? 'Zero / Unset'}
                </div>
                <div className="font-mono text-[11px] text-slate-500 break-all">
                  {result.adminSlotValue}
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="font-medium text-slate-700">Beacon Slot</div>
                <div className="font-mono text-slate-900 break-all">
                  {result.decodedBeacon ?? 'Zero / Unset'}
                </div>
                <div className="font-mono text-[11px] text-slate-500 break-all">
                  {result.beaconSlotValue}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
