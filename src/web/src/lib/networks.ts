// networks.ts is in both src/web/src/lib and src/server/src, byte for byte; networks.test.ts compares them.

import { isIP, SocketAddress } from "node:net";

export const RULE_ACTIONS = ["allow", "deny"] as const;

export type RuleAction = (typeof RULE_ACTIONS)[number];

export function parseRuleAction(value: string): RuleAction | null {
  return (RULE_ACTIONS as readonly string[]).includes(value) ? (value as RuleAction) : null;
}

// An address is a network with every bit in its prefix.
export type Network = { bits: 32 | 128; prefix: number; value: bigint };

export type NetworkRule = { network: Network; action: RuleAction };

const MAPPED_BITS = 96;
const MAPPED = BigInt(0xffff);

function valueOf4(text: string): bigint {
  return text.split(".").reduce((value, part) => (value << BigInt(8)) | BigInt(part), BigInt(0));
}

function valueOf6(text: string): bigint {
  const hex = text.replace(/[0-9.]+$/, (tail) => {
    if (!tail.includes(".")) {
      return tail;
    }
    const value = valueOf4(tail);
    return `${(value >> BigInt(16)).toString(16)}:${(value & MAPPED).toString(16)}`;
  });
  const [head, tail] = hex.split("::").map((part) => part.split(":").filter(Boolean));
  const parts = tail === undefined ? head : [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
  return parts.reduce((value, part) => (value << BigInt(16)) | BigInt(`0x${part}`), BigInt(0));
}

function text4(value: bigint): string {
  return [24, 16, 8, 0].map((shift) => (value >> BigInt(shift)) & BigInt(255)).join(".");
}

function text6(value: bigint): string {
  const parts = Array.from({ length: 8 }, (_, i) => ((value >> BigInt(112 - i * 16)) & MAPPED).toString(16));
  return new SocketAddress({ address: parts.join(":"), family: "ipv6" }).address;
}

function masked(bits: 32 | 128, prefix: number, value: bigint): Network {
  const host = BigInt(bits - prefix);
  return { bits, prefix, value: (value >> host) << host };
}

// An IPv4-mapped IPv6 address is the IPv4 address, and a link-local zone (%eth0) is dropped.
export function parseAddress(text: string): Network | null {
  const kind = isIP(text);
  if (kind === 0) {
    return null;
  }
  if (kind === 4) {
    return { bits: 32, prefix: 32, value: valueOf4(text) };
  }
  const value = valueOf6(text.split("%")[0]);
  return value >> BigInt(32) === MAPPED
    ? { bits: 32, prefix: 32, value: value & BigInt(0xffffffff) }
    : { bits: 128, prefix: 128, value };
}

// Bits after the prefix are cleared: 203.0.113.7/24 is 203.0.113.0/24.
export function parseNetwork(input: string): Network | null {
  const [base, prefixText, extra] = input.trim().split("/");
  const address = base.includes("%") ? null : parseAddress(base);
  if (address === null || extra !== undefined) {
    return null;
  }
  if (prefixText === undefined) {
    return address;
  }
  if (!/^[0-9]{1,3}$/.test(prefixText)) {
    return null;
  }
  const mapped = address.bits === 32 && base.includes(":");
  const prefix = Number(prefixText) - (mapped ? MAPPED_BITS : 0);
  return prefix < 0 || prefix > address.bits ? null : masked(address.bits, prefix, address.value);
}

// The one form of a network in the database and on the page.
export function networkText({ bits, prefix, value }: Network): string {
  const address = bits === 32 ? text4(value) : text6(value);
  return prefix === bits ? address : `${address}/${prefix}`;
}

export function addressText(address: string): string | null {
  const parsed = parseAddress(address);
  return parsed && networkText(parsed);
}

export function contains(network: Network, address: Network): boolean {
  const host = BigInt(network.bits - network.prefix);
  return network.bits === address.bits && network.prefix <= address.prefix && network.value >> host === address.value >> host;
}

export function parseRules(rows: { network: string; action: RuleAction }[]): NetworkRule[] {
  return rows
    .flatMap(({ network, action }) => {
      const parsed = parseNetwork(network);
      return parsed ? [{ network: parsed, action }] : [];
    })
    .sort((a, b) => b.network.prefix - a.network.prefix);
}

// The most specific network that has the address wins. The rules come from parseRules(), longest prefix first.
export function actionFor(rules: NetworkRule[], address: string): RuleAction | null {
  const parsed = rules.length === 0 ? null : parseAddress(address);
  return (parsed && rules.find((rule) => contains(rule.network, parsed))?.action) ?? null;
}
