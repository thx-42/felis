/** A header tinted by its workspace: the colour fades out in dither (D-146). Set --ws on it
 *  or on an ancestor. */
export const wovenClass = "ws-tint";

/** A group's title in a sidebar. */
export const sideHeadingClass = "eyebrow px-2.5";

/** A cell of a sidebar's space grid: compact on a computer, full touch height on a phone. */
export const sideLinkClass =
  "flex h-[34px] min-w-0 items-center gap-1.5 rounded-sm px-1.5 text-[13px] font-medium text-ink-2 no-underline hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent aria-[current=page]:bg-hover aria-[current=page]:text-ink max-md:h-[var(--touch)]";
