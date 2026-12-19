import type { useReadAloud } from "./use-read-aloud.ts";

/** The speaker on a reply: reads it with the chosen reader, or stops (D-197, D-200). */
export function SpeakButton({
  aloud,
  className,
}: {
  aloud: NonNullable<ReturnType<typeof useReadAloud>>;
  className: string;
}) {
  return (
    <button
      type="button"
      aria-label={aloud.label}
      title={aloud.label}
      aria-pressed={aloud.reading}
      className={className}
      onClick={aloud.toggle}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 5 6 9H3v6h3l5 4z" />
        {aloud.reading ? (
          <path d="M16 9v6M20 9v6" />
        ) : (
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        )}
      </svg>
    </button>
  );
}
