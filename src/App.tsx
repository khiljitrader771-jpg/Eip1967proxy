import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, RotateCcw } from 'lucide-react';
import {
  DEFAULT_IMPLEMENTATION_ADDRESS,
  PROXY_VARIANTS,
  ProxyVariantId,
  buildErc1967Bytecode,
  encodeInitializerCalldata,
  generateContractAbi,
  generateSolidityContract,
  validateAddress,
} from './lib/erc1967';
import { generateFoundryScript, generateViemDeploySnippet } from './lib/deploySnippets';
import {
  WalletSession,
  connectBrowserWallet,
  deployBytecodeWithWallet,
} from './lib/evmWallet';
import { CodeTabId, CodeWorkbench } from './components/CodeWorkbench';
import { BytecodeAndAbiPanel } from './components/BytecodeAndAbiPanel';
import { SlotInspectorPanel } from './components/SlotInspectorPanel';
import { ArchitectureDiagram } from './components/ArchitectureDiagram';

export default function App() {
  const [implementationInput, setImplementationInput] = useState(DEFAULT_IMPLEMENTATION_ADDRESS);
  const [variant, setVariant] = useState<ProxyVariantId>('fixed-clone');
  const [contractName, setContractName] = useState('ERC1967Clone');
  const [adminAddress, setAdminAddress] = useState('0x000000000000000000000000000000000000dEaD');
  const [lockImplementationInCode, setLockImplementationInCode] = useState(true);
  const [codeTab, setCodeTab] = useState<CodeTabId>('solidity');

  // Initializer calldata state
  const [initMode, setInitMode] = useState<'none' | 'signature' | 'raw'>('none');
  const [fnSignature, setFnSignature] = useState('initialize(address owner)');
  const [fnArgs, setFnArgs] = useState<string[]>([]);
  const [rawInitHex, setRawInitHex] = useState('0x');

  // Wallet & deployment state
  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [deployResult, setDeployResult] = useState<{
    txHash: string;
    contractAddress: string | null;
    chainId: number;
  } | null>(null);
  const [copiedDeployed, setCopiedDeployed] = useState(false);

  const implValidation = useMemo(() => validateAddress(implementationInput), [implementationInput]);
  const activeImplAddress = implValidation.valid
    ? implValidation.checksummed
    : DEFAULT_IMPLEMENTATION_ADDRESS;

  const adminValidation = useMemo(() => validateAddress(adminAddress), [adminAddress]);

  const initDataResult = useMemo(() => {
    if (initMode === 'none') {
      return { ok: true as const, calldata: '0x' };
    }
    if (initMode === 'raw') {
      const trimmed = rawInitHex.trim() || '0x';
      if (!/^0x([0-9a-fA-F]{2})*$/.test(trimmed)) {
        return { ok: false as const, error: 'Raw hex must start with 0x and have an even number of hex chars.', calldata: '0x' };
      }
      return { ok: true as const, calldata: trimmed };
    }
    const encoded = encodeInitializerCalldata(fnSignature, fnArgs);
    if (encoded.ok) {
      return { ok: true as const, calldata: encoded.calldata };
    }
    return { ok: false as const, error: encoded.error, calldata: '0x' };
  }, [initMode, rawInitHex, fnSignature, fnArgs]);

  const resolvedInitData = initDataResult.calldata;

  const solidityCode = useMemo(
    () =>
      generateSolidityContract({
        variant,
        implementationAddress: activeImplAddress,
        adminAddress,
        contractName,
        initDataHex: resolvedInitData,
        lockImplementationInCode,
      }),
    [variant, activeImplAddress, adminAddress, contractName, resolvedInitData, lockImplementationInCode]
  );

  const abiJson = useMemo(
    () => JSON.stringify(generateContractAbi(variant, lockImplementationInCode), null, 2),
    [variant, lockImplementationInCode]
  );

  const bytecodeArtifact = useMemo(
    () => buildErc1967Bytecode(activeImplAddress, resolvedInitData),
    [activeImplAddress, resolvedInitData]
  );

  const foundryScript = useMemo(
    () =>
      generateFoundryScript({
        contractName,
        implementationAddress: activeImplAddress,
        initDataHex: resolvedInitData,
        initBytecode: bytecodeArtifact.initCode,
      }),
    [contractName, activeImplAddress, resolvedInitData, bytecodeArtifact.initCode]
  );

  const viemSnippet = useMemo(
    () =>
      generateViemDeploySnippet({
        implementationAddress: activeImplAddress,
        initBytecode: bytecodeArtifact.initCode,
        abiJson,
      }),
    [activeImplAddress, bytecodeArtifact.initCode, abiJson]
  );

  const selectedVariantMeta = PROXY_VARIANTS.find((v) => v.id === variant) ?? PROXY_VARIANTS[0];

  const handleVariantChange = (nextVariant: ProxyVariantId) => {
    setVariant(nextVariant);
    const meta = PROXY_VARIANTS.find((v) => v.id === nextVariant);
    if (meta) {
      setContractName(meta.contractName);
    }
  };

  const handleConnectWallet = async () => {
    if (wallet) {
      setWallet(null);
      setWalletError(null);
      return;
    }
    setConnectingWallet(true);
    setWalletError(null);
    try {
      const session = await connectBrowserWallet();
      setWallet(session);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Unable to connect wallet.');
    } finally {
      setConnectingWallet(false);
    }
  };

  const handleDeployProxy = async () => {
    setDeployError(null);
    setDeploying(true);
    try {
      if (!wallet) {
        const session = await connectBrowserWallet();
        setWallet(session);
      }
      const res = await deployBytecodeWithWallet(bytecodeArtifact.initCode);
      setDeployResult(res);
    } catch (err) {
      setDeployError(err instanceof Error ? err.message : 'Transaction rejected or failed.');
    } finally {
      setDeploying(false);
    }
  };

  const copyDeployedAddress = async (addr: string) => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopiedDeployed(true);
      window.setTimeout(() => setCopiedDeployed(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#contract"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ProxyForge 1967
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#contract"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Contract
            </a>
            <a
              href="#bytecode-abi"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Bytecode &amp; ABI
            </a>
            <a
              href="#slot-inspector"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Slot Inspector
            </a>
            <a
              href="#architecture"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleConnectWallet}
              disabled={connectingWallet}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {connectingWallet
                ? 'Connecting...'
                : wallet
                  ? `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}`
                  : 'Connect Wallet'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-10 space-y-16">
        {/* Hero Header + Primary Workbench */}
        <section id="contract" className="space-y-8">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span>Solidity {selectedVariantMeta.solidityVersion}</span>
              <span aria-hidden="true">·</span>
              <span>EIP-1967 Proxy Standard</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{bytecodeArtifact.runtimeByteLength}-byte runtime</span>
              <span aria-hidden="true">·</span>
              <span>
                {implValidation.valid ? 'EIP-55 checksum valid' : 'Using fallback checksum'}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              ERC-1967 Proxy Clone Contract Generator
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Pre-configured for implementation{' '}
              <span className="font-mono text-sm text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                {activeImplAddress}
              </span>
              . Generate audit-ready Solidity source, ABI definitions, and deployable EVM bytecode in one workspace.
            </p>
          </div>

          {walletError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700" role="alert">
              {walletError}
            </div>
          )}

          {/* 12-Column Main Studio Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Configuration Sidebar */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900">01. Proxy Configuration</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Customize the target implementation, pattern, and constructor binding.
                </p>
              </div>

              {/* Implementation Address Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="impl-address" className="block text-xs font-medium text-slate-700">
                    Implementation Address
                  </label>
                  {implementationInput !== DEFAULT_IMPLEMENTATION_ADDRESS && (
                    <button
                      type="button"
                      onClick={() => setImplementationInput(DEFAULT_IMPLEMENTATION_ADDRESS)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Default</span>
                    </button>
                  )}
                </div>
                <input
                  id="impl-address"
                  type="text"
                  value={implementationInput}
                  onChange={(e) => setImplementationInput(e.target.value)}
                  placeholder="0x514910771AF9Ca656af840dff83E8264EcF986CA"
                  className={`w-full px-3 py-2.5 text-xs font-mono bg-white border rounded-lg text-slate-900 focus:outline-none focus:ring-2 ${
                    implValidation.valid
                      ? 'border-slate-200 focus:ring-blue-600'
                      : 'border-red-400 focus:ring-red-600'
                  }`}
                />
                {!implValidation.valid ? (
                  <p className="text-xs text-red-600" role="alert">
                    {implValidation.error}
                  </p>
                ) : (
                  implementationInput !== implValidation.checksummed && (
                    <button
                      type="button"
                      onClick={() => setImplementationInput(implValidation.checksummed)}
                      className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                    >
                      Normalize to EIP-55 checksum
                    </button>
                  )
                )}
              </div>

              {/* Variant Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">Proxy Pattern</span>
                <div className="space-y-2">
                  {PROXY_VARIANTS.map((item) => {
                    const selected = variant === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleVariantChange(item.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          selected
                            ? 'bg-blue-50/60 border-blue-600 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5 leading-snug">{item.summary}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Contract Name */}
              <div className="space-y-1.5">
                <label htmlFor="contract-name" className="block text-xs font-medium text-slate-700">
                  Contract Identifier
                </label>
                <input
                  id="contract-name"
                  type="text"
                  value={contractName}
                  onChange={(e) => setContractName(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Admin Address (only for Transparent Proxy) */}
              {selectedVariantMeta.usesAdminSlot && (
                <div className="space-y-1.5">
                  <label htmlFor="admin-address" className="block text-xs font-medium text-slate-700">
                    Proxy Admin Address
                  </label>
                  <input
                    id="admin-address"
                    type="text"
                    value={adminAddress}
                    onChange={(e) => setAdminAddress(e.target.value)}
                    className={`w-full px-3 py-2.5 text-xs font-mono bg-white border rounded-lg text-slate-900 focus:outline-none focus:ring-2 ${
                      adminValidation.valid
                        ? 'border-slate-200 focus:ring-blue-600'
                        : 'border-red-400 focus:ring-red-600'
                    }`}
                  />
                  {!adminValidation.valid && (
                    <p className="text-xs text-red-600" role="alert">
                      {adminValidation.error}
                    </p>
                  )}
                </div>
              )}

              {/* Constructor Binding Option (for Fixed Clone & OZ Proxy) */}
              {(variant === 'fixed-clone' || variant === 'oz-erc1967') && (
                <div className="pt-2 border-t border-slate-200 flex items-start justify-between gap-3">
                  <div>
                    <label htmlFor="lock-impl-toggle" className="text-xs font-medium text-slate-800 block">
                      Zero-Arg Constructor
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Bind implementation directly inside constructor without deploy arguments.
                    </p>
                  </div>
                  <input
                    id="lock-impl-toggle"
                    type="checkbox"
                    checked={lockImplementationInCode}
                    onChange={(e) => setLockImplementationInCode(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                </div>
              )}

              {/* Direct Wallet Deployment CTA */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <button
                  type="button"
                  disabled={deploying || !implValidation.valid || !initDataResult.ok}
                  onClick={handleDeployProxy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {deploying && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {deploying
                      ? 'Confirm in Wallet...'
                      : wallet
                        ? `Deploy on ${wallet.chainName}`
                        : 'Deploy ERC-1967 Proxy'}
                  </span>
                </button>
                <p className="text-xs text-slate-500">
                  Deploys the assembled {bytecodeArtifact.initByteLength}-byte ERC-1967 bytecode via your browser wallet.
                </p>

                {deployError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700" role="alert">
                    {deployError}
                  </div>
                )}

                {deployResult && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2 text-xs">
                    <div className="font-semibold text-emerald-900">
                      Proxy Deployed (Chain {deployResult.chainId})
                    </div>
                    {deployResult.contractAddress && (
                      <div className="space-y-1">
                        <div className="text-emerald-800">Proxy Contract Address:</div>
                        <div className="flex items-center justify-between gap-2 font-mono text-emerald-950 break-all">
                          <span>{deployResult.contractAddress}</span>
                          <button
                            type="button"
                            onClick={() => copyDeployedAddress(deployResult.contractAddress!)}
                            className="shrink-0 text-emerald-700 hover:text-emerald-900"
                            aria-label="Copy deployed proxy address"
                          >
                            {copiedDeployed ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="text-emerald-800 font-mono break-all flex items-center gap-1">
                      <span>Tx: {deployResult.txHash.slice(0, 18)}...</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Right Code Workbench */}
            <div className="lg:col-span-8">
              <CodeWorkbench
                activeTab={codeTab}
                onTabChange={setCodeTab}
                solidityCode={solidityCode}
                abiJson={abiJson}
                foundryScript={foundryScript}
                viemSnippet={viemSnippet}
                contractName={contractName}
              />
            </div>
          </div>
        </section>

        {/* Section 02: Bytecode, Initializer ABI, CREATE2 */}
        <BytecodeAndAbiPanel
          implementationAddress={activeImplAddress}
          artifact={bytecodeArtifact}
          initMode={initMode}
          onInitModeChange={setInitMode}
          fnSignature={fnSignature}
          onFnSignatureChange={setFnSignature}
          fnArgs={fnArgs}
          onFnArgsChange={setFnArgs}
          rawInitHex={rawInitHex}
          onRawInitHexChange={setRawInitHex}
          resolvedInitData={resolvedInitData}
          initDataError={!initDataResult.ok ? initDataResult.error : undefined}
        />

        {/* Section 03: Storage Slots & Live RPC Probe */}
        <SlotInspectorPanel
          defaultAddress={activeImplAddress}
          deployedProxyAddress={deployResult?.contractAddress ?? null}
          wallet={wallet}
        />

        {/* Section 04: Execution Architecture */}
        <ArchitectureDiagram implementationAddress={activeImplAddress} />
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1320px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>ProxyForge 1967 · EIP-1967 Proxy Storage Slots Specification</span>
          <span className="font-mono">
            Slot 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc
          </span>
        </div>
      </footer>
    </div>
  );
}
