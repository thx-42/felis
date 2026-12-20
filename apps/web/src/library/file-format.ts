export function documentDate(value: string, language: string): string {
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dayOnly ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  const format = new Intl.DateTimeFormat(
    language,
    dayOnly
      ? { dateStyle: "medium", timeZone: "UTC" }
      : { dateStyle: "medium" },
  );
  return format.format(date);
}

/** The type the agent gave the file, or its media type before it read it. */
export function documentMeta(
  doc: { type: string | null; mediaType: string; date: string },
  language: string,
): string {
  return `${doc.type ?? doc.mediaType} · ${documentDate(doc.date, language)}`;
}
