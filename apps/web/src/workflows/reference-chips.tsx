import type { JSX } from "react";
import type { UpstreamField } from "./upstream.ts";

/** One button per `{{ node.field }}` the fields above a node may use. */
export function ReferenceChips({
  fields,
  onInsert,
}: {
  fields: readonly UpstreamField[];
  onInsert: (reference: string) => void;
}): JSX.Element {
  return (
    <div className="flex flex-wrap gap-[5px]">
      {fields.map(({ node, field }) => (
        <button
          key={`${node}.${field}`}
          type="button"
          className="rounded-sm border border-line bg-bg px-2 py-0.5 text-xs hover:border-accent"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onInsert(`{{ ${node}.${field} }}`)}
        >
          {`${node}.${field}`}
        </button>
      ))}
    </div>
  );
}
