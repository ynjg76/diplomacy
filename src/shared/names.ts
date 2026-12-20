// Culture IDs are persistent save keys, independent of display names.
import { pick, type Rng } from './rng.ts';

export interface Culture {
  id: string;
  name: string;
  homeland: string;
  feel: string;
  pigment: string; // default nation colour
  nations: string[];
}

export const CULTURES: Culture[] = [
  { id: 'halvardi', name: 'Nordic', homeland: 'North Coast', feel: 'Fjords and shipping hubs', pigment: '#3f5f7d',
    nations: ['Nordland', 'Baltica', 'Westhaven', 'Øresund'] },
  { id: 'ishmerai', name: 'Latin American', homeland: 'Delta Sur', feel: 'River ports and agricultural centres', pigment: '#b38a2e',
    nations: ['Costa Azul', 'Nueva Plata', 'Río Claro', 'Santa Marina'] },
  { id: 'voskan', name: 'Pacific', homeland: 'Pacific Islands', feel: 'Volcanic islands and naval bases', pigment: '#8c3b2b',
    nations: ['Setona', 'Minato', 'Hanseo', 'Nusantara'] },
  { id: 'tarnish', name: 'Alpine', homeland: 'Central Highlands', feel: 'Mountain passes and inland cities', pigment: '#6b5a48',
    nations: ['Alpina', 'Montelac', 'Danubia', 'Valmont'] },
  { id: 'orrin', name: 'Mediterranean', homeland: 'Costa Sud', feel: 'Island ports and busy trade routes', pigment: '#3d7a6e',
    nations: ['Adriatica', 'Riviera', 'Porto Nuovo', 'Costa Bianca'] },
  { id: 'keshi', name: 'Central Asian', homeland: 'Central Steppe', feel: 'Open plains and rail corridors', pigment: '#a0643a',
    nations: ['Altai', 'Aral Republic', 'Zhetysu', 'Caspia'] },
  { id: 'velmoran', name: 'Atlantic', homeland: 'Lake District', feel: 'Woodland cities and freshwater ports', pigment: '#55693a',
    nations: ['Cascadia', 'Lake Union', 'East Bay', 'New Columbia'] },
];
export const cultureById = (id: string) => CULTURES.find((c) => c.id === id)!;

// Regional chat history and unread markers use the original continent strings.
export const channelKeys: Record<string, string> = {
  Pacifica: 'Aurath', Atlantica: 'Hesperon', Meridian: 'Drem', Solana: 'Taliq',
  Oceania: 'Corvel', Altura: 'Iskand', 'Outer Islands': 'the Ninefold Isles',
};

export function loreLine(r: Rng, terrain: string, holding: boolean) {
  const t: Record<string, string[]> = {
    deep: ['A deep-sea observatory monitors the currents.', 'Sailors keep their voices low over this water.', 'The swell never quite settles.', 'Wrecks lie thick on the floor below.'],
    shallows: ['Pilots charge double to cross the bars.', 'Fishing fleets crowd these waters in spring.', 'At low tide you can see the old causeway.', 'Lighthouses mark every shoal.'],
    mountains: ['Snow sits on the passes nine months a year.', 'The old roads are cut into the cliff face.', 'Only goats and smugglers know every path.'],
    hills: ['Terraced vineyards climb every slope.', 'Radio towers line the ridge.', 'Sheep outnumber people ten to one.'],
    forest: ['The trees here are older than any kingdom.', 'Charcoal burners live deep in the wood.', 'Roads vanish under the canopy.'],
    jungle: ['Rain falls every afternoon without fail.', 'Ruined temples hide under the vines.'],
    desert: ['Solar farms stretch along the highway.', 'Glass-sand dunes sing in the wind.'],
    steppe: ['Grass to the horizon, and horses on it.', 'A freight railway crosses the grasslands.'],
    tundra: ['Reindeer herders follow the thaw north.', 'The ground stays frozen a hand below the moss.'],
    marsh: ['Stilt villages stand above the reeds.', 'Eel-trappers know the only dry paths.'],
    plains: ['Barley fields run to the river.', 'Regional trains link the market towns.', 'Windmills turn along every ridge.'],
  };
  const line = pick(r, t[terrain] || t.plains);
  return holding ? `${line} ${pick(r, ['The city has a regional supply depot.', 'The local rail terminal supplies one unit.', 'Warehouses here supply one unit.'])}` : line;
}
