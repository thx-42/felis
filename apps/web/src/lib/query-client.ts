import { QueryClient } from "@tanstack/react-query";

/** The app's only cache; the router reads it too, outside of any component. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});
