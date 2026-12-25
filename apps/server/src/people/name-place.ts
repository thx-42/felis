import { fold } from "../documents/fold.ts";
import type { Field } from "./identity-stats.ts";
import { profileOf } from "./profile-match.ts";

/** French departments, in the order of their numbers: 01 to 95, 20 for Corsica. */
const departments =
  `Ain|Aisne|Allier|Alpes-de-Haute-Provence|Hautes-Alpes|Alpes-Maritimes|Ardèche|Ardennes|Ariège|Aube|Aude|Aveyron|Bouches-du-Rhône|Calvados|Cantal|Charente|Charente-Maritime|Cher|Corrèze|Corse|Côte-d'Or|Côtes-d'Armor|Creuse|Dordogne|Doubs|Drôme|Eure|Eure-et-Loir|Finistère|Gard|Haute-Garonne|Gers|Gironde|Hérault|Ille-et-Vilaine|Indre|Indre-et-Loire|Isère|Jura|Landes|Loir-et-Cher|Loire|Haute-Loire|Loire-Atlantique|Loiret|Lot|Lot-et-Garonne|Lozère|Maine-et-Loire|Manche|Marne|Haute-Marne|Mayenne|Meurthe-et-Moselle|Meuse|Morbihan|Moselle|Nièvre|Nord|Oise|Orne|Pas-de-Calais|Puy-de-Dôme|Pyrénées-Atlantiques|Hautes-Pyrénées|Pyrénées-Orientales|Bas-Rhin|Haut-Rhin|Rhône|Haute-Saône|Saône-et-Loire|Sarthe|Savoie|Haute-Savoie|Paris|Seine-Maritime|Seine-et-Marne|Yvelines|Deux-Sèvres|Somme|Tarn|Tarn-et-Garonne|Var|Vaucluse|Vendée|Vienne|Haute-Vienne|Vosges|Yonne|Territoire de Belfort|Essonne|Hauts-de-Seine|Seine-Saint-Denis|Val-de-Marne|Val-d'Oise`.split(
    "|",
  );

/** The town a folded address ends with, and its postcode. */
export function townOf(
  address: string,
): { postcode: string; town: string } | undefined {
  const found = /(?:^|\s)(\d{5})\s+(\D+)$/u.exec(address);
  return found?.[1] && found[2]
    ? { postcode: found[1], town: found[2].trim() }
    : undefined;
}

/**
 * « 69100 Villeurbanne » or « Lyon », written alone, says where, not another
 * address than « 6 rue des Lilas, 69100 Villeurbanne ».
 */
export function isTownOf(short: string, long: string): boolean {
  const there = townOf(long);
  if (!there) return false;
  const here = townOf(short);
  return here
    ? here.postcode === there.postcode && short.startsWith(here.postcode)
    : short === there.town;
}

/** Every word that only says where these addresses are: the town, the department. */
export function placeWords(facts: readonly Field[]): Set<string> {
  const profile = profileOf(facts);
  const places = [...(profile.get("city") ?? [])];
  for (const address of profile.get("address") ?? []) {
    const found = townOf(address);
    if (!found) continue;
    const department = departments[Number(found.postcode.slice(0, 2)) - 1];
    places.push(found.town, fold(department ?? ""));
  }
  return new Set(places.flatMap((place) => place.split(" ")).filter(Boolean));
}
