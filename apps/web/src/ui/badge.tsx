import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../lib/cn.ts";

const badgeVariants = cva("inline-flex items-center", {
  variants: {
    variant: {
      neutral:
        "rounded-xs border border-line bg-raised px-[5px] py-0.5 text-xs font-medium text-ink-2",
      agent: "tag-agent",
      human:
        "rounded-xs bg-human-soft px-[5px] py-0.5 text-xs font-medium text-human",
    },
    /** `tag` sits right beside a name, without weighing on it. */
    size: {
      default: "",
      tag: "flex-none",
    },
  },
  defaultVariants: {
    variant: "neutral",
    size: "default",
  },
});

export type BadgeProps = HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  );
}
