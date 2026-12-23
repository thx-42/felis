import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/cn.ts";

/** The keys of the interface (docs/interface.md): one blue key per screen, the others grey or
 *  quiet. */
const buttonVariants = cva(
  "btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "btn-primary",
        accent: "btn-accent",
        secondary: "",
        ghost: "btn-ghost",
        danger: "btn-danger",
      },
      size: {
        md: "max-md:min-h-[var(--touch)]",
        sm: "btn-sm max-md:min-h-[var(--touch)]",
        lg: "btn-lg",
        key: "btn-key",
        icon: "size-[var(--touch)] p-0 md:size-8",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        // A small key sits beside others: grey, unless it says otherwise.
        buttonVariants({
          variant: variant ?? (size === "sm" ? "secondary" : "primary"),
          size,
        }),
        className,
      )}
      {...props}
    />
  );
}
