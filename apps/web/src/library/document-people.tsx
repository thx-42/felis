import type { DocumentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { DocumentPeopleDialog } from "./document-people-dialog.tsx";
import type { LibraryScope } from "./queries.ts";

function workspaceOf(scope: LibraryScope): string | undefined {
  if (typeof scope === "string") return scope;
  return scope.kind === "workspace" ? scope.id : undefined;
}

function PeopleChips({
  workspaceId,
  doc,
  onOpen,
}: {
  workspaceId: string | undefined;
  doc: DocumentDetail;
  onOpen: (cardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  if (doc.people.length === 0) {
    return <p className="t3 text-xs">{t("library.files.peopleNone")}</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {doc.people.map((person) =>
        workspaceId === undefined ? (
          <span key={person.cardId} className="chip">
            {person.name}
          </span>
        ) : (
          <button
            key={person.cardId}
            type="button"
            onClick={() => onOpen(person.cardId)}
            className="chip cursor-pointer hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {person.name}
          </button>
        ),
      )}
    </div>
  );
}

/** The document's people and companies, who classified it, and « Modifier ». */
export function DocumentPeople({
  scope,
  doc,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const workspaceId = workspaceOf(scope);
  const openCard = (cardId: string) => {
    if (workspaceId === undefined) return;
    void navigate({
      to: "/w/$workspaceId/people",
      params: { workspaceId },
      search: { card: cardId },
    });
  };
  return (
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow">{t("library.files.people")}</h3>
      <PeopleChips workspaceId={workspaceId} doc={doc} onOpen={openCard} />
      {doc.classifiedBy === null ? null : (
        <p className="t3 text-xs">
          {t("library.files.classifiedBy", { name: doc.classifiedBy })}
        </p>
      )}
      {workspaceId === undefined ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => setEditing(true)}
        >
          {t("library.files.peopleEdit")}
        </Button>
      )}
      {workspaceId !== undefined && editing ? (
        <DocumentPeopleDialog
          workspaceId={workspaceId}
          scope={scope}
          doc={doc}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </section>
  );
}
