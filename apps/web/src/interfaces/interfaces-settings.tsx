import type { AiSettings } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Segmented, Switch } from "../kit/controls.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { SettingsPane } from "../manage/frame.tsx";
import { useAiSettings, useSaveAiSettings } from "../settings/ai-queries.ts";
import { errorText } from "../settings/errors.ts";

type PartProps = {
  settings: AiSettings;
  disabled: boolean;
  onChange: (patch: Partial<AiSettings>) => void;
};

/** One value among three; what the reader may not change is said, not offered. */
function Pick<K extends string>({
  title,
  text,
  value,
  options,
  disabled,
  onChange,
}: {
  title: string;
  text?: string | undefined;
  value: K;
  options: readonly { id: K; label: string }[];
  disabled: boolean;
  onChange: (value: K) => void;
}) {
  return (
    <Row
      title={title}
      text={text}
      aside={
        disabled ? (
          <span className="m-val">
            {options.find(({ id }) => id === value)?.label}
          </span>
        ) : (
          <Segmented
            label={title}
            value={value}
            options={options}
            onChange={onChange}
          />
        )
      }
    />
  );
}

function Drawn({ settings, disabled, onChange }: PartProps) {
  const { t } = useTranslation("interfaces");
  return (
    <Box title={t("settings.drawn")}>
      <Pick
        title={t("settings.style")}
        value={settings.uiStyle}
        options={(["felis", "compact", "contrast"] as const).map((id) => ({
          id,
          label: t(`settings.styles.${id}`),
        }))}
        disabled={disabled}
        onChange={(uiStyle) => onChange({ uiStyle })}
      />
      {(["checkUi", "freePages"] as const).map((key) => (
        <Row
          key={key}
          title={t(`settings.${key}`)}
          text={t(`settings.${key}Hint`)}
          aside={
            <Switch
              label={t(`settings.${key}`)}
              checked={settings[key]}
              disabled={disabled}
              onChange={(on) => onChange({ [key]: on })}
            />
          }
        />
      ))}
    </Box>
  );
}

function HouseStyle({ settings, disabled, onChange }: PartProps) {
  const { t } = useTranslation("interfaces");
  const [draft, setDraft] = useState(settings.houseStyle);
  return (
    <FieldRow
      title={t("settings.house")}
      text={t("settings.houseHint")}
      htmlFor="house-style"
      tall
    >
      <textarea
        id="house-style"
        className="m-fld"
        rows={4}
        maxLength={2000}
        value={draft}
        disabled={disabled}
        placeholder={t("settings.housePlaceholder")}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft.trim() !== settings.houseStyle)
            onChange({ houseStyle: draft.trim() });
        }}
      />
    </FieldRow>
  );
}

function Rules({ workspaceId, ...props }: PartProps & { workspaceId: string }) {
  const { t } = useTranslation("interfaces");
  const { settings, disabled, onChange } = props;
  return (
    <Box title={t("settings.rules")}>
      <Pick
        title={t("settings.follows")}
        text={t(`settings.followsHint.${settings.designFollows}`)}
        value={settings.designFollows}
        options={(["house", "project", "none"] as const).map((id) => ({
          id,
          label: t(`settings.follow.${id}`),
        }))}
        disabled={disabled}
        onChange={(designFollows) => onChange({ designFollows })}
      />
      {settings.designFollows === "house" ? <HouseStyle {...props} /> : null}
      <Row
        title={t("settings.seeRules")}
        text={t("settings.seeRulesHint")}
        aside={
          <Link
            className="m-bt m-sm no-underline"
            to="/w/$workspaceId/interfaces"
            params={{ workspaceId }}
          >
            {t("settings.open")}
          </Link>
        }
      />
    </Box>
  );
}

function Content({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("common");
  const view = useAiSettings(workspaceId);
  const save = useSaveAiSettings(workspaceId);
  const error = view.error ?? save.error;
  const shown = error ? (
    <p role="alert" className="m-err">
      {errorText(error)}
    </p>
  ) : null;
  if (!view.data) return shown ?? <p className="m-emp">{t("loading")}</p>;
  const { settings, canEdit } = view.data;
  const props = {
    settings,
    disabled: !canEdit || save.isPending,
    onChange: (patch: Partial<AiSettings>) =>
      save.mutate({ ...settings, ...patch }),
  };
  return (
    <>
      {shown}
      <Drawn {...props} />
      <Rules {...props} workspaceId={workspaceId} />
    </>
  );
}

/** « Interfaces des agents »: how what they draw looks, and what is checked before it shows. */
export function InterfacesSettings({
  workspaceId,
  onBack,
}: {
  workspaceId: string;
  onBack: () => void;
}) {
  const { t } = useTranslation("interfaces");
  return (
    <SettingsPane title={t("title")} onBack={onBack}>
      <Content workspaceId={workspaceId} />
    </SettingsPane>
  );
}
