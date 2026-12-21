// One drawing per unit per era, shared by the globe tokens and the interface so a unit looks the
// same everywhere. Each drawing is a list of flat layers on a 64 x 64 grid, painted in order.
import type { EraId } from '../shared/eras.ts';

/** w white, g grey, y gold, o wood (filled and outlined) · k solid ink · l ink line · s white line with an ink casing */
type Paint = 'w' | 'g' | 'y' | 'o' | 'k' | 'l' | 's';
export type Layer = [Paint, string];
export type Domain = 'land' | 'sea' | 'air';

export const INK = '#16202b';
const FILL: Partial<Record<Paint, string>> = { w: '#ffffff', g: '#b9c7d1', y: '#fad266', o: '#d39b58', k: INK };

const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const wheel = (x: number, y: number, r: number): Layer[] => [
  ['o', dot(x, y, r)], ['l', `M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`], ['k', dot(x, y, 2.4)],
];
const tyre = (x: number, y: number, r: number): Layer[] => [['k', dot(x, y, r)], ['g', dot(x, y, r * 0.42)]];
const WAVES: Layer = ['s', 'M10 53q5.5-5 11 0t11 0 11 0 11 0'];
/** A horse's head and neck facing right; `mane` colours the mane. */
const horse = (mane: Paint = 'g'): Layer[] => [
  [mane, 'M29 10C16 15 11 32 13 54h9c-2-16 1-26 9-33z'],
  ['w', 'M20 54C18 39 21 29 29 22l-1-12 9 7c8 2 13 9 18 19l-5 7-9-2c-5-1-6 2-4 6l4 7z'],
  ['k', dot(38, 27, 2.2)], ['k', dot(50, 36.5, 1.4)],
];

