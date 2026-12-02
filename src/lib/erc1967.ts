import {
  AbiCoder,
  FunctionFragment,
  Interface,
  getAddress,
  getCreate2Address,
  getCreateAddress,
  isAddress,
  isHexString,
  keccak256,
  toUtf8Bytes,
  zeroPadValue,
} from 'ethers';

export const DEFAULT_IMPLEMENTATION_ADDRESS = '0x514910771AF9Ca656af840dff83E8264EcF986CA';

// Canonical EIP-1967 storage slots: bytes32(uint256(keccak256(label)) - 1)
function computeEip1967Slot(label: string): string {
  const hash = BigInt(keccak256(toUtf8Bytes(label)));
  const slot = hash - 1n;
  return '0x' + slot.toString(16).padStart(64, '0');
}

export const ERC1967_SLOTS = {
  IMPLEMENTATION: computeEip1967Slot('eip1967.proxy.implementation'),
  ADMIN: computeEip1967Slot('eip1967.proxy.admin'),
  BEACON: computeEip1967Slot('eip1967.proxy.beacon'),
} as const;

export const UPGRADED_EVENT_TOPIC = keccak256(toUtf8Bytes('Upgraded(address)'));

export type ProxyVariantId =
  | 'fixed-clone'
  | 'oz-erc1967'
  | 'transparent-1967'
  | 'create2-factory';

export interface ProxyVariantMeta {
  id: ProxyVariantId;
  name: string;
  contractName: string;
  summary: string;
  solidityVersion: string;
  license: string;
  usesAdminSlot: boolean;
}

export const PROXY_VARIANTS: ProxyVariantMeta[] = [
  {
    id: 'fixed-clone',
    name: 'Standalone ERC-1967 Clone',
    contractName: 'ERC1967Clone',
    summary: 'Zero-dependency self-contained proxy pre-bound to the target implementation address.',
    solidityVersion: '^0.8.20',
    license: 'MIT',
    usesAdminSlot: false,
  },
  {
    id: 'oz-erc1967',
    name: 'OpenZeppelin ERC1967Proxy',
    contractName: 'ERC1967ImplementationProxy',
    summary: 'Inherits OpenZeppelin v5 ERC1967Proxy with constructor pre-configured for the implementation.',
    solidityVersion: '^0.8.20',
    license: 'MIT',
    usesAdminSlot: false,
  },
  {
    id: 'transparent-1967',
    name: 'Transparent ERC-1967 Proxy',
    contractName: 'TransparentERC1967Proxy',
    summary: 'Adds the EIP-1967 admin storage slot and upgrade routing with selector clash protection.',
    solidityVersion: '^0.8.20',
    license: 'MIT',
    usesAdminSlot: true,
  },
  {
    id: 'create2-factory',
    name: 'ERC-1967 Clone Factory',
    contractName: 'ERC1967CloneFactory',
    summary: 'Deploys deterministic CREATE2 ERC-1967 clones pointing to any implementation address.',
    solidityVersion: '^0.8.20',
    license: 'MIT',
    usesAdminSlot: false,
  },
];

export interface AddressValidation {
  valid: boolean;
  checksummed: string;
  error?: string;
}

export function validateAddress(raw: string): AddressValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, checksummed: '', error: 'Address is required.' };
  }
  if (!isAddress(trimmed)) {
    return {
      valid: false,
      checksummed: '',
      error: 'Enter a valid 20-byte hex EVM address (0x followed by 40 hex characters).',
    };
  }
  try {
    return { valid: true, checksummed: getAddress(trimmed) };
  } catch {
    return { valid: false, checksummed: '', error: 'Invalid EIP-55 checksum.' };
  }
}

