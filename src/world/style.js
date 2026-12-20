// Building styles, stored per box.
export const STYLE = { glass: 0, stone: 1, concrete: 2, ground: 3, post: 4, plinth: 5 }

// Which real surface (Poly Haven texture set) a box is built from.
export function surfaceOf(b) {
  const s = b.surfSeed ?? b.seed
  if (b.kind === 'ground') return 'street'
  if (b.kind === 'post') return b.style === STYLE.plinth ? 'plinth' : 'post'
  if (b.kind === 'bridge' || b.kind === 'quay' || b.kind === 'frame') return 'chipped'
  if (b.kind === 'park') return 'park'
  if (b.kind === 'spire') return 'church'
  if (b.kind === 'pillar') return b.style === STYLE.stone ? 'castle' : 'chipped'
  if (b.style === STYLE.glass) return 'metal'
  if (b.style === STYLE.stone) return s < 0.6 ? 'church' : 'castle'
  return s < 0.55 ? 'brick' : 'concrete'
}
