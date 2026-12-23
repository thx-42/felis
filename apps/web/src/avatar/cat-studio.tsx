import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { cn } from "../lib/cn.ts";
import {
  CatFoot,
  CatOrbit,
  type Dress,
  type DressProps,
  useDress,
} from "./cat-dress.tsx";

function Moves({ dress, look }: { dress: Dress; look: string }) {
  const { t } = useTranslation("avatar");
  return (
    <>
      <IconButton
        name="undo"
        label={t("studio.undo")}
        className={look}
        disabled={!dress.canUndo}
        onClick={dress.undo}
      />
      <IconButton
        name="dice"
        label={t("random")}
        className={look}
        onClick={dress.random}
      />
    </>
  );
}

/** Dressing a cat inside a form or a card. */
export function CatStudio(props: DressProps) {
  const { t } = useTranslation("avatar");
  const dress = useDress(props);
  return (
    <section
      className={cn("m-dress", props.appearance.tone === "black" && "m-inky")}
      aria-label={t("studio.title")}
    >
      <div className="m-dressbar">
        <Moves dress={dress} look="m-ig" />
      </div>
      <CatOrbit {...props} dress={dress} />
      <CatFoot appearance={props.appearance} dress={dress} />
    </section>
  );
}

/** Dressing a cat on the whole window, until one keeps it. */
export function CatStudioPage({
  title,
  note,
  dirty,
  saving,
  error,
  onBack,
  onKeep,
  ...props
}: DressProps & {
  title: string;
  note?: ReactNode;
  dirty: boolean;
  saving: boolean;
  error: string | undefined;
  onBack: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation(["avatar", "common"]);
  const dress = useDress(props);
  return (
    <Studio
      hue={props.appearance.hue}
      plain={false}
      className={cn(
        "m-dress m-dresspage",
        props.appearance.tone === "black" && "m-inky",
      )}
      back={
        <button
          type="button"
          className="m-round"
          aria-label={t("studio.back")}
          onClick={onBack}
        >
          <Icon name="back" />
        </button>
      }
      title={title}
      actions={
        <>
          <Moves dress={dress} look="m-bt" />
          <button
            type="button"
            className="m-bt m-go"
            disabled={!dirty || saving}
            onClick={onKeep}
          >
            {t("studio.keep")}
          </button>
        </>
      }
      foot={<CatFoot appearance={props.appearance} dress={dress} />}
    >
      {error === undefined ? (
        note ? (
          <p className="m-dressnote">{note}</p>
        ) : null
      ) : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <CatOrbit {...props} dress={dress} />
    </Studio>
  );
}