export function encodeInitializerCalldata(
  signature: string,
  rawArgs: string[]
): { ok: true; calldata: string } | { ok: false; error: string } {
  const cleanSig = signature.trim();
  if (!cleanSig) {
    return { ok: true, calldata: '0x' };
  }
  try {
    const fragmentSig = cleanSig.startsWith('function ') ? cleanSig : `function ${cleanSig}`;
    const iface = new Interface([fragmentSig]);
    const fn = iface.fragments[0];
    if (!fn || !FunctionFragment.isFunction(fn)) {
      return { ok: false, error: 'Invalid Solidity function signature.' };
    }
    const fnName = fn.name;
    const inputs = fn.inputs;

    const parsedArgs = inputs.map((input, idx) => {
      const val = (rawArgs[idx] ?? '').trim();
      if (input.type === 'bool') {
        if (val.toLowerCase() === 'true' || val === '1') return true;
        if (val.toLowerCase() === 'false' || val === '0') return false;
        throw new Error(`Argument #${idx + 1} (${input.type}) must be true or false.`);
      }
      if (input.type.endsWith('[]') || input.type.startsWith('tuple')) {
        return JSON.parse(val);
      }
      if (input.type === 'address') {
        return getAddress(val);
      }
      return val;
    });

    const calldata = iface.encodeFunctionData(fnName, parsedArgs);
    return { ok: true, calldata };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to ABI-encode function arguments.',
    };
  }
}

export function parseFunctionSignatureInputs(signature: string): Array<{ type: string; name: string }> {
  const cleanSig = signature.trim();
  if (!cleanSig) return [];
  try {
    const fragmentSig = cleanSig.startsWith('function ') ? cleanSig : `function ${cleanSig}`;
    const iface = new Interface([fragmentSig]);
    const fn = iface.fragments[0];
    if (!fn || !FunctionFragment.isFunction(fn)) return [];
    return fn.inputs.map((inp, idx) => ({
      type: inp.type,
      name: inp.name || `arg${idx}`,
    }));
  } catch {
    return [];
  }
}

