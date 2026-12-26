import { type DocumentSummary, documentCategory } from "@felis/shared";

/** How far back a file's own date goes. */
export const dateRanges = ["month", "quarter", "year", "older"] as const;
export type DateRange = (typeof dateRanges)[number];

export type FileFilters = {
  person: string | null;
  type: string | null;
  date: DateRange | null;
  addedBy: string | null;
};

export const noFilters: FileFilters = {
  person: null,
  type: null,
  date: null,
  addedBy: null,
};

export type FilterOption = { value: string; count: number };

const dayMs = 86_400_000;
const rangeDays: Record<Exclude<DateRange, "older">, number> = {
  month: 31,
  quarter: 92,
  year: 366,
};

function inRange(date: string, range: DateRange, now: Date): boolean {
  const time = new Date(`${date.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(time)) return range === "older";
  const age = (now.getTime() - time) / dayMs;
  return range === "older" ? age > rangeDays.year : age <= rangeDays[range];
}

/** The files every chosen filter keeps. */
export function filterDocuments(
  documents: readonly DocumentSummary[],
  filters: FileFilters,
  now = new Date(),
): DocumentSummary[] {
  return documents.filter(
    (doc) =>
      (filters.person === null ||
        doc.people.some((one) => one.name === filters.person)) &&
      (filters.type === null || documentCategory(doc.type) === filters.type) &&
      (filters.addedBy === null || doc.addedBy === filters.addedBy) &&
      (filters.date === null || inRange(doc.date, filters.date, now)),
  );
}

function counted(values: readonly string[]): FilterOption[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** What each filter can pick from these files under the other active filters. */
export function filterOptions(
  documents: readonly DocumentSummary[],
  filters: FileFilters,
  now = new Date(),
) {
  const forFacet = (facet: keyof FileFilters) =>
    filterDocuments(documents, { ...filters, [facet]: null }, now);
  const dates = forFacet("date");
  return {
    person: counted(
      forFacet("person").flatMap((doc) => [
        ...new Set(doc.people.map((one) => one.name)),
      ]),
    ),
    type: counted(forFacet("type").map((doc) => documentCategory(doc.type))),
    date: dateRanges.map((range) => ({
      value: range,
      count: dates.filter((doc) => inRange(doc.date, range, now)).length,
    })),
    addedBy: counted(
      forFacet("addedBy").flatMap((doc) => (doc.addedBy ? [doc.addedBy] : [])),
    ),
  };
}

export function hasFilters(filters: FileFilters): boolean {
  return Object.values(filters).some((value) => value !== null);
}

/** A file's name on screen: its readable title, else its own file name. */
export function titleOf(doc: Pick<DocumentSummary, "title" | "name">): string {
  return doc.title ?? doc.name;
}
