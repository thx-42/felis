import { cn } from "../lib/cn.ts";
import { Face } from "./face.tsx";
import type { Pickable } from "./pickable.ts";

type Props = {
  legend: string;
  hideLegend?: boolean;
  options: readonly Pickable[];
  picked: readonly string[];
  onToggle: (id: string, on: boolean) => void;
  disabled?: boolean;
  /** What a screen reader hears for a box, when the name is not enough. */
  boxLabel?: (one: Pickable) => string;
};

/** Ticks any number of members: tiles side by side, as wide as there is room. */
export function AgentChecks(props: Props) {
  const { options, picked, onToggle, boxLabel } = props;
  return (
    <fieldset className="min-w-0">
      <legend className={cn("label mb-[5px]", props.hideLegend && "sr-only")}>
        {props.legend}
      </legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2">
        {options.map((one) => {
          const off = props.disabled === true || one.disabled === true;
          return (
            <label
              key={one.id}
              className={cn(
                "flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-line px-2 py-[5px] hover:bg-hover has-[:checked]:bg-hover has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                off && "cursor-default opacity-60 hover:bg-transparent",
              )}
            >
              <Face one={one} />
              <input
                type="checkbox"
                className="size-4 flex-none accent-accent"
                checked={picked.includes(one.id)}
                disabled={off}
                {...(boxLabel && { "aria-label": boxLabel(one) })}
                onChange={(event) => onToggle(one.id, event.target.checked)}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
