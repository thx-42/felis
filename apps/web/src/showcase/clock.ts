/** The showcase lives on one morning: Saturday 14 March 2026, 08:50 in Paris (07:50 UTC).
 * Time still runs from there, so animations and "5 minutes ago" keep moving. */
const start = Date.UTC(2026, 2, 14, 7, 50, 0);
const origin = Date.now();
const RealDate = Date;

class ShowcaseDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(start + (RealDate.now() - origin));
    else super(...(args as [number]));
  }

  static override now(): number {
    return start + (RealDate.now() - origin);
  }
}

globalThis.Date = ShowcaseDate as DateConstructor;
