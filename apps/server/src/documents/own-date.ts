import { dateIn } from "../people/profile-match.ts";
import { fold } from "./fold.ts";

/** What a paper calls the day it was issued or began to count, in the six languages. */
const starts =
  /^(?:(?:date|jour) (?:d |de |du )?(?:emission|edition|delivrance|remise|ouverture (?:de |des )?droits|debut de validite|achat|signature)|ouverture des droits|debut de validite|(?:issue|issuing|purchase|start|signing) date|date of issue|issued on|valid from|entitlement start(?: date)?|fecha de (?:emision|expedicion|inicio de validez|compra|firma|apertura de derechos)|ausstellungsdatum|ausgestellt am|gultig ab|kaufdatum|anspruchsbeginn|発行日|交付日|資格取得日|有効期間開始日|購入日|签发日期|发放日期|开具日期|生效日期|购买日期)$/u;

/**
 * The model often reads « Date d'ouverture des droits » of an insured person's
 * card and still leaves the paper undated: the date is taken from there.
 */
export function ownDate(
  date: string | null,
  data: readonly { key: string; value: string }[],
): string | null {
  if (date) return date;
  const found = data.find((item) => starts.test(fold(item.key)));
  return (found && dateIn(fold(found.value))) ?? null;
}
