// Resurrection Guys night palette (L0 look dev). Every colour in the web look-dev
// scenes comes from this list; lights use MOON and LANTERN as their tint.
export const PALETTE = {
  VOID:    { hex: '#0b1026', name: 'Night void',   use: 'Sky, fog, deepest shadow' },
  MOON:    { hex: '#9fb4e8', name: 'Moonlight',    use: 'Key light tint, stars, moon disc' },
  LANTERN: { hex: '#f2a144', name: 'Lantern',      use: 'Lantern light tint and flame' },
  TURF:    { hex: '#34452f', name: 'Churchyard turf', use: 'Grass between graves' },
  DIRT:    { hex: '#4b3324', name: 'Grave dirt',   use: 'Dug earth, pit walls, spoil heaps, paths' },
  WOOD:    { hex: '#83502c', name: 'Coffin wood',  use: 'Coffins, lantern post, cart, wagon' },
  STONE:   { hex: '#a3a8b0', name: 'Headstone',    use: 'Headstones, church, boundary wall' },
  CLOTH:   { hex: '#e2d9c2', name: 'Shroud linen', use: 'Shrouds, sacks, crew shirts' },
  // The one accent (#115): only the ghost uses it, for its pale body and faint cold glow.
  GHOST:   { hex: '#c4ece0', name: 'Ghost glow',   use: 'Accent: the ghost\'s pale veil and its faint cold glow (nothing else)', accent: true },
};
// Materials that must read apart in value: DIRT, WOOD, STONE, CLOTH (dark → light).
export const MATERIALS = ['DIRT', 'WOOD', 'STONE', 'CLOTH'];
export const hex = (k) => parseInt(PALETTE[k].hex.slice(1), 16);
