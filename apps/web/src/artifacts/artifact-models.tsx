import type { BoardFormat } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";

/** The six illustrated starts of the mockup: named documents and screens. */
const models = [
  { key: "poster", format: "page", hue: 50 },
  { key: "slides", format: "desktop", hue: 275 },
  { key: "web", format: "desktop", hue: 200 },
  { key: "card", format: "square", hue: 345 },
  { key: "dashboard", format: "desktop", hue: 140 },
  { key: "document", format: "page", hue: 75 },
] as const satisfies readonly {
  key: string;
  format: BoardFormat;
  hue: number;
}[];

function ModelArt({ model }: { model: string }) {
  return (
    <span className={`m-model m-model-${model}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** Six illustrated models; each starts a blank design on its own format. */
export function Models({
  disabled,
  onFormat,
}: {
  disabled: boolean;
  onFormat: (format: BoardFormat, title: string) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-gridf">
      {models.map((model) => (
        <button
          key={model.key}
          type="button"
          disabled={disabled}
          onClick={() =>
            onFormat(model.format, t(`list.models.${model.key}.title`))
          }
          className="m-tile"
        >
          <span className="m-pv" style={skin({ h: model.hue })}>
            <Dither />
            <ModelArt model={model.key} />
          </span>
          <span className="m-tt">
            {t(`list.models.${model.key}.title`)}
            <small>{t(`list.models.${model.key}.hint`)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
