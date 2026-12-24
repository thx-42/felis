import { type CSSProperties, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon, type IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { type AppSize, appSizes, frameFor } from "./app-size.ts";
import { ArtifactFrame } from "./artifact-frame.tsx";
import type { PageProblem } from "./bridge-host.ts";
import { useSize } from "./fullscreen-hooks.ts";
import { InHeader } from "./header-slot.tsx";
import type { Previewable } from "./queries.ts";
import { useAppFullscreen } from "./use-app-fullscreen.ts";

const sizeIcons = {
  fit: "frame",
  desktop: "screen",
  tablet: "tablet",
  phone: "handset",
} as const satisfies Record<AppSize, IconName>;

/** In the artifact's bar, always in sight: the screen to try it on. */
function Sizes({
  size,
  onSize,
}: {
  size: AppSize;
  onSize: (size: AppSize) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <fieldset className="m-set0 m-sgm m-appsizes" aria-label={t("app.size")}>
      {appSizes.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={size === name}
          aria-label={t(`app.${name}`)}
          title={t(`app.${name}`)}
          className={size === name ? "m-on" : undefined}
          onClick={() => onSize(name)}
        >
          <Icon name={sizeIcons[name]} />
        </button>
      ))}
    </fieldset>
  );
}

/** The app, in all the room there is or as on another screen, or full screen. */
export function AppFrame({
  view,
  onProblem,
}: {
  view: Previewable;
  onProblem: (problem: PageProblem) => void;
}) {
  const { t } = useTranslation("artifacts");
  const desktop = useDesktop();
  const [size, setSize] = useState<AppSize>("fit");
  const stage = useRef<HTMLDivElement>(null);
  const app = useRef<HTMLDivElement>(null);
  const { full, enter, leave } = useAppFullscreen(app);
  const frame = frameFor(size, useSize(stage));
  const box: CSSProperties = full
    ? {}
    : { width: frame.w * frame.scale, height: frame.h * frame.scale };
  const inside: CSSProperties =
    full || frame.scale === 1
      ? {}
      : {
          width: frame.w,
          height: frame.h,
          transform: `scale(${frame.scale})`,
        };
  return (
    <>
      <InHeader
        alone={() => null}
        end={
          <button
            type="button"
            className="m-ig"
            aria-label={t("app.full")}
            title={t("app.full")}
            onClick={() => void enter()}
          >
            <Icon name="full" />
          </button>
        }
      >
        {desktop ? <Sizes size={size} onSize={setSize} /> : null}
      </InHeader>
      <div ref={stage} className="m-appstage">
        <div ref={app} className={cn("m-appbox", full && "m-full")} style={box}>
          <div className="m-appin" style={inside}>
            <ArtifactFrame
              key={view.contentUrl}
              src={view.contentUrl}
              slug={view.artifact.slug}
              title={view.artifact.title}
              signedIn
              onProblem={onProblem}
            />
          </div>
          {full ? (
            <button
              type="button"
              className="m-appleave"
              aria-label={t("app.leaveFull")}
              title={t("app.leaveFull")}
              onClick={leave}
            >
              <Icon name="x" />
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
