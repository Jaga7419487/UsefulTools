import type { TwosComplementField } from './types';

const MIN_BIT_WIDTH = 2;
const MAX_BIT_WIDTH = 256;

function compactDigits(text: string): string {
  return text.trim().replace(/[ _]/g, '');
}

function assertBitWidth(bitWidth: number): void {
  if (!Number.isInteger(bitWidth) || bitWidth < MIN_BIT_WIDTH || bitWidth > MAX_BIT_WIDTH) {
    throw new Error(`Bit width must be between ${MIN_BIT_WIDTH} and ${MAX_BIT_WIDTH}.`);
  }
}

export function getSignedRange(bitWidth: number): { min: bigint; max: bigint } {
  assertBitWidth(bitWidth);
  const limit = 1n << BigInt(bitWidth - 1);
  return { min: -limit, max: limit - 1n };
}

export function getUnsignedValue(value: bigint, bitWidth: number): bigint {
  assertBitWidth(bitWidth);
  const modulus = 1n << BigInt(bitWidth);
  return value < 0n ? modulus + value : value;
}

export function wrapSignedValue(value: bigint, bitWidth: number): bigint {
  assertBitWidth(bitWidth);
  const modulus = 1n << BigInt(bitWidth);
  const signBit = modulus >> 1n;
  const raw = ((value % modulus) + modulus) % modulus;
  return raw >= signBit ? raw - modulus : raw;
}

function parseDecimal(text: string, label: string): bigint {
  const value = compactDigits(text);
  if (!/^[+-]?\d+$/.test(value)) {
    throw new Error(`Enter a valid ${label} decimal integer.`);
  }
  return BigInt(value);
}

function parseRaw(text: string, field: 'hex' | 'bin'): bigint {
  let value = compactDigits(text);
  const prefix = field === 'hex' ? /^0x/i : /^0b/i;
  value = value.replace(prefix, '');
  const validDigits = field === 'hex' ? /^[0-9a-f]+$/i : /^[01]+$/;

  if (!validDigits.test(value)) {
    throw new Error(`Enter a valid ${field === 'hex' ? 'hexadecimal' : 'binary'} bit pattern.`);
  }

  return BigInt(`${field === 'hex' ? '0x' : '0b'}${value}`);
}

export function parseTwosComplement(
  text: string,
  field: TwosComplementField,
  bitWidth: number,
): bigint | null {
  assertBitWidth(bitWidth);
  if (text.trim() === '') return null;

  const { min, max } = getSignedRange(bitWidth);
  const maxUnsigned = (1n << BigInt(bitWidth)) - 1n;

  if (field === 'signed') {
    const value = parseDecimal(text, 'signed');
    if (value < min || value > max) {
      throw new Error(`Signed ${bitWidth}-bit range is ${min} to ${max}.`);
    }
    return value;
  }

  const raw = field === 'unsigned' ? parseDecimal(text, 'unsigned') : parseRaw(text, field);
  if (raw < 0n || raw > maxUnsigned) {
    throw new Error(`Value must fit in ${bitWidth} bits (0 to ${maxUnsigned}).`);
  }

  const signBit = 1n << BigInt(bitWidth - 1);
  const modulus = 1n << BigInt(bitWidth);
  return raw >= signBit ? raw - modulus : raw;
}

export function formatTwosComplement(
  value: bigint,
  field: TwosComplementField,
  bitWidth: number,
): string {
  if (field === 'signed') return value.toString();

  const raw = getUnsignedValue(value, bitWidth);
  if (field === 'unsigned') return raw.toString();
  if (field === 'hex') {
    return raw.toString(16).toUpperCase().padStart(Math.ceil(bitWidth / 4), '0');
  }
  return raw.toString(2).padStart(bitWidth, '0');
}
