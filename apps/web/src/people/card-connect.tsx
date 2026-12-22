import {
  type ConnectCard,
  connectCardSchema,
  hasRight,
  type PersonCardDetail,
  type PersonCode,
  personCodeSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { api } from "../lib/api.ts";
import { PersonCodeDialog } from "../manage/add-person-dialog.tsx";
import { RoleDot } from "../manage/parts.tsx";
import { usePeople } from "../manage/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";

function useConnectCard(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ConnectCard) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/people-cards/${encodeURIComponent(cardId)}/connect`,
        personCodeSchema,
        { method: "POST", body: connectCardSchema.parse(body) },
      ),
    onSuccess: () =>
      Promise.all(
        [
          ["sidebar", workspaceId],
          ["roles", workspaceId],
          ["people-cards", workspaceId],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

/** A person not yet a member: the role they get before their code. */
function RoleDialog({
  workspaceId,
  card,
  onCode,
  onClose,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  onCode: (code: PersonCode) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  const { t: tp } = useTranslation("people");
  const roles = usePeople(workspaceId)?.book.roles ?? [];
  const [roleId, setRoleId] = useState("");
  const connect = useConnectCard(workspaceId, card.id);
  return (
    <FormDialog
      title={tp("connect.title", { name: card.name })}
      submitLabel={t("addPerson.continue")}
      canSubmit
      state={connect}
      onSubmit={() =>
        connect.mutate(
          { roleId: roleId === "" ? null : roleId },
          { onSuccess: onCode },
        )
      }
      onClose={onClose}
    >
      <div className="field">
        <span className="label">{t("addPerson.role")}</span>
        <Select
          label={t("addPerson.role")}
          value={roleId}
          options={[
            { id: "", label: t("addPerson.noRole") },
            ...roles.map((role) => ({
              id: role.id,
              label: role.name,
              icon: <RoleDot color={role.color} />,
            })),
          ]}
          onChange={setRoleId}
        />
      </div>
      <p className="t3 text-sm">{tp("connect.hint")}</p>
    </FormDialog>
  );
}

/**
 * « Connect to an agent » on a person's card: the code they send from a
 * messaging app. Only for those who manage the workspace.
 */
export function ConnectCardButton({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const { t } = useTranslation("people");
  const people = usePeople(workspaceId);
  const [step, setStep] = useState<"role" | PersonCode | null>(null);
  const connect = useConnectCard(workspaceId, card.id);
  const member = people?.members.find((one) => one.id === card.memberId);
  const eligible =
    card.kind === "person" || (card.kind === "member" && member?.noAccount);
  if (!people || !eligible) return null;
  if (!hasRight(people.book, people.self, "workspace")) return null;
  const start = () =>
    card.kind === "person"
      ? setStep("role")
      : connect.mutate({ roleId: null }, { onSuccess: setStep });
  return (
    <>
      <Button variant="secondary" disabled={connect.isPending} onClick={start}>
        {t("connect.button")}
      </Button>
      {connect.error ? (
        <p role="alert" className="w-full text-sm text-danger">
          {errorText(connect.error)}
        </p>
      ) : null}
      {step === "role" ? (
        <RoleDialog
          workspaceId={workspaceId}
          card={card}
          onCode={setStep}
          onClose={() => setStep(null)}
        />
      ) : null}
      {step !== null && step !== "role" ? (
        <PersonCodeDialog
          name={card.name}
          code={step}
          onClose={() => setStep(null)}
        />
      ) : null}
    </>
  );
}
