// Categorical palette (validated for colour-vision deficiency, assigned in fixed
// order). Each light step has its own dark-mode step; category colours are stored
// as the light hex and mapped at render time.
export const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const DARK_MAP = Object.fromEntries(PALETTE.map((c, i) => [c, DARK[i]]));

// Legacy colours from the first Ledger, mapped onto the nearest new slot.
const LEGACY = { '#6B4C9A': PALETTE[6], '#3F7A5E': PALETTE[5], '#B8853A': PALETTE[3], '#2E6E8E': PALETTE[0], '#8A4B6B': PALETTE[4], '#4C6B3F': PALETTE[2], '#8A5A2E': PALETTE[1], '#4A5C8A': PALETTE[0], '#63708A': '#8a8f99' };
export const migrateColor = (c) => LEGACY[c] || c;

let dark = false;
export const setDarkPalette = (v) => { dark = v; };
export const shade = (c) => (dark ? DARK_MAP[c] || c : c);
export const nextPaletteColor = (used) => PALETTE.find((c) => !used.includes(c)) || PALETTE[used.length % PALETTE.length];
