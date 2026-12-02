import { ERC1967_SLOTS } from '../lib/erc1967';

interface ArchitectureDiagramProps {
  implementationAddress: string;
}

export function ArchitectureDiagram({ implementationAddress }: ArchitectureDiagramProps) {
  const shortImpl =
    implementationAddress.length === 42
      ? `${implementationAddress.slice(0, 10)}...${implementationAddress.slice(-8)}`
      : implementationAddress;

  return (
    <section id="architecture" className="space-y-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          04. Execution &amp; Storage Delegation Flow
        </h2>
        <p className="text-sm text-slate-600">
          Every external call enters the ERC-1967 proxy, resolves the implementation pointer from slot{' '}
          <span className="font-mono text-slate-800">{ERC1967_SLOTS.IMPLEMENTATION.slice(0, 14)}...</span>, and executes logic in proxy storage context via <span className="font-mono">DELEGATECALL</span>.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 overflow-x-auto">
        <svg
          viewBox="0 0 960 220"
          className="w-full min-w-[680px] h-auto"
          role="img"
          aria-label="ERC-1967 Proxy delegation architecture diagram"
        >
          <defs>
            <marker
              id="arrow-slate"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
            </marker>
            <marker
              id="arrow-blue"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
            </marker>
          </defs>

          {/* Box 1: Caller */}
          <rect x="20" y="55" width="180" height="104" rx="10" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.25" />
          <text x="110" y="92" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="14" fontWeight="600" fill="#0F172A">
            External Caller
          </text>
          <text x="110" y="114" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="12" fill="#475569">
            EOA or Contract
          </text>
          <text x="110" y="136" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#64748B">
            msg.sender, msg.data
          </text>

          {/* Arrow 1 -> 2 */}
          <line x1="200" y1="107" x2="276" y2="107" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow-slate)" />
          <text x="238" y="96" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#475569">
            CALL
          </text>

          {/* Box 2: ERC-1967 Proxy */}
          <rect x="284" y="30" width="320" height="154" rx="10" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.5" />
          <text x="444" y="60" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="14" fontWeight="600" fill="#0F172A">
            ERC-1967 Proxy Clone
          </text>
          <text x="444" y="80" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="12" fill="#475569">
            Holds state balances, mappings &amp; ERC-1967 slot
          </text>

          {/* Inner slot line */}
          <rect x="304" y="98" width="280" height="64" rx="6" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1" />
          <text x="316" y="120" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="600" fill="#334155">
            Slot 0x360894...5d382bbc (SLOAD)
          </text>
          <text x="316" y="142" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#2563EB">
            → {implementationAddress}
          </text>

          {/* Arrow 2 -> 3 */}
          <line x1="604" y1="107" x2="692" y2="107" stroke="#2563EB" strokeWidth="1.5" markerEnd="url(#arrow-blue)" />
          <text x="648" y="96" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#2563EB">
            DELEGATECALL
          </text>

          {/* Box 3: Implementation */}
          <rect x="700" y="55" width="240" height="104" rx="10" fill="#0F172A" stroke="#0F172A" strokeWidth="1.25" />
          <text x="820" y="90" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="14" fontWeight="600" fill="#F8FAFC">
            Implementation Logic
          </text>
          <text x="820" y="114" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#93C5FD">
            {shortImpl}
          </text>
          <text x="820" y="138" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="11.5" fill="#CBD5E1">
            Stateless code execution
          </text>
        </svg>
      </div>
    </section>
  );
}
