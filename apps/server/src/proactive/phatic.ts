const emojiOnly =
  /^(?:[\p{Extended_Pictographic}\p{Emoji_Component}\s]|\u200d|\ufe0f)+$/u;

const phaticPhrases = new Set([
  // French
  "ok",
  "okay",
  "okk",
  "okey",
  "k",
  "kk",
  "merci",
  "merci beaucoup",
  "merci bien",
  "ok merci",
  "okay merci",
  "super merci",
  "parfait merci",
  "top merci",
  "d accord",
  "daccord",
  "dac",
  "pas de soucis",
  "pas de souci",
  "pas de probleme",
  "aucun souci",
  "aucun probleme",
  "ca marche",
  "ca roule",
  "c est bon",
  "c est note",
  "c est parfait",
  "parfait",
  "super",
  "top",
  "nickel",
  "genial",
  "cool",
  "compris",
  "entendu",
  "note",
  "vu",
  "bien recu",
  "tres bien",
  "impec",
  "impeccable",
  "yes",
  "yep",
  "yup",
  "yeah",
  "oui",
  "ouais",
  "ouaip",
  "non",
  "nan",
  "nope",
  "no",
  // English
  "thanks",
  "thank you",
  "thx",
  "ty",
  "tysm",
  "ok thanks",
  "okay thanks",
  "got it",
  "sounds good",
  "all good",
  "looks good",
  "lgtm",
  "no problem",
  "no worries",
  "np",
  "nw",
  "perfect",
  "great",
  "awesome",
  "nice",
  "sweet",
  "cheers",
  "noted",
  "understood",
  "sure",
  "fine",
  "alright",
  "copy",
  "roger",
  // Spanish & German
  "gracias",
  "vale",
  "de acuerdo",
  "perfecto",
  "genial",
  "sin problema",
  "danke",
  "vielen dank",
  "alles klar",
  "passt",
  "verstanden",
]);

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/['’`]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** True when a short message is pure acknowledgement/pleasantry noise. */
export function isPhaticAcknowledgement(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length > 48) return false;
  if (emojiOnly.test(trimmed)) return true;
  const cleaned = normalize(trimmed);
  if (!cleaned) return true;
  return phaticPhrases.has(cleaned);
}

/** True when an agent message asked something that a short yes/no/ok answers. */
export function askedQuestion(
  msg: { bodyMd: string; card?: unknown; isHuman: boolean } | undefined,
): boolean {
  if (!msg || msg.isHuman) return false;
  if (msg.card && typeof msg.card === "object" && "kind" in msg.card) {
    const kind = (msg.card as { kind?: unknown }).kind;
    if (
      kind === "choices" ||
      kind === "handover" ||
      kind === "profile" ||
      kind === "idle_review"
    ) {
      return true;
    }
  }
  const trimmed = msg.bodyMd.trim().replace(/[*_`~)\]>\s]+$/g, "");
  return trimmed.endsWith("?");
}

export type ThreadMessageLite = {
  id: string;
  bodyMd: string;
  card?: unknown;
  isHuman: boolean;
};

/**
 * True when there are new messages after `summarizedMessageId`, and every
 * single one is phatic noise that does not answer an agent question.
 */
export function onlyPhaticUpdates(
  messages: readonly ThreadMessageLite[],
  summarizedMessageId: string | null,
): boolean {
  const start =
    summarizedMessageId === null
      ? 0
      : messages.findIndex((msg) => msg.id === summarizedMessageId) + 1;
  if (start <= 0 && summarizedMessageId !== null) return false;
  const newer = messages.slice(start);
  if (newer.length === 0) return false;
  for (let i = 0; i < newer.length; i++) {
    const current = newer[i];
    if (!current?.isHuman) return false;
    if (!isPhaticAcknowledgement(current.bodyMd)) return false;
    const prev = start + i > 0 ? messages[start + i - 1] : undefined;
    if (askedQuestion(prev)) return false;
  }
  return true;
}
