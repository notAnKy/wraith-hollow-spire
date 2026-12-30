// The races. Each gate is [x, y, z]: metres, y up, streets every 44 m on the lines x or z = 22 + 44k.
// medals: seconds for gold, silver, bronze. Change a route and raise its `v`: old times and ghosts
// were set on another road, so they're dropped.

export const ROUTES = [
  {
    id: 'first',
    name: 'FIRST FLIGHT',
    about: 'Off the Spire, down the avenue, one easy turn',
    v: 1,
    start: [0, 227, 4.5],
    gates: [[16, 160, 40], [22, 56, 116], [22, 52, 180], [22, 54, 240], [22, 52, 286], [84, 52, 286], [146, 50, 286], [210, 48, 286]],
    medals: [18, 23, 35],
  },
  {
    id: 'corners',
    name: 'NEON CORNERS',
    about: 'Four tight corners round the old town',
    v: 1,
    start: [-35.4, 111.4, -44.5],
    gates: [[-22, 74, -16], [-22, 64, 22], [-22, 58, 66], [-66, 54, 66], [-110, 50, 66], [-110, 48, 132], [-110, 46, 198], [-44, 48, 198], [22, 46, 198], [22, 52, 132], [22, 56, 66], [22, 60, 0]],
    medals: [30, 40, 62],
  },
  {
    id: 'moonfall',
    name: 'MOONFALL',
    about: 'Low, high, and out through the bridge',
    v: 1,
    start: [4.8, 227, 0],
    gates: [[22, 120, -50], [22, 42, -110], [66, 44, -110], [110, 46, -110], [110, 26, -176], [110, 42, -242], [66, 42, -242], [22, 42, -242], [22, 46, -286], [22, 46, -330], [66, 46, -330], [110, 44, -330], [110, 46, -400], [110, 49.5, -495]],
    medals: [42, 54, 80],
  },
]
