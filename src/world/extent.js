// How big Hollow Spire is. Blocks are 44 m; the playable city runs N blocks out from the Spire
// in every direction, and the skyline beyond it to SKY blocks. Everything that lines the streets
// (lamps, traffic, people, signs, fire escapes) reads its reach from here.
export const BLOCK = 44
export const N = 9
export const SKY = 22
export const HALF = N * BLOCK + BLOCK / 2 // 418 m: the outer streets
export const REACH = HALF - 15 // street furniture stops just short of the outer street ends

// The island: the city ends at a stone quay; water all round; the far shores (the skyline boroughs)
// start across the river. The water lies a few metres below the promenade.
export const ISLAND = HALF + 22 // 440 m: the quay edge
export const FAR = 640 // where the far shores begin
export const WATER = -4
