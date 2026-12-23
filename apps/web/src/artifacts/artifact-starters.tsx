import { type BoardFormat, boardFormats } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";

const ideas = ["tracker", "landing", "dashboard", "quiz"] as const;
const formats = ["desktop", "phone", "page", "square"] as const;

const ideaIcons = {
  tracker: "M4 6h10M4 12h7M4 18h10M18 5v14M15 16l3 3 3-3",
  landing: "M4 5h16v14H4zM4 9h16M8 13h8M10 16h4",
  dashboard: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  quiz: "M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.5h.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z",
} as const;

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

/** Ideas of apps: one goes into the field, to finish before sending. */
export function AppIdeas({ onIdea }: { onIdea: (text: string) => void }) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-gridf">
      {ideas.map((idea) => (
        <button
          key={idea}
          type="button"
          onClick={() => onIdea(t(`create.ideas.${idea}.text`))}
          className="m-tile"
        >
          <span className="m-pv" style={skin({ h: hueFor(idea) })}>
            <Dither />
            <Icon path={ideaIcons[idea]} />
          </span>
          <span className="m-tt">
            {t(`create.ideas.${idea}.title`)}
            <small>{t(`create.ideas.${idea}.hint`)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Empty designs, by the shape of their board: the editor opens at once. */
export function BlankBoards({
  disabled,
  onFormat,
}: {
  disabled: boolean;
  onFormat: (format: BoardFormat, title: string) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-gridf">
      {formats.map((format) => {
        const { w, h } = boardFormats[format];
        const scale = 30 / Math.max(w, h);
        return (
          <button
            key={format}
            type="button"
            disabled={disabled}
            onClick={() => onFormat(format, t(`create.untitled.${format}`))}
            className="m-tile"
          >
            <span className="m-pv" style={skin({ h: hueFor(format) })}>
              <Dither />
              <span
                className="relative rounded-[4px] border-[1.5px] border-current bg-bg/70"
                style={{ width: w * scale, height: h * scale }}
                aria-hidden="true"
              />
            </span>
            <span className="m-tt">
              {t(`create.formats.${format}`)}
              <small>{t("create.blank", { w, h })}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