export function generateSolidityContract(params: {
  variant: ProxyVariantId;
  implementationAddress: string;
  adminAddress: string;
  contractName: string;
  initDataHex: string;
  lockImplementationInCode: boolean;
}): string {
  const impl = validateAddress(params.implementationAddress).valid
    ? getAddress(params.implementationAddress)
    : DEFAULT_IMPLEMENTATION_ADDRESS;
  const admin = validateAddress(params.adminAddress).valid
    ? getAddress(params.adminAddress)
    : '0x000000000000000000000000000000000000dEaD';
  const safeName = params.contractName.replace(/[^A-Za-z0-9_]/g, '') || 'ERC1967Clone';
  const cleanInit = isHexString(params.initDataHex) && params.initDataHex.length > 2
    ? params.initDataHex
    : '0x';

  if (params.variant === 'fixed-clone') {
    const constructorSig = params.lockImplementationInCode
      ? 'constructor() payable'
      : 'constructor(address _implementation, bytes memory _data) payable';
    const targetExpr = params.lockImplementationInCode ? 'DEFAULT_IMPLEMENTATION' : '_implementation';
    const dataExpr = params.lockImplementationInCode
      ? (cleanInit === '0x' ? 'bytes("")' : `hex"${cleanInit.slice(2)}"`)
      : '_data';

    return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ${safeName}
 * @notice Minimal, self-contained ERC-1967 proxy clone pointing to ${impl}.
 * @dev Implementation slot: keccak256("eip1967.proxy.implementation") - 1
 *      = ${ERC1967_SLOTS.IMPLEMENTATION}
 */
contract ${safeName} {
    /// @dev Default implementation address configured at generation time.
    address public constant DEFAULT_IMPLEMENTATION = ${impl};

    /// @dev Storage slot with the address of the current implementation (ERC-1967).
    bytes32 internal constant _IMPLEMENTATION_SLOT =
        ${ERC1967_SLOTS.IMPLEMENTATION};

    /// @dev Emitted when the implementation is set or upgraded.
    event Upgraded(address indexed implementation);

    error ERC1967InvalidImplementation(address implementation);
    error ERC1967NonPayable();
    error FailedInnerCall();

    ${constructorSig} {
        address target = ${targetExpr};
        if (target.code.length == 0) {
            revert ERC1967InvalidImplementation(target);
        }

        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            sstore(slot, target)
        }
        emit Upgraded(target);

        bytes memory initData = ${dataExpr};
        if (initData.length > 0) {
            (bool success, bytes memory returndata) = target.delegatecall(initData);
            if (!success) {
                if (returndata.length > 0) {
                    assembly {
                        revert(add(32, returndata), mload(returndata))
                    }
                }
                revert FailedInnerCall();
            }
        } else if (msg.value > 0) {
            revert ERC1967NonPayable();
        }
    }

    /**
     * @dev Returns the current implementation address stored in the ERC-1967 slot.
     */
    function _implementation() internal view returns (address impl) {
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            impl := sload(slot)
        }
    }

    /**
     * @dev Delegates the current call to \`implementation\`.
     */
    function _delegate(address impl) internal {
        assembly {
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 {
                revert(0, returndatasize())
            }
            default {
                return(0, returndatasize())
            }
        }
    }

    fallback() external payable {
        _delegate(_implementation());
    }

    receive() external payable {
        _delegate(_implementation());
    }
}
`;
  }

  if (params.variant === 'oz-erc1967') {
    const constructorBlock = params.lockImplementationInCode
      ? `    constructor() payable ERC1967Proxy(DEFAULT_IMPLEMENTATION, ${
          cleanInit === '0x' ? '""' : `hex"${cleanInit.slice(2)}"`
        }) {}`
      : `    constructor(
        address implementation,
        bytes memory _data
    ) payable ERC1967Proxy(implementation, _data) {}`;

    return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title ${safeName}
 * @notice OpenZeppelin v5 ERC1967Proxy pre-configured for ${impl}.
 * @dev Deploy with constructor args:
 *      implementation = ${impl}
 *      _data          = ${cleanInit}
 */
contract ${safeName} is ERC1967Proxy {
    address public constant DEFAULT_IMPLEMENTATION = ${impl};

${constructorBlock}
}
`;
  }

  if (params.variant === 'transparent-1967') {
    return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ${safeName}
 * @notice Transparent ERC-1967 proxy with isolated admin storage slot and upgrade control.
 * @dev Implementation slot: ${ERC1967_SLOTS.IMPLEMENTATION}
 *      Admin slot:          ${ERC1967_SLOTS.ADMIN}
 */
contract ${safeName} {
    address public constant DEFAULT_IMPLEMENTATION = ${impl};

    bytes32 internal constant _IMPLEMENTATION_SLOT =
        ${ERC1967_SLOTS.IMPLEMENTATION};

    bytes32 internal constant _ADMIN_SLOT =
        ${ERC1967_SLOTS.ADMIN};

    event Upgraded(address indexed implementation);
    event AdminChanged(address previousAdmin, address newAdmin);

    error ERC1967InvalidImplementation(address implementation);
    error ERC1967InvalidAdmin(address admin);
    error ProxyDeniedAdminAccess();
    error FailedInnerCall();

    constructor() payable {
        _setAdmin(${admin});
        _upgradeToAndCall(DEFAULT_IMPLEMENTATION, ${
          cleanInit === '0x' ? 'bytes("")' : `hex"${cleanInit.slice(2)}"`
        });
    }

    function _getAdmin() internal view returns (address adm) {
        bytes32 slot = _ADMIN_SLOT;
        assembly {
            adm := sload(slot)
        }
    }

    function _setAdmin(address newAdmin) internal {
        if (newAdmin == address(0)) {
            revert ERC1967InvalidAdmin(address(0));
        }
        address previous = _getAdmin();
        bytes32 slot = _ADMIN_SLOT;
        assembly {
            sstore(slot, newAdmin)
        }
        emit AdminChanged(previous, newAdmin);
    }

    function _implementation() internal view returns (address impl) {
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            impl := sload(slot)
        }
    }

    function _upgradeToAndCall(address newImplementation, bytes memory data) internal {
        if (newImplementation.code.length == 0) {
            revert ERC1967InvalidImplementation(newImplementation);
        }
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            sstore(slot, newImplementation)
        }
        emit Upgraded(newImplementation);

        if (data.length > 0) {
            (bool success, bytes memory returndata) = newImplementation.delegatecall(data);
            if (!success) {
                if (returndata.length > 0) {
                    assembly {
                        revert(add(32, returndata), mload(returndata))
                    }
                }
                revert FailedInnerCall();
            }
        }
    }

    function _dispatchAdminOrDelegate() internal {
        if (msg.sender == _getAdmin()) {
            // Admin-only selector: upgradeToAndCall(address,bytes) -> 0x4f1ef286
            if (msg.sig != bytes4(0x4f1ef286)) {
                revert ProxyDeniedAdminAccess();
            }
            (address newImplementation, bytes memory data) = abi.decode(msg.data[4:], (address, bytes));
            _upgradeToAndCall(newImplementation, data);
            return;
        }

        address impl = _implementation();
        assembly {
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 {
                revert(0, returndatasize())
            }
            default {
                return(0, returndatasize())
            }
        }
    }

    fallback() external payable {
        _dispatchAdminOrDelegate();
    }

    receive() external payable {
        _dispatchAdminOrDelegate();
    }
}
`;
  }

  // create2-factory
  return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title MinimalERC1967Proxy
 * @notice Lightweight ERC-1967 proxy deployed by ${safeName}.
 */
contract MinimalERC1967Proxy {
    bytes32 internal constant _IMPLEMENTATION_SLOT =
        ${ERC1967_SLOTS.IMPLEMENTATION};

    event Upgraded(address indexed implementation);

    error ERC1967InvalidImplementation(address implementation);
    error FailedInnerCall();

    constructor(address implementation, bytes memory _data) payable {
        if (implementation.code.length == 0) {
            revert ERC1967InvalidImplementation(implementation);
        }
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            sstore(slot, implementation)
        }
        emit Upgraded(implementation);

        if (_data.length > 0) {
            (bool success, bytes memory returndata) = implementation.delegatecall(_data);
            if (!success) {
                if (returndata.length > 0) {
                    assembly {
                        revert(add(32, returndata), mload(returndata))
                    }
                }
                revert FailedInnerCall();
            }
        }
    }

    fallback() external payable {
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            let impl := sload(slot)
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 {
                revert(0, returndatasize())
            }
            default {
                return(0, returndatasize())
            }
        }
    }

    receive() external payable {
        bytes32 slot = _IMPLEMENTATION_SLOT;
        assembly {
            let impl := sload(slot)
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 {
                revert(0, returndatasize())
            }
            default {
                return(0, returndatasize())
            }
        }
    }
}

/**
 * @title ${safeName}
 * @notice Factory to deploy ERC-1967 clones for ${impl} via CREATE or CREATE2.
 */
contract ${safeName} {
    address public constant DEFAULT_IMPLEMENTATION = ${impl};

    event CloneDeployed(address indexed proxy, address indexed implementation, bytes32 salt);

    function deployClone(bytes memory initData) external payable returns (address proxy) {
        proxy = address(new MinimalERC1967Proxy{value: msg.value}(DEFAULT_IMPLEMENTATION, initData));
        emit CloneDeployed(proxy, DEFAULT_IMPLEMENTATION, bytes32(0));
    }

    function deployCloneDeterministic(
        address implementation,
        bytes memory initData,
        bytes32 salt
    ) external payable returns (address proxy) {
        proxy = address(new MinimalERC1967Proxy{salt: salt, value: msg.value}(implementation, initData));
        emit CloneDeployed(proxy, implementation, salt);
    }

    function predictCloneAddress(
        address implementation,
        bytes memory initData,
        bytes32 salt
    ) external view returns (address predicted) {
        bytes memory creationCode = abi.encodePacked(
            type(MinimalERC1967Proxy).creationCode,
            abi.encode(implementation, initData)
        );
        bytes32 hash = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), salt, keccak256(creationCode))
        );
        predicted = address(uint160(uint256(hash)));
    }
}
`;
}

