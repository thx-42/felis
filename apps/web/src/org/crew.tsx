import type { SidebarMember } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { WithFaces } from "../shell/with-faces.tsx";
import { CrewFace } from "./agent-face.tsx";

/** « Caramel, Tofu et Pixel ». */
export const listed = (names: readonly string[]) =>
  new Intl.ListFormat(currentLocale(), { type: "conjunction" }).format(names);

type Props = {
  /** The chief first. */
  crew: readonly SidebarMember[];
  /** Agents that may join. */
  others: readonly SidebarMember[];
  disabled?: boolean;
  onChief: (memberId: string) => void;
  onAdd: (memberId: string) => void;
  /** `nextId`: who leads from now on, when it is the chief who goes. */
  onRemove: (memberId: string, nextId?: string) => void;
  /** Whether the only one left may go: only while the group is being made. */
  mayEmpty?: boolean;
  onOpen?: (memberId: string) => void;
};

function Strong({
  crew,
  children,
}: Pick<Props, "crew"> & { children?: ReactNode }) {
  return (
    <b className="text-ink">
      <WithFaces members={crew}>{children}</WithFaces>
    </b>
  );
}

/** What the group comes to, in one sentence. */
function Sentence({ crew }: Pick<Props, "crew">) {
  const { t } = useTranslation("rooms");
  const [chief, ...rest] = crew;
  if (!chief) return <p className="m-phr m-cph">{t("team.firstLeads")}</p>;
  return (
    <p className="m-phr m-cph">
      <Trans
        t={t}
        i18nKey={rest.length > 0 ? "team.leads" : "team.alone"}
        values={{
          chief: chief.displayName,
          others: listed(rest.map((one) => one.displayName)),
        }}
        components={{
          b: <Strong crew={crew} />,
          i: <WithFaces members={crew} />,
        }}
      />
    </p>
  );
}

/** Who takes over from the chief: a group is never without one. */
function NextChief({
  crew,
  onPick,
  onKeep,
}: {
  crew: readonly SidebarMember[];
  onPick: (memberId: string) => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [chief, ...rest] = crew;
  const name = chief?.displayName ?? "";
  return (
    <>
      <p className="m-phr m-cph">{t("team.whoNext", { name })}</p>
      <div className="m-crw">
        <div className="m-cwm">
          {rest.map((one) => (
            <CrewFace
              key={one.id}
              member={one}
              onPress={() => onPick(one.id)}
            />
          ))}
        </div>
      </div>
      <button type="button" className="m-bt w-full" onClick={onKeep}>
        {t("team.keep", { name })}
      </button>
    </>
  );
}

/** What may be done with the face pressed. */
function FaceActions({
  member,
  lead,
  last,
  ...props
}: Props & { member: SidebarMember; lead: boolean; last: boolean }) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-flx m-cwb">
      {lead ? null : (
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={props.disabled}
          onClick={() => props.onChief(member.id)}
        >
          {t("team.makeChief")}
        </button>
      )}
      {props.onOpen ? (
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => props.onOpen?.(member.id)}
        >
          {t("team.open")}
        </button>
      ) : null}
      <button
        type="button"
        className="m-bt m-sm"
        disabled={props.disabled || (last && !props.mayEmpty)}
        title={last && !props.mayEmpty ? t("team.needsChief") : undefined}
        onClick={() => props.onRemove(member.id)}
      >
        {t("team.remove")}
      </button>
    </div>
  );
}

/** Who may still join; the first one added to an empty group leads it. */
function Others({ others, disabled, onAdd }: Props) {
  const { t } = useTranslation("rooms");
  if (others.length === 0) return null;
  return (
    <>
      <h3 className="m-sub">{t("team.add")}</h3>
      <div className="m-cwa">
        {others.map((one) => (
          <CrewFace
            key={one.id}
            member={one}
            label={t("team.addName", { name: one.displayName })}
            onPress={() => !disabled && onAdd(one.id)}
          />
        ))}
      </div>
    </>
  );
}

/** A group's agents as faces: name one chief, take one out, add another. */
export function Crew(props: Props) {
  const { t } = useTranslation("rooms");
  const { crew } = props;
  const [picked, setPicked] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const [chief, ...rest] = crew;
  const chosen = crew.find((one) => one.id === picked);
  const press = (id: string) => setPicked(id === picked ? undefined : id);
  const act = (run: () => void) => {
    run();
    setPicked(undefined);
    setLeaving(false);
  };
  if (leaving && chief) {
    return (
      <NextChief
        crew={crew}
        onKeep={() => setLeaving(false)}
        onPick={(id) => act(() => props.onRemove(chief.id, id))}
      />
    );
  }
  return (
    <>
      <Sentence crew={crew} />
      {chief ? (
        <div className="m-crw">
          <CrewFace
            chief
            member={chief}
            label={t("team.chiefName", { name: chief.displayName })}
            on={picked === chief.id}
            onPress={() => press(chief.id)}
          />
          {rest.length > 0 ? (
            <div className="m-cwm">
              {rest.map((one) => (
                <CrewFace
                  key={one.id}
                  member={one}
                  on={picked === one.id}
                  onPress={() => press(one.id)}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {chosen ? (
        <FaceActions
          {...props}
          member={chosen}
          lead={chosen === chief}
          last={crew.length === 1}
          onChief={(id) => act(() => props.onChief(id))}
          onRemove={(id) =>
            id === chief?.id && rest.length > 1
              ? setLeaving(true)
              : act(() => props.onRemove(id))
          }
        />
      ) : crew.length > 1 ? (
        <p className="m-hint2">{t("team.pressFace")}</p>
      ) : null}
      <Others {...props} />
    </>
  );
}
