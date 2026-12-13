import { type UpdateStep, updatingSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

/**
 * How far an installation is, asked of whoever answers at felis's address: the
 * old version, the page standing in for it, nobody, then the new one.
 */
export function useInstallStep(active: boolean, onBack: () => void) {
  /** felis gave its place to the page that stands in for it. */
  const left = useRef(false);
  const step = useQuery({
    queryKey: ["updates", "step"],
    queryFn: async (): Promise<UpdateStep> => {
      const response = await fetch("/api/health").catch(() => undefined);
      // Nobody answers for an instant before that page, and after it.
      if (response === undefined) return left.current ? "restart" : "backup";
      if (response.ok) {
        // Before it stops and once it is back, felis itself says how it ended.
        onBack();
        return left.current ? "restart" : "backup";
      }
      left.current = true;
      const body = updatingSchema.safeParse(
        await response.json().catch(() => undefined),
      );
      return body.success ? body.data.step : "restart";
    },
    enabled: active,
    refetchInterval: 700,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
  return step.data ?? "backup";
}