export function generateContractAbi(variant: ProxyVariantId, lockImplementationInCode: boolean): unknown[] {
  if (variant === 'create2-factory') {
    return [
      {
        type: 'function',
        name: 'DEFAULT_IMPLEMENTATION',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'address' }],
      },
      {
        type: 'function',
        name: 'deployClone',
        stateMutability: 'payable',
        inputs: [{ name: 'initData', type: 'bytes' }],
        outputs: [{ name: 'proxy', type: 'address' }],
      },
      {
        type: 'function',
        name: 'deployCloneDeterministic',
        stateMutability: 'payable',
        inputs: [
          { name: 'implementation', type: 'address' },
          { name: 'initData', type: 'bytes' },
          { name: 'salt', type: 'bytes32' },
        ],
        outputs: [{ name: 'proxy', type: 'address' }],
      },
      {
        type: 'function',
        name: 'predictCloneAddress',
        stateMutability: 'view',
        inputs: [
          { name: 'implementation', type: 'address' },
          { name: 'initData', type: 'bytes' },
          { name: 'salt', type: 'bytes32' },
        ],
        outputs: [{ name: 'predicted', type: 'address' }],
      },
      {
        type: 'event',
        name: 'CloneDeployed',
        anonymous: false,
        inputs: [
          { name: 'proxy', type: 'address', indexed: true },
          { name: 'implementation', type: 'address', indexed: true },
          { name: 'salt', type: 'bytes32', indexed: false },
        ],
      },
    ];
  }

  const constructorInputs =
    variant === 'transparent-1967' || lockImplementationInCode
      ? []
      : [
          { name: '_implementation', type: 'address' },
          { name: '_data', type: 'bytes' },
        ];

  const abi: unknown[] = [
    {
      type: 'constructor',
      stateMutability: 'payable',
      inputs: constructorInputs,
    },
    {
      type: 'function',
      name: 'DEFAULT_IMPLEMENTATION',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ name: '', type: 'address' }],
    },
    {
      type: 'event',
      name: 'Upgraded',
      anonymous: false,
      inputs: [{ name: 'implementation', type: 'address', indexed: true }],
    },
    { type: 'fallback', stateMutability: 'payable' },
    { type: 'receive', stateMutability: 'payable' },
  ];

  if (variant === 'transparent-1967') {
    abi.push({
      type: 'event',
      name: 'AdminChanged',
      anonymous: false,
      inputs: [
        { name: 'previousAdmin', type: 'address', indexed: false },
        { name: 'newAdmin', type: 'address', indexed: false },
      ],
    });
  }

  return abi;
}

