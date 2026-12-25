import {
  type CreateWorkspace,
  localeFlags,
  localeNames,
  locales,
  type Workspace,
  workspaceSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { lookOf, startingChoice } from "../app-views/face-choice.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { uploadWorkspacePhoto } from "../settings/upload-avatar.ts";
import { Select } from "../ui/select.tsx";
import { FacePicker } from "./face-picker.tsx";
import { buildWorkspaceBody, detectedTimeZone, timeZones } from "./form.ts";

const zones = timeZones();

const fieldClass = "m-field";

function WorkspaceOptions({
  locale,
  timezone,
  onLocale,
  onTimezone,
}: {
  locale: string;
  timezone: string;
  onLocale: (value: string) => void;
  onTimezone: (value: string) => void;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <div className="grid gap-x-[13px] gap-y-[13px] sm:grid-cols-2">
      <div className={fieldClass}>
        <span className="m-lb">{t("workspace.localeLabel")}</span>
        <Select
          label={t("workspace.localeLabel")}
          value={locale}
          options={locales.map((option) => ({
            id: option,
            label: `${localeFlags[option]} ${localeNames[option]}`,
          }))}
          onChange={onLocale}
        />
      </div>
      <div className={fieldClass}>
        <span className="m-lb">{t("workspace.timezoneLabel")}</span>
        <Select
          label={t("workspace.timezoneLabel")}
          value={timezone}
          options={zones.map((zone) => ({ id: zone, label: zone }))}
          onChange={onTimezone}
        />
      </div>
    </div>
  );
}

/** The body of a workspace creation, without the first-run option. */
export type WorkspaceDraft = Omit<CreateWorkspace, "takeSpaceProviders">;

type WorkspaceFormOptions = {
  takeSpaceProviders?: boolean;
  initialName?: string;
  /** How the workspace is created; the default posts to /api/workspaces. */
  create?: (body: WorkspaceDraft) => Promise<Workspace>;
};

/** What is typed for a new workspace, and its creation. */
export function useWorkspaceForm(
  onCreated: (workspace: Workspace) => unknown,
  options: WorkspaceFormOptions = {},
) {
  const [name, setName] = useState(options.initialName ?? "");
  const [locale, setLocale] = useState<string>(currentLocale);
  const [timezone, setTimezone] = useState(detectedTimeZone);
  const [face, setFace] = useState(() => startingChoice());
  const queryClient = useQueryClient();
  // A photo that fails to upload is retried on the workspace already created.
  const created = useRef<Workspace>(undefined);
  const mutation = useMutation({
    mutationFn: async () => {
      if (created.current === undefined) {
        const { icon, cat, color } = lookOf(face);
        const body = buildWorkspaceBody({
          name,
          icon,
          ...(cat && { cat }),
          locale,
          timezone,
          color,
        });
        created.current =
          options.create === undefined
            ? await api("/api/workspaces", workspaceSchema, {
                body: {
                  ...body,
                  ...(options.takeSpaceProviders === undefined
                    ? {}
                    : { takeSpaceProviders: options.takeSpaceProviders }),
                },
              })
            : await options.create(body);
      }
      const workspace = created.current;
      if (face.kind === "image" && face.photo !== undefined) {
        const { file, area } = face.photo;
        await uploadWorkspacePhoto(workspace.id, file, area);
      }
      return workspace;
    },
    onSuccess: async (workspace) => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      return onCreated(workspace);
    },
  });
  return {
    name,
    setName,
    locale,
    setLocale,
    timezone,
    setTimezone,
    face,
    setFace,
    mutation,
  };
}

export function WorkspaceFields({
  form,
}: {
  form: ReturnType<typeof useWorkspaceForm>;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <div className="flex flex-col gap-[13px]">
      <div className="flex items-end gap-[13px]">
        <FacePicker name={form.name} face={form.face} onChange={form.setFace} />
        <label htmlFor="workspace-name" className={cn(fieldClass, "flex-1")}>
          <span className="m-lb">{t("workspace.nameLabel")}</span>
          <input
            id="workspace-name"
            value={form.name}
            onChange={(event) => form.setName(event.target.value)}
            maxLength={64}
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: the workspace form opens on its name.
            autoFocus
            className="m-fld"
          />
        </label>
      </div>
      <WorkspaceOptions
        locale={form.locale}
        timezone={form.timezone}
        onLocale={form.setLocale}
        onTimezone={form.setTimezone}
      />
    </div>
  );
}
