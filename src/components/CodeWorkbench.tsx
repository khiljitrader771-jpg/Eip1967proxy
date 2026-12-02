import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

export type CodeTabId = 'solidity' | 'abi' | 'foundry' | 'viem';

interface CodeWorkbenchProps {
  activeTab: CodeTabId;
  onTabChange: (tab: CodeTabId) => void;
  solidityCode: string;
  abiJson: string;
  foundryScript: string;
  viemSnippet: string;
  contractName: string;
}

export function CodeWorkbench({
  activeTab,
  onTabChange,
  solidityCode,
  abiJson,
  foundryScript,
  viemSnippet,
  contractName,
}: CodeWorkbenchProps) {
  const [copied, setCopied] = useState(false);

  const tabMeta: Record<CodeTabId, { label: string; filename: string; content: string }> = {
    solidity: {
      label: 'Solidity',
      filename: `${contractName || 'ERC1967Clone'}.sol`,
      content: solidityCode,
    },
    abi: {
      label: 'ABI JSON',
      filename: `${contractName || 'ERC1967Clone'}.abi.json`,
      content: abiJson,
    },
    foundry: {
      label: 'Foundry Script',
      filename: `Deploy${contractName || 'ERC1967Clone'}.s.sol`,
      content: foundryScript,
    },
    viem: {
      label: 'Viem Deploy',
      filename: `deploy${contractName || 'ERC1967Clone'}.ts`,
      content: viemSnippet,
    },
  };

  const current = tabMeta[activeTab];
  const lines = current.content.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard permissions restricted
    }
  };

  const handleDownload = () => {
    const blob = new Blob([current.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = current.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Contract output format">
          {(['solidity', 'abi', 'foundry', 'viem'] as CodeTabId[]).map((tabId) => {
            const isActive = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tabId)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tabMeta[tabId].label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs font-mono text-slate-500 mr-2">
            {current.filename} · {lines.length} lines
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        </div>
      </div>

      <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[620px] overflow-y-auto">
        <table className="w-full border-collapse text-[13px] leading-[1.65] font-mono tracking-[0.01em]">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-slate-900/70">
                <td className="select-none text-right pr-4 pl-4 py-0 text-slate-500 w-12 align-top tabular-nums">
                  {idx + 1}
                </td>
                <td className="pr-5 py-0 whitespace-pre text-slate-100">
                  {line || ' '}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