export interface EvmBytecodeArtifact {
  initCode: string;
  runtimeCode: string;
  initCodeHash: string;
  runtimeByteLength: number;
  initByteLength: number;
  constructorArgsEncoded: string;
}

function strip0x(hex: string): string {
  return hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
}

function uint16Hex(n: number): string {
  return n.toString(16).padStart(4, '0');
}

function uint8Hex(n: number): string {
  return n.toString(16).padStart(2, '0');
}

/**
 * Assembles verified universal EVM initcode & 65-byte runtime bytecode for an ERC-1967 proxy
 * targeting `implAddress`, writing `ERC1967_SLOTS.IMPLEMENTATION`, emitting `Upgraded(address)`,
 * optionally delegating `initDataHex`, and returning the standard ERC-1967 runtime proxy.
 */
export function buildErc1967Bytecode(
  implAddress: string,
  initDataHex = '0x'
): EvmBytecodeArtifact {
  const checksumImpl = validateAddress(implAddress).valid
    ? getAddress(implAddress)
    : DEFAULT_IMPLEMENTATION_ADDRESS;

  const impl20 = strip0x(checksumImpl).toLowerCase();
  const implSlot32 = strip0x(ERC1967_SLOTS.IMPLEMENTATION).toLowerCase();
  const upgradedTopic32 = strip0x(UPGRADED_EVENT_TOPIC).toLowerCase();

  // 65-byte (0x41) universal EVM ERC-1967 delegatecall runtime bytecode:
  // CALLDATASIZE, PUSH1 0, PUSH1 0, CALLDATACOPY,
  // PUSH1 0, PUSH1 0, CALLDATASIZE, PUSH1 0, PUSH32 IMPL_SLOT, SLOAD, GAS, DELEGATECALL,
  // RETURNDATASIZE, PUSH1 0, PUSH1 0, RETURNDATACOPY,
  // RETURNDATASIZE, PUSH1 0, DUP3, PUSH1 0x3f, JUMPI, REVERT, JUMPDEST(0x3f), RETURN
  const runtimeHex = [
    '36', // CALLDATASIZE
    '6000', // PUSH1 0
    '6000', // PUSH1 0
    '37', // CALLDATACOPY
    '6000', // PUSH1 0
    '6000', // PUSH1 0
    '36', // CALLDATASIZE
    '6000', // PUSH1 0
    '7f' + implSlot32, // PUSH32 IMPL_SLOT
    '54', // SLOAD
    '5a', // GAS
    'f4', // DELEGATECALL
    '3d', // RETURNDATASIZE
    '6000', // PUSH1 0
    '6000', // PUSH1 0
    '3e', // RETURNDATACOPY
    '3d', // RETURNDATASIZE
    '6000', // PUSH1 0
    '82', // DUP3 (success)
    '603f', // PUSH1 0x3f (63)
    '57', // JUMPI
    'fd', // REVERT
    '5b', // JUMPDEST
    'f3', // RETURN
  ].join('');

  const runtimeByteLen = runtimeHex.length / 2; // 65 bytes (0x41)
  const cleanInitData =
    isHexString(initDataHex) && initDataHex.length > 2 ? strip0x(initDataHex).toLowerCase() : '';
  const initDataByteLen = cleanInitData.length / 2;

  const prefixCore = [
    // SSTORE(ERC1967_IMPL_SLOT, impl)
    '73' + impl20, // PUSH20 impl
    '7f' + implSlot32, // PUSH32 slot
    '55', // SSTORE
    // LOG2(0, 0, UpgradedTopic, impl)
    '73' + impl20, // PUSH20 impl (topic1)
    '7f' + upgradedTopic32, // PUSH32 Upgraded(address) (topic0)
    '6000', // PUSH1 0 (size)
    '6000', // PUSH1 0 (offset)
    'a2', // LOG2
  ].join('');

  let initBodyHex: string;

  if (initDataByteLen === 0) {
    const copyRuntimeTemplate = (offset: number) =>
      [
        '60' + uint8Hex(runtimeByteLen), // PUSH1 0x41
        '60' + uint8Hex(offset), // PUSH1 runtimeOffset
        '6000', // PUSH1 0
        '39', // CODECOPY
        '60' + uint8Hex(runtimeByteLen), // PUSH1 0x41
        '6000', // PUSH1 0
        'f3', // RETURN
      ].join('');
    const copyRuntimeLen = copyRuntimeTemplate(0).length / 2;
    const runtimeOffset = prefixCore.length / 2 + copyRuntimeLen;
    initBodyHex = prefixCore + copyRuntimeTemplate(runtimeOffset) + runtimeHex;
  } else {
    // Constructor performs DELEGATECALL(gas, impl, 0, initDataByteLen, 0, 0) and reverts on failure.
    // Measure exact segment lengths so jumpdest and codecopy offsets are exact.
    const delegateBlockTemplate = (initDataOffset: number, okDest: number) =>
      [
        '61' + uint16Hex(initDataByteLen), // PUSH2 initDataLen (3)
        '61' + uint16Hex(initDataOffset), // PUSH2 initDataOffset (3)
        '6000', // PUSH1 0 (2)
        '39', // CODECOPY (1) -> memory[0..initDataLen] = initData
        '6000', // PUSH1 0 retSize (2)
        '6000', // PUSH1 0 retOffset (2)
        '61' + uint16Hex(initDataByteLen), // PUSH2 argsSize (3)
        '6000', // PUSH1 0 argsOffset (2)
        '73' + impl20, // PUSH20 impl (21)
        '5a', // GAS (1)
        'f4', // DELEGATECALL (1)
        '61' + uint16Hex(okDest), // PUSH2 okDest (3)
        '57', // JUMPI (1)
        '3d', // RETURNDATASIZE (1)
        '6000', // PUSH1 0 (2)
        '6000', // PUSH1 0 (2)
        '3e', // RETURNDATACOPY (1)
        '3d', // RETURNDATASIZE (1)
        '6000', // PUSH1 0 (2)
        'fd', // REVERT (1)
      ].join('');

    const returnRuntimeTemplate = (runtimeOffset: number) =>
      [
        '5b', // JUMPDEST (1) -> okDest
        '60' + uint8Hex(runtimeByteLen), // PUSH1 0x41 (2)
        '61' + uint16Hex(runtimeOffset), // PUSH2 runtimeOffset (3)
        '6000', // PUSH1 0 (2)
        '39', // CODECOPY (1)
        '60' + uint8Hex(runtimeByteLen), // PUSH1 0x41 (2)
        '6000', // PUSH1 0 (2)
        'f3', // RETURN (1)
      ].join('');

    const dummyDelegateLen = delegateBlockTemplate(0, 0).length / 2;
    const dummyReturnLen = returnRuntimeTemplate(0).length / 2;

    const okDest = prefixCore.length / 2 + dummyDelegateLen;
    const runtimeOffset = okDest + dummyReturnLen;
    const initDataOffset = runtimeOffset + runtimeByteLen;

    initBodyHex =
      prefixCore +
      delegateBlockTemplate(initDataOffset, okDest) +
      returnRuntimeTemplate(runtimeOffset) +
      runtimeHex +
      cleanInitData;
  }

  const initCode = '0x' + initBodyHex;
  const runtimeCode = '0x' + runtimeHex;

  const coder = AbiCoder.defaultAbiCoder();
  const constructorArgsEncoded = coder.encode(
    ['address', 'bytes'],
    [checksumImpl, cleanInitData ? '0x' + cleanInitData : '0x']
  );

  return {
    initCode,
    runtimeCode,
    initCodeHash: keccak256(initCode),
    runtimeByteLength: runtimeByteLen,
    initByteLength: initBodyHex.length / 2,
    constructorArgsEncoded,
  };
}

