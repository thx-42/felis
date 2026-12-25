import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";

/** The picture just chosen, shown before it is sent; the cat while it loads. */
function ChosenPhoto({ file, handle }: { file: File; handle: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url === undefined ? (
    <CatAvatar
      seed={handle.length > 0 ? `@${handle}` : "felis"}
      kind="human"
      size={56}
    />
  ) : (
    <img src={url} alt="" className="size-full object-cover" />
  );
}

/** Optional photo of the new account. */
export function AccountPhoto({
  displayName,
  handle,
  file,
  onFile,
}: {
  displayName: string;
  handle: string;
  file: File | undefined;
  onFile: (file: File | undefined) => void;
}) {
  const { t } = useTranslation("auth");
  const name = displayName.trim();
  return (
    <label
      title={name === "" ? undefined : name}
      className={cn("m-photo-add", file !== undefined && "m-has")}
    >
      {file === undefined ? (
        <Icon name="cam" className="size-5" />
      ) : (
        <ChosenPhoto file={file} handle={handle} />
      )}
      <span className="sr-only">
        {file === undefined ? t("accountPhoto.addPhoto") : file.name}
      </span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(event) => onFile(event.target.files?.[0])}
      />
    </label>
  );
}
