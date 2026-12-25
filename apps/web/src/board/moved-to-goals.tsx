import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/** Says where the card went, for as long as it takes to read it. */
export function MovedToGoals({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("goals");
  useEffect(() => {
    const timer = setTimeout(onClose, 8_000);
    return () => clearTimeout(timer);
  }, [onClose]);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 md:bottom-6 z-20 flex justify-center px-[13px]">
      <div
        role="status"
        className="pop pointer-events-auto flex items-center gap-[13px] py-2 pr-2 pl-[13px] text-sm"
      >
        {t("moved")}
        <Link
          to="/w/$workspaceId/tasks"
          params={{ workspaceId }}
          search={{ view: "goals" }}
          className="m-bt m-sm inline-grid place-items-center"
        >
          {t("see")}
        </Link>
      </div>
    </div>
  );
}
