import { useMemo, useState } from 'react';
import { Check, Copy, ChevronDown, ChevronUp } from 'lucide-react';
import {
  EvmBytecodeArtifact,
  disassembleEvm,
  encodeInitializerCalldata,
  parseFunctionSignatureInputs,
  predictDeterministicAddresses,
} from '../lib/erc1967';

interface BytecodeAndAbiPanelProps {
  implementationAddress: string;
  artifact: EvmBytecodeArtifact;
  initMode: 'none' | 'signature' | 'raw';
  onInitModeChange: (mode: 'none' | 'signature' | 'raw') => void;
  fnSignature: string;
  onFnSignatureChange: (sig: string) => void;
  fnArgs: string[];
  onFnArgsChange: (args: string[]) => void;
  rawInitHex: string;
  onRawInitHexChange: (hex: string) => void;
  resolvedInitData: string;
  initDataError?: string;
}

const SIGNATURE_PRESETS = [
  { label: 'No initializer (0x)', sig: '' },
  { label: 'initialize()', sig: 'initialize()' },
  { label: 'initialize(address owner)', sig: 'initialize(address owner)' },
  { label: 'initialize(string name, string symbol)', sig: 'initialize(string name, string symbol)' },
];

export function BytecodeAndAbiPanel({
  implementationAddress,
  artifact,
  initMode,
  onInitModeChange,
  fnSignature,
  onFnSignatureChange,
  fnArgs,
  onFnArgsChange,
  rawInitHex,
  onRawInitHexChange,
  resolvedInitData,
  initDataError,
}: BytecodeAndAbiPanelProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showDisassembly, setShowDisassembly] = useState(false);
  const [deployerAddress, setDeployerAddress] = useState('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  const [nonce, setNonce] = useState('0');
  const [saltHex, setSaltHex] = useState('0x0000000000000000000000000000000000000000000000000000000000001967');

  const signatureInputs = useMemo(() => parseFunctionSignatureInputs(fnSignature), [fnSignature]);

  const opcodeRows = useMemo(
    () => (showDisassembly ? disassembleEvm(artifact.initCode) : []),
    [artifact.initCode, showDisassembly]
  );

  const deterministic = useMemo(
    () =>
      predictDeterministicAddresses({
        deployerAddress,
        nonce: Number(nonce) || 0,
        saltHex,
        initCode: artifact.initCode,
      }),
    [deployerAddress, nonce, saltHex, artifact.initCode]
  );

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard blocked fallback
    }
  };

  return (
    <section id="bytecode-abi" className="space-y-8">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          02. Bytecode Assembler, Initializer ABI &amp; Deterministic Addresses
        </h2>
        <p className="text-sm text-slate-600">
          Direct EVM initcode and 65-byte ERC-1967 runtime bytecode bound to{' '}
          <span className="font-mono text-slate-900">{implementationAddress}</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Initializer Calldata Encoder */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Initializer Calldata (_data)</h3>
            <p className="text-xs text-slate-500 mt-1">
              Optional delegatecall payload executed once inside the proxy constructor.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'none', label: 'None (0x)' },
                { id: 'signature', label: 'ABI Builder' },
                { id: 'raw', label: 'Raw Hex' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onInitModeChange(m.id)}
                className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  initMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {initMode === 'signature' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="preset-select" className="block text-xs font-medium text-slate-700">
                  Common Initializer Preset
                </label>
                <select
                  id="preset-select"
                  value={SIGNATURE_PRESETS.some((p) => p.sig === fnSignature) ? fnSignature : '__custom'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom') {
                      onFnSignatureChange(e.target.value);
                      onFnArgsChange([]);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {SIGNATURE_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.sig}>
                      {preset.label}
                    </option>
                  ))}
                  {!SIGNATURE_PRESETS.some((p) => p.sig === fnSignature) && (
                    <option value="__custom">Custom signature</option>
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="fn-sig-input" className="block text-xs font-medium text-slate-700">
                  Function Signature
                </label>
                <input
                  id="fn-sig-input"
                  type="text"
                  value={fnSignature}
                  onChange={(e) => onFnSignatureChange(e.target.value)}
                  placeholder="e.g. initialize(address owner, uint256 supply)"
                  className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {signatureInputs.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  {signatureInputs.map((inp, idx) => (
                    <div key={`${inp.name}-${idx}`} className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        {inp.name} <span className="font-mono text-slate-500">({inp.type})</span>
                      </label>
                      <input
                        type="text"
                        value={fnArgs[idx] ?? ''}
                        onChange={(e) => {
                          const next = [...fnArgs];
                          next[idx] = e.target.value;
                          onFnArgsChange(next);
                        }}
                        placeholder={
                          inp.type === 'address'
                            ? '0x000000000000000000000000000000000000dEaD'
                            : inp.type === 'bool'
                              ? 'true'
                              : `Enter ${inp.type}`
                        }
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {initMode === 'raw' && (
            <div className="space-y-1.5">
              <label htmlFor="raw-init-hex" className="block text-xs font-medium text-slate-700">
                Raw ABI-Encoded Calldata Hex
              </label>
              <textarea
                id="raw-init-hex"
                rows={3}
                value={rawInitHex}
                onChange={(e) => onRawInitHexChange(e.target.value)}
                placeholder="0x8129fc1c"
                className="w-full px-3 py-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Encoded Constructor _data</span>
              <button
                type="button"
                onClick={() => copyText('initData', resolvedInitData)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                {copiedField === 'initData' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'initData' ? 'Copied' : 'Copy Hex'}</span>
              </button>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-800 break-all">
              {resolvedInitData}
            </div>
            {initDataError && (
              <p className="text-xs text-red-600" role="alert">
                Error: {initDataError}
              </p>
            )}
          </div>
        </div>

        {/* Right: Assembled EVM Bytecode & Deterministic Address Predictor */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Assembled EVM Deployment Bytecode</h3>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Initcode {artifact.initByteLength} bytes · Runtime {artifact.runtimeByteLength} bytes · Universal EVM opcodes
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText('initCode', artifact.initCode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {copiedField === 'initCode' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedField === 'initCode' ? 'Copied Initcode' : 'Copy Initcode'}</span>
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                <span className="font-medium">Creation Initcode (Deploy Transaction Data)</span>
                <span className="font-mono tabular-nums">{artifact.initByteLength} B</span>
              </div>
              <div className="p-3 bg-slate-950 text-slate-100 rounded-lg font-mono text-xs break-all max-h-28 overflow-y-auto leading-relaxed tracking-[0.01em]">
                {artifact.initCode}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                  <span className="font-medium">Runtime Bytecode</span>
                  <button
                    type="button"
                    onClick={() => copyText('runtimeCode', artifact.runtimeCode)}
                    className="text-blue-600 hover:text-blue-700 font-medium"
                  >
                    {copiedField === 'runtimeCode' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-800 break-all max-h-24 overflow-y-auto">
                  {artifact.runtimeCode}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                  <span className="font-medium">Initcode Keccak-256 Hash</span>
                  <button
                    type="button"
                    onClick={() => copyText('initHash', artifact.initCodeHash)}
                    className="text-blue-600 hover:text-blue-700 font-medium"
                  >
                    {copiedField === 'initHash' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-800 break-all">
                  {artifact.initCodeHash}
                </div>
              </div>
            </div>
          </div>

          {/* Disassembler Toggle */}
          <div className="pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowDisassembly((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-slate-900 py-1.5"
            >
              {showDisassembly ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span>
                {showDisassembly ? 'Hide EVM Opcode Disassembly' : 'Inspect EVM Opcode Disassembly'}
              </span>
            </button>

            {showDisassembly && (
              <div className="mt-3 border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 px-3 font-medium">Offset</th>
                      <th className="py-2 px-3 font-medium">Op</th>
                      <th className="py-2 px-3 font-medium">Mnemonic</th>
                      <th className="py-2 px-3 font-medium">Operand</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {opcodeRows.map((row) => (
                      <tr key={row.offset} className="hover:bg-slate-50">
                        <td className="py-1.5 px-3 text-slate-500 tabular-nums">{row.offsetHex}</td>
                        <td className="py-1.5 px-3 text-slate-700">0x{row.opcode}</td>
                        <td className="py-1.5 px-3 font-semibold text-slate-900">{row.mnemonic}</td>
                        <td className="py-1.5 px-3 text-slate-600 break-all">{row.operand || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Deterministic Address Prediction */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h4 className="text-sm font-semibold text-slate-900">
              CREATE &amp; CREATE2 Proxy Address Predictor
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label htmlFor="deployer-addr" className="block text-xs font-medium text-slate-700">
                  Deployer / Factory Address
                </label>
                <input
                  id="deployer-addr"
                  type="text"
                  value={deployerAddress}
                  onChange={(e) => setDeployerAddress(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="deployer-nonce" className="block text-xs font-medium text-slate-700">
                  CREATE Nonce
                </label>
                <input
                  id="deployer-nonce"
                  type="number"
                  min={0}
                  value={nonce}
                  onChange={(e) => setNonce(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="create2-salt" className="block text-xs font-medium text-slate-700">
                CREATE2 Salt (bytes32)
              </label>
              <input
                id="create2-salt"
                type="text"
                value={saltHex}
                onChange={(e) => setSaltHex(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="text-slate-500 font-medium">Predicted CREATE Address</div>
                <div className="font-mono text-slate-900 break-all">
                  {deterministic.createAddress ?? 'Invalid deployer address'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="text-slate-500 font-medium">Predicted CREATE2 Address</div>
                <div className="font-mono text-slate-900 break-all">
                  {deterministic.create2Address ?? 'Invalid deployer address'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export { encodeInitializerCalldata };
