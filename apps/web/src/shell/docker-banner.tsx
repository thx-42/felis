import { dockerStatusSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";

/** How many answers in a row must say so: the machine takes a moment to connect at launch. */
const confirmations = 2;

function useDockerMissing(): boolean {
  const misses = useRef(0);
  const [missing, setMissing] = useState(false);
  useQuery({
    queryKey: ["docker-status"],
    queryFn: async () => {
      const { available } = await api(
        "/api/instance/docker",
        dockerStatusSchema,
      );
      misses.current = available ? 0 : misses.current + 1;
      setMissing(misses.current >= confirmations);
      return available;
    },
    refetchInterval: 15_000,
  });
  return missing;
}

/** A band over the page while Docker is absent or stopped: some features need it. */
export function DockerBanner() {
  const { t } = useTranslation("shell");
  if (!useDockerMissing()) return null;
  return (
    <p
      role="status"
      className="border-b border-line bg-raised px-[13px] py-2 text-sm text-ink-2"
    >
      <span aria-hidden="true">⚠ </span>
      {t("dockerMissing")}
    </p>
  );
}