const ART: Record<EraId, Record<string, Layer[]>> = {
  classical: {
    // crested helmet with cheek guards
    legion: [
      ['y', 'M12 34C10 14 24 6 38 8c10 1 16 8 17 17l-8-2C42 15 28 14 20 34z'],
      ['w', 'M17 38c-1-14 6-22 17-22s17 8 17 20l-10 1-1 5 5 4-6 10-9-5-1-12H17z'],
      ['l', 'M17 38h16'], ['k', 'M37 33h9v4h-9z'],
    ],
    // oared galley with a ram, an eye and one square sail
    trireme: [
      ['l', 'M31 10v28'], ['w', 'M20 13h23q3 9 0 18H20q3-9 0-18z'], ['l', 'M21 22h23'],
      ['o', 'M8 30q1 8 6 8h34l8-4-2 7 4 3-8 1q-3 5-8 5H20Q9 49 8 30z'],
      ['k', dot(45, 42, 2)], ['s', 'M20 46l-4 10M27 46l-4 10M34 46l-4 10M41 46l-4 10'],
    ],
    // horse with a round bronze shield
    cavalry: [...horse('o'), ['y', dot(26, 45, 12)], ['l', dot(26, 45, 6.5)], ['k', dot(26, 45, 2.6)]],
    // wheeled catapult
    siege: [
      ['s', 'M20 42L43 15'], ['g', dot(46, 13, 6)], ['o', 'M28 42l5-20h5l3 20z'],
      ['o', box(9, 40, 46, 7)], ...wheel(18, 50, 7), ...wheel(46, 50, 7),
    ],
  },
  medieval: {
    // great helm with a cross-shaped sight
    legion: [
      ['w', 'M16 16q16-9 32 0l2 29q-8 11-18 11T14 45z'], ['y', 'M29 11h6v12h13v6H35v26h-6V29H16v-6h13z'],
      ['k', 'M18 24.2h9v3.6h-9zM37 24.2h9v3.6h-9z'], ['k', dot(22, 40, 1.5)], ['k', dot(22, 46, 1.5)], ['k', dot(42, 40, 1.5)], ['k', dot(42, 46, 1.5)],
    ],
    // cog: round hull, castle at the stern, one big sail
    fleet: [
      ['l', 'M33 6v34'], ['w', 'M19 11h28q5 11 0 22H19q5-11 0-22z'], ['y', 'M31 11h5v8h12l.6 5H36v9h-5v-9H21.6l.4-5h9z'],
      ['o', 'M8 31h9v7h30l8-5q-1 17-11 17H20Q9 50 8 31z'], ['l', 'M12 43h40'], WAVES,
    ],
    // armoured horse with a couched lance
    knights: [
      ...horse('y'), ['g', 'M28 21l9-4c8 2 13 9 18 19l-5 7-7-2c1-8-5-15-15-20z'], ['k', dot(38.5, 27, 2.2)],
      ['l', 'M46 28l-6 10'], ['s', 'M8 44L58 14'], ['w', 'M60 9l-3 10-6-5z'],
    ],
    // drawn longbow
    longbow: [
      ['l', 'M24 8L14 32l10 24'], ['s', 'M10 32h40'], ['o', 'M22 6c26 6 26 46 0 52l1-6c17-6 17-34 0-40z'],
      ['w', 'M58 32l-11-7v14z'], ['w', 'M8 26l8 6-8 6z'],
    ],
    // long throwing arm, counterweight and sling
    trebuchet: [
      ['s', 'M12 32L50 10'], ['l', 'M50 10q8 4 6 14'], ['g', dot(56, 27, 4.5)], ['g', 'M7 29l10-4 5 12-11 5z'],
      ['o', 'M29 19h6l13 32h-7L32 28 22 51h-7z'], ['l', 'M22 41h20'], ['o', box(8, 49, 48, 6)],
    ],
  },
  gunpowder: {
    // broad hat with a plume over a long face
    musketeers: [
      ['w', 'M20 32h24v11q-3 13-12 13T20 43z'], ['k', dot(27, 39, 1.8)], ['k', dot(37, 39, 1.8)],
      ['k', 'M24 45q4-4 8 0 4-4 8 0-4 4-8 1-4 3-8-1zM30 49h4l-2 7z'],
      ['g', 'M6 31q10-6 13-4 1-14 13-14t13 14q4-3 13 4-12 7-26 7T6 31z'], ['y', 'M19 25q13 6 26 0v5q-13 5-26 0z'],
      ['w', 'M40 24C38 12 46 4 58 6c-1 4-4 6-7 7 1 5-4 11-11 11z'],
    ],
    // three masts and a high stern
    galleon: [
      ['l', 'M20 12v28M33 6v34M46 13v27'], ['w', 'M13 16h12q3 7 0 15H13q3-8 0-15z'], ['w', 'M25 9h15q4 11 0 22H25q4-11 0-22z'], ['w', 'M40 17h12q3 6 0 14H40q3-7 0-14z'],
      ['y', 'M33 3l9 2.5L33 8z'], ['o', 'M6 27h9l2 8h29l12-4q-3 19-13 19H18Q8 50 6 27z'],
      ['k', dot(23, 42, 2)], ['k', dot(32, 42, 2)], ['k', dot(41, 42, 2)], WAVES,
    ],
    // horse with a wheel-lock pistol
    cavalry: [...horse('k'), ['o', 'M26 60l3-14 7-1 3 5-5 2-2 9z'], ['g', 'M30 43l29-3 1 7-27 4z'], ['k', 'M37 38l5-3 1 6-5 1z']],
    // bronze cannon on a field carriage
    cannon: [
      ['o', 'M8 50l20-15 8 6-20 14z'], ['y', 'M14 30a4 4 0 0 1 5-5l3 1 33-10 3 10-32 12q-9 3-12-8z'], ['l', 'M50 17l3 11M29 24l3 12'],
      ...wheel(34, 44, 11),
    ],
  },
  napoleonic: {
    // shako with a tall plume
    line: [
      ['w', 'M20 36h24v8q-2 12-12 12T20 44z'], ['k', dot(27, 43, 1.8)], ['k', dot(37, 43, 1.8)], ['l', 'M28 50h8'],
      ['y', 'M28 12q-2-9 4-10 6 1 4 10z'], ['g', 'M15 13h34l-4 22H19z'], ['k', 'M18 33h28l3 6q-17-5-34 0z'],
      ['y', 'M32 17l6 5-3 7h-6l-3-7z'],
    ],
    // two gun decks and stacked sails
    shipline: [
      ['l', 'M19 8v32M33 5v35M47 9v31'],
      ['w', 'M13 10h12v9H13zM12 20h14v11H12zM27 7h12v10H27zM26 18h14v13H26zM41 11h11v8H41zM40 20h13v11H40z'],
      ['w', 'M6 33h52q-2 18-10 18H16Q7 51 6 33z'], ['k', 'M7.5 37h49l-1 4h-47zM10 44.5h44l-2 4H12z'],
      ['y', 'M14 37.5h3v3h-3zM22 37.5h3v3h-3zM30 37.5h3v3h-3zM38 37.5h3v3h-3zM46 37.5h3v3h-3z'], WAVES,
    ],
    // horse with a curved sabre
    hussars: [...horse('y'), ['w', 'M34 54C48 50 57 40 59 24c5 16-6 32-22 36z'], ['y', 'M30 50l9 11-4 2-9-10z']],
    // light gun under a horseshoe
    horseart: [
      ['y', 'M17 30C12 16 20 6 32 6s20 10 15 24h-7c5-10 0-17-8-17s-13 7-8 17z'], ['k', dot(18.5, 20, 1.5)], ['k', dot(45.5, 20, 1.5)], ['k', dot(32, 9.7, 1.5)],
      ['o', 'M8 54l18-10 5 5-17 9z'], ['g', 'M18 37l36-7 2 7-34 9z'], ...wheel(33, 48, 8.5),
    ],
  },
  industrial: {
    // kepi with crossed rifles behind
    riflemen: [
      ['s', 'M8 56L54 14M56 56L10 14'], ['w', 'M20 32h24v9q-2 13-12 13T20 41z'], ['k', dot(27, 38, 1.8)], ['k', dot(37, 38, 1.8)],
      ['k', 'M25 45q7-5 14 0-2 5-7 5t-7-5z'], ['g', 'M19 27l3-15q12-5 22-1l1 16z'], ['y', 'M19 23h26v5H19z'], ['k', 'M18 28h28l6 6q-9-3-17-3t-17 1z'],
    ],
    // sloping iron casemate, funnel and ram bow
    ironclad: [
      ['g', 'M34 7h8v17h-8z'], ['w', 'M42 5q10-4 14 2-4 6-12 3z'], ['l', 'M20 13v11'], ['y', 'M20 11h-9v7h9z'],
      ['g', 'M14 23h33l8 17H6z'], ['l', 'M12 29h38M9 35h43'], ['k', 'M17 30.5h5v4h-5zM28 30.5h5v4h-5zM39 30.5h5v4h-5z'],
      ['w', 'M4 40h53l4 4-6 5H10z'], WAVES,
    ],
    // horse with a swallow-tailed guidon
    cavalry: [['s', 'M14 6v52'], ['y', 'M16 7h26l-6 7 6 7H16z'], ...horse('o').map(([p, d]): Layer => [p, d])],
    // long rifled barrel with a banded breech, shell beside it
    rifledart: [
      ['o', 'M6 52l22-14 6 6-21 12z'], ['g', 'M18 28l37-15 3 7-36 17z'], ['k', 'M16 27l11-5 5 11-11 5q-6-5-5-11z'],
      ...wheel(35, 44, 10), ['y', 'M50 56V43q0-6 4-9 4 3 4 9v13z'], ['l', 'M50 50h8'],
    ],
  },
  ww1: {
    // shallow brimmed helmet and gas mask
    infantry: [
      ['g', 'M19 30h26v12q-3 9-7 9H26q-5 0-7-9z'], ['w', dot(26, 36, 5)], ['w', dot(38, 36, 5)], ['w', 'M27 46h10v11H27z'], ['l', 'M27 51h10'],
      ['w', 'M17 25q1-15 15-15t15 15q10 1 13 6-28 5-56 0 3-5 13-6z'],
    ],
    // big-gun battleship with a tripod mast
    dreadnought: [
      ['l', 'M30 6v22M30 14l-7 14M30 14l7 14'], ['w', box(25, 9, 10, 6)], ['g', box(38, 17, 6, 12)], ['g', box(17, 19, 5, 10)],
      ['s', 'M50 27l10-3M12 27L3 24'], ['w', box(20, 26, 26, 8)], ['g', box(45, 27, 9, 7)], ['g', box(9, 27, 9, 7)],
      ['w', 'M2 34h60l-6 15H9z'], ['l', 'M6 41h53'], WAVES,
    ],
    // steep howitzer behind a gun shield
    artillery: [
      ['o', 'M4 54l24-13 5 6-22 11z'], ['g', 'M26 38L50 8l7 6-23 30z'], ['l', 'M46 13l7 6'], ['w', 'M30 20l6-3 8 26-7 3z'], ...wheel(33, 46, 10),
    ],
    // surfaced U-boat with a deck gun and a net cutter
    uboat: [
      ['l', 'M33 8v14M29 10h4'], ['g', 'M25 22h15l2 12H23z'], ['s', 'M46 29l9-4'], ['g', box(44, 29, 5, 6)], ['l', 'M58 35l-6-5M58 35l-18-12M6 35l17-12'],
      ['w', 'M3 35h58q-2 13-14 13H16Q6 48 3 35z'], ['k', dot(18, 41, 1.6)], ['k', dot(25, 41, 1.6)], ['k', dot(32, 41, 1.6)], ['k', dot(39, 41, 1.6)], WAVES,
    ],
    // two stacked wings, struts and a propeller, seen head on
    biplane: [
      ['l', 'M15 20v21M23 20v21M41 20v21M49 20v21M25 41l-4 12M39 41l4 12'], ['w', box(5, 14, 54, 7)], ['w', box(9, 37, 46, 7)],
      ['g', dot(32, 31, 10)], ['s', 'M32 14v34'], ['k', dot(32, 31, 3)], ...tyre(20, 54, 4.5), ...tyre(44, 54, 4.5),
    ],
    // rhomboid hull with tracks all the way round
    tank: [
      ['g', 'M4 38L17 17h31l12 13-9 20H13z'], ['l', 'M11 38l10-15h24l8 9-6 12H16z'], ['w', 'M22 27h18v14H22z'], ['s', 'M38 34h18'], ['k', dot(35, 34, 3)],
      ['k', dot(13, 44, 1.6)], ['k', dot(23, 47, 1.6)], ['k', dot(33, 47, 1.6)], ['k', dot(43, 47, 1.6)],
    ],
  },
  ww2: {
    // deep round helmet with a chin strap
    infantry: [
      ['w', 'M19 32h26v9q-3 14-13 14T19 41z'], ['k', dot(26, 40, 1.8)], ['k', dot(38, 40, 1.8)], ['l', 'M19 34l7 17h12l7-17M28 47h8'],
      ['g', 'M12 33q0-24 20-24t20 24q-20-6-40 0z'], ['w', 'M32 15l2 4.5 5 .5-3.7 3.2 1.1 4.8-4.4-2.6-4.4 2.6 1.1-4.8L25 20l5-.5z'],
    ],
    // low fast hull with a raked bow and two gun mounts
    destroyer: [
      ['l', 'M27 7v19M21 10h12M23 15h8'], ['g', 'M34 17h8l2 11h-9z'], ['w', 'M20 21h11v9H18z'], ['g', 'M46 25h7v6h-7zM9 26h7v6H9z'], ['s', 'M52 27l8-3M10 28l-7-2'],
      ['w', 'M4 32h40l17-3-9 19H9z'], ['k', 'M43 37h3v7h-3zM36 37h3v7h-3z'], WAVES,
    ],
    // turreted medium tank
    armour: [
      ['s', 'M36 22h24'], ['w', 'M18 28l4-12h15l5 12z'], ['l', 'M25 16v-4h7v4'], ['w', 'M6 36l8-9h36l8 9z'],
      ['g', 'M10 35h44a8 8 0 0 1 0 17H10a8 8 0 0 1 0-17z'], ['k', dot(14, 43.5, 3.4)], ['k', dot(26, 43.5, 3.4)], ['k', dot(38, 43.5, 3.4)], ['k', dot(50, 43.5, 3.4)],
    ],
    // long gun with a muzzle brake and split trails
    artillery: [
      ['o', 'M3 52l27-12 5 7-30 11z'], ['g', 'M16 29l38-13 2.5 7-37 14z'], ['k', 'M50 13l9-3 4 11-9 3z'], ['w', 'M27 12l9-2 6 32-11 2z'], ...tyre(36, 47, 10.5),
    ],
    // straight-winged propeller aircraft with bombs, from above
    bomber: [
      ['w', 'M28 16h8l1 9 24 6v8l-24-1-2 12 9 4v5H20v-5l9-4-2-12-24 1v-8l24-6z'], ['g', 'M29 22h6v9h-6z'],
      ['y', 'M14 30h5v11l-2.5 3L14 41zM45 30h5v11l-2.5 3L45 41z'], ['s', 'M21 13h22'], ['k', dot(32, 13, 3)],
    ],
    // flat deck, island and an aircraft taking off
    carrier: [
      ['w', 'M46 5l3 6 9 3-10 2-6 3 1-5-6-3 7-1z'], ['l', 'M27 10v8'], ['g', 'M20 17h13v12H20z'], ['k', 'M22 20h9v3h-9z'],
      ['g', 'M3 28h58v6H3z'], ['w', 'M5 34h54l-8 15H12z'], ['l', 'M9 31h6M19 31h6M29 31h6M39 31h6M49 31h6'], WAVES,
    ],
    // submerged hull under the waterline, periscope up
    submarine: [
      ['s', 'M10 16q5.5-5 11 0t11 0 11 0 11 0'], ['l', 'M33 28V8h6'], ['g', 'M25 26h15v10H25z'],
      ['w', 'M8 42q8-10 28-10 18 0 24 10-6 10-24 10-20 0-28-10z'], ['g', 'M12 42L4 32v20z'], ['k', dot(48, 41, 2)], ['k', dot(40, 41, 2)], ['k', dot(32, 41, 2)],
    ],
  },
  coldwar: {
    // wheeled infantry carrier with a small autocannon
    mech: [
      ['s', 'M34 18h22'], ['g', 'M22 14h15l3 9H20z'], ['w', 'M5 38l7-15h32l15 10v12H5z'], ['l', 'M44 23l-4 11h19'], ['k', 'M14 27h6v5h-6zM24 27h6v5h-6z'],
      ...tyre(14, 47, 6), ...tyre(29, 47, 6), ...tyre(48, 47, 6),
    ],
    // angular warship launching a missile
    frigate: [
      ['w', 'M47 4l5 9v13h-10V13z'], ['y', 'M43 26h8l-4 8z'], ['l', 'M24 6v14M18 10h12'], ['g', 'M14 32l4-13h13l5 13z'], ['k', 'M20 22h9v4h-9z'],
      ['w', 'M3 32h47l11-3-9 20H9z'], ['k', 'M12 38h12v4H12z'], WAVES,
    ],
    // side view with the main rotor
    heli: [
      ['l', 'M32 20v-8M22 51h26M28 45v6M42 45v6'], ['s', 'M8 12h48'], ['w', 'M20 32L6 27l-2-9h5l4 7 13-2q4-4 12-4 16 1 18 16 0 10-12 10H32q-9 0-12-13z'],
      ['g', 'M41 24q11 2 12 12H41z'], ['s', 'M4 14v12'],
    ],
    // swept delta wing, from above
    jet: [
      ['w', 'M32 3l5 17 22 24v5l-20-4 1 7 5 5v3H19v-3l5-5 1-7-20 4v-5l22-24z'], ['g', 'M32 12l3 13h-6z'], ['l', 'M27 34v14M37 34v14'], ['y', 'M28 56h8l-4 7z'],
    ],
    // beret, balaclava and night-vision goggles
    specops: [
      ['g', 'M19 26h26v17q-3 13-13 13T19 43z'], ['w', 'M16 29h32v11H16z'], ['k', dot(25, 34.5, 4.2)], ['k', dot(39, 34.5, 4.2)], ['w', dot(26.3, 33.2, 1.3)], ['w', dot(40.3, 33.2, 1.3)],
      ['w', 'M17 27q-6-7 2-12 12-8 27-1 14 6 10 12-4 4-12 1z'], ['y', dot(26, 19, 3.5)],
    ],
  },
};

