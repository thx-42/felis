import { useState } from "react";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";

/** Codes to keep, in fixed-width letters: a click anywhere copies them all. */
export function CopyBlock({
  codes,
  label,
  copied,
}: {
  codes: readonly string[];
  /** What a click does, and what is said once done. */
  label: string;
  copied: string;
}) {
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  async function copy() {
    const result = await copyText(codes.join("\n"));
    setNote(result.ok ? copied : undefined);
    setError(result.ok ? undefined : result.error);
  }
  return (
    <>
      <button
        type="button"
        className={cn("m-copy", codes.length > 1 && "m-many")}
        onClick={() => void copy()}
      >
        <span>
          {codes.map((code) => (
            <code key={code}>{code}</code>
          ))}
        </span>
        <small aria-live="polite">{note ?? label}</small>
      </button>
      {error === undefined ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
    </>
  );
}
