// Resurrection Guys night palette (L0 look dev). Every colour in the web look-dev
// scenes comes from this list; lights use MOON and LANTERN as their tint.
export const PALETTE = {
  VOID:    { hex: '#0b1026', name: 'Night void',   use: 'Sky, fog, deepest shadow' },
  MOON:    { hex: '#9fb4e8', name: 'Moonlight',    use: 'Key light tint, stars, moon disc' },
  LANTERN: { hex: '#f2a144', name: 'Lantern',      use: 'Lantern light tint and flame' },
  TURF:    { hex: '#34452f', name: 'Churchyard turf', use: 'Grass between graves' },
  DIRT:    { hex: '#4b3324', name: 'Grave dirt',   use: 'Dug earth, pit walls, spoil heaps, paths' },
  WOOD:    { hex: '#9a6233', name: 'Coffin wood',  use: 'Coffins, lantern post, cart, wagon' },
  STONE:   { hex: '#8e939b', name: 'Headstone',    use: 'Headstones, church, boundary wall' },
  CLOTH:   { hex: '#dcd2ba', name: 'Shroud linen', use: 'Shrouds, sacks, crew shirts' },
};
export const hex = (k) => parseInt(PALETTE[k].hex.slice(1), 16);