/** The free-city garrison: a small stone keep. */
export const GARRISON: Layer[] = [['g', 'M15 55V20h-3V9h9v5h6V9h10v5h6V9h9v11h-3v35z'], ['l', 'M15 24h34'], ['k', 'M27 55V42q5-6 10 0v13zM22 29h4v6h-4zM38 29h4v6h-4z']];

export const artFor = (era: EraId, id: string): Layer[] => ART[era]?.[id] ?? ART.medieval[id] ?? ART.medieval.legion;
export const hasArt = (era: EraId, id: string) => !!ART[era]?.[id];

/** The counter under a unit: square on land, round at sea, six-sided in the air. */
export const CHIP: Record<Domain, string> = {
  land: 'M11 4h42a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7H11a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7z',
  sea: 'M3 32a29 29 0 1 0 58 0a29 29 0 1 0-58 0z',
  air: 'M18 5h28a5 5 0 0 1 4 2.5L62 29a6 6 0 0 1 0 6L50 56.5a5 5 0 0 1-4 2.5H18a5 5 0 0 1-4-2.5L2 35a6 6 0 0 1 0-6L14 7.5A5 5 0 0 1 18 5z',
};
export const domainOf = (u: { base: 'legion' | 'fleet'; air?: boolean }): Domain => (u.air ? 'air' : u.base === 'fleet' ? 'sea' : 'land');

/** SVG attributes of a layer. A white line is two strokes: its ink casing, then the line. */
export function strokesOf([paint]: Layer): { fill: string; stroke: string; width: number }[] {
  if (paint === 's') return [{ fill: 'none', stroke: INK, width: 7.5 }, { fill: 'none', stroke: '#ffffff', width: 3.2 }];
  if (paint === 'l') return [{ fill: 'none', stroke: INK, width: 2.4 }];
  if (paint === 'k') return [{ fill: INK, stroke: 'none', width: 0 }];
  return [{ fill: FILL[paint]!, stroke: INK, width: 2.6 }];
}

/** Paints a drawing onto a canvas whose units are the 64 x 64 grid. */
export function paintArt(x: CanvasRenderingContext2D, art: Layer[]) {
  x.lineJoin = 'round'; x.lineCap = 'round';
  for (const layer of art) {
    const path = new Path2D(layer[1]);
    for (const s of strokesOf(layer)) {
      if (s.fill !== 'none') { x.fillStyle = s.fill; x.fill(path); }
      if (s.width) { x.strokeStyle = s.stroke; x.lineWidth = s.width; x.stroke(path); }
    }
  }
}
