import { useEffect, useId, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { type CropRect, toCropRect } from "./crop.ts";

/** Lets the user move and zoom the photo inside a square before it is stored. */
export function AvatarCropDialog({
  file,
  onConfirm,
  onCancel,
}: {
  file: File;
  onConfirm: (area: CropRect) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("settings");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [image, setImage] = useState<string>();
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area>();

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImage(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onCancel}
      aria-labelledby={titleId}
      className="m-dbox m-auto w-[min(92vw,420px)] p-[21px]"
    >
      <div className="flex flex-col gap-[13px]">
        <h2 id={titleId} className="h2">
          {t("avatar.cropTitle")}
        </h2>
        <div className="relative h-72 w-full overflow-hidden bg-ink">
          {image === undefined ? null : (
            <Cropper
              image={image}
              crop={crop}
              zoom={zoom}
              aspect={1}
              minZoom={1}
              maxZoom={3}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_cropped, pixels) => setArea(pixels)}
            />
          )}
        </div>
        <label className="flex items-center gap-[13px] text-sm">
          <span className="flex-none">{t("avatar.zoom")}</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            className="w-full accent-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {t("avatar.cancel")}
          </Button>
          <Button
            disabled={area === undefined}
            onClick={() => {
              if (area !== undefined) onConfirm(toCropRect(area));
            }}
          >
            {t("avatar.confirm")}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
