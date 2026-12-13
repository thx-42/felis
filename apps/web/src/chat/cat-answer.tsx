import { type AgentAppearance, agentAppearanceSchema } from "@felis/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { Button } from "../ui/button.tsx";

/** One dresses the cat oneself instead of taking one of those drawn. */
export function OwnCat({
  seed,
  from,
  onChoose,
}: {
  seed: string;
  from: AgentAppearance;
  onChoose: (appearance: AgentAppearance) => void;
}) {
  const { t } = useTranslation("chat");
  const [appearance, setAppearance] = useState<AgentAppearance>();
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="self-start"
        onClick={() => setAppearance(agentAppearanceSchema.parse(from))}
      >
        {t("question.makeMine")}
      </Button>
      {appearance === undefined
        ? null
        : createPortal(
            // The dialog's form stays out of the composer's.
            <div onSubmit={(event) => event.stopPropagation()}>
              <FormDialog
                large
                title={t("question.studioTitle")}
                submitLabel={t("question.use")}
                state={{ isPending: false, error: null }}
                onSubmit={() => {
                  onChoose(appearance);
                  setAppearance(undefined);
                }}
                onClose={() => setAppearance(undefined)}
              >
                <div className="max-h-[70dvh] overflow-y-auto">
                  <CatStudio
                    seed={seed}
                    kind="agent"
                    appearance={appearance}
                    onChange={setAppearance}
                  />
                </div>
              </FormDialog>
            </div>,
            document.body,
          )}
    </>
  );
}