export interface OpcodeInstruction {
  offset: number;
  offsetHex: string;
  opcode: string;
  mnemonic: string;
  operand?: string;
}

const OPCODE_NAMES: Record<number, string> = {
  0x00: 'STOP',
  0x36: 'CALLDATASIZE',
  0x37: 'CALLDATACOPY',
  0x39: 'CODECOPY',
  0x3d: 'RETURNDATASIZE',
  0x3e: 'RETURNDATACOPY',
  0x54: 'SLOAD',
  0x55: 'SSTORE',
  0x57: 'JUMPI',
  0x5a: 'GAS',
  0x5b: 'JUMPDEST',
  0x82: 'DUP3',
  0x91: 'SWAP2',
  0xa2: 'LOG2',
  0xf3: 'RETURN',
  0xf4: 'DELEGATECALL',
  0xfd: 'REVERT',
};

export function disassembleEvm(hexCode: string): OpcodeInstruction[] {
  const clean = strip0x(hexCode);
  const instructions: OpcodeInstruction[] = [];
  let byteIndex = 0;

  while (byteIndex * 2 < clean.length) {
    const byteHex = clean.slice(byteIndex * 2, byteIndex * 2 + 2);
    const op = parseInt(byteHex, 16);
    const offsetHex = '0x' + byteIndex.toString(16).padStart(4, '0');

    if (op >= 0x60 && op <= 0x7f) {
      const pushBytes = op - 0x5f;
      const operandHex = clean.slice((byteIndex + 1) * 2, (byteIndex + 1 + pushBytes) * 2);
      instructions.push({
        offset: byteIndex,
        offsetHex,
        opcode: byteHex,
        mnemonic: `PUSH${pushBytes}`,
        operand: '0x' + operandHex,
      });
      byteIndex += 1 + pushBytes;
      continue;
    }

    instructions.push({
      offset: byteIndex,
      offsetHex,
      opcode: byteHex,
      mnemonic: OPCODE_NAMES[op] ?? `OP_${byteHex.toUpperCase()}`,
    });
    byteIndex += 1;
  }

  return instructions;
}

export function predictDeterministicAddresses(params: {
  deployerAddress: string;
  nonce: number;
  saltHex: string;
  initCode: string;
}): { createAddress: string | null; create2Address: string | null; normalizedSalt: string } {
  const validDeployer = validateAddress(params.deployerAddress);
  let normalizedSalt = '0x' + '0'.repeat(64);

  const cleanSalt = strip0x(params.saltHex.trim());
  if (/^[0-9a-fA-F]{1,64}$/.test(cleanSalt)) {
    normalizedSalt = zeroPadValue('0x' + cleanSalt, 32);
  }

  if (!validDeployer.valid) {
    return { createAddress: null, create2Address: null, normalizedSalt };
  }

  const createAddress = getCreateAddress({
    from: validDeployer.checksummed,
    nonce: Math.max(0, Math.floor(params.nonce)),
  });

  const create2Address = getCreate2Address(
    validDeployer.checksummed,
    normalizedSalt,
    keccak256(params.initCode)
  );

  return { createAddress, create2Address, normalizedSalt };
}
