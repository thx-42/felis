import { cn } from "../lib/cn.ts";

/** Six boxes showing the digits typed in the input laid over them. */
export function CodeCells({ code }: { code: string }) {
  const digits = code.replace(/\s/g, "").slice(0, 6);
  return (
    <div aria-hidden="true" className="flex justify-center gap-[8px]">
      {Array.from({ length: 6 }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: six fixed cells
          key={index}
          className={cn(
            "num grid h-[56px] w-[46px] place-items-center rounded-md border border-line-2 bg-bg text-2xl",
            index === Math.min(digits.length, 5) &&
              "group-focus-within:border-accent",
          )}
        >
          {digits[index] ?? ""}
        </span>
      ))}
    </div>
  );
}
