import type { NumberBase } from './types';

const RADIX: Record<NumberBase, number> = {
  dec: 10,
  hex: 16,
  oct: 8,
  bin: 2,
};

const DIGITS: Record<NumberBase, RegExp> = {
  dec: /^[0-9]+$/,
  hex: /^[0-9a-f]+$/i,
  oct: /^[0-7]+$/,
  bin: /^[01]+$/,
};

const PREFIX: Partial<Record<NumberBase, RegExp>> = {
  hex: /^0x/i,
  oct: /^0o/i,
  bin: /^0b/i,
};

export function parseBase(text: string, base: NumberBase): bigint | null {
  let value = text.trim();
  if (value === '') return null;

  value = value.replace(PREFIX[base] ?? /$^/, '');
  if (value === '' || !DIGITS[base].test(value)) {
    throw new Error(`Enter a valid non-negative base-${RADIX[base]} integer.`);
  }

  if (base === 'dec') return BigInt(value);
  const prefix = base === 'hex' ? '0x' : base === 'oct' ? '0o' : '0b';
  return BigInt(`${prefix}${value}`);
}

export function formatBase(value: bigint, base: NumberBase): string {
  const formatted = value.toString(RADIX[base]);
  return base === 'hex' ? formatted.toUpperCase() : formatted;
}
