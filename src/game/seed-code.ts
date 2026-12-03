/*
 * Exact upstream DungeonSeed code conversion.
 * Source: core/.../utils/DungeonSeed.java at pinned 57a4e06.
 * Codes are 9 uppercase A-Z letters (optionally formatted @@@-@@@-@@@) = base-26.
 */
export const TOTAL_SEEDS = 5429503678976n

const CODE_LENGTH = 9

export function seedFromCode(input: string): string | null {
  let code = input.trim()
  if (code.length === 11 && code[3] === '-' && code[7] === '-') code = code.toUpperCase()
  code = code.replace(/[-\s]/g, '').toUpperCase()
  if (code.length !== CODE_LENGTH || !/^[A-Z]{9}$/.test(code)) return null
  let result = 0n
  for (let index = 0; index < code.length; index++) {
    result += BigInt(code.charCodeAt(index) - 65) * (26n ** BigInt(CODE_LENGTH - 1 - index))
  }
  return result.toString(10)
}

export function seedToCode(seed: string | bigint): string | null {
  let value: bigint
  try {
    value = typeof seed === 'bigint' ? seed : BigInt(seed)
  } catch {
    return null
  }
  if (value < 0n || value >= TOTAL_SEEDS) return null
  const chars: string[] = []
  for (let index = 0; index < CODE_LENGTH; index++) {
    chars.push(String.fromCharCode(65 + Number(value % 26n)))
    value /= 26n
  }
  const code = chars.reverse().join('')
  return `${code.slice(0, 3)}-${code.slice(3, 6)}-${code.slice(6)}`
}

/** Decimal seed or upstream code; returns canonical decimal or null. */
export function parseDungeonSeed(input: string): string | null {
  const text = input.trim()
  if (/^-?(0|[1-9][0-9]*)$/.test(text)) {
    try {
      const value = BigInt(text)
      if (value < -(2n ** 63n) || value > 2n ** 63n - 1n) return null
      return value.toString(10)
    } catch {
      return null
    }
  }
  const code = seedFromCode(text)
  return code ?? seedFromText(text)
}

/** Upstream `DungeonSeed.convertFromText` fallback: Java long string hash. */
export function seedFromText(input: string): string | null {
  if (input.length === 0) return null
  let total = 0n
  for (let index = 0; index < input.length; index++) {
    total = BigInt.asIntN(64, total * 31n + BigInt(input.charCodeAt(index)))
  }
  if (total < 0n) total += 9223372036854775807n
  return (total % TOTAL_SEEDS).toString(10)
}
