import { Logo } from "./brand-logo.tsx";
import { modelIcons } from "./model-icons.ts";
import { modelFamily, prettyModel } from "./model-name.ts";

/** Its provider's logo, at the text's size. */
export function ModelIcon({ model }: { model: string }) {
  const family = modelFamily(model);
  if (family === undefined) return null;
  const icon = modelIcons[family];
  return <Logo url={icon.url} mono={icon.mono} />;
}

/** A model as people write it, with its logo; the exact id on hover. */
export function ModelLabel({
  model,
  className = "",
}: {
  model: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] ${className}`}
      title={model}
    >
      <ModelIcon model={model} />
      {prettyModel(model)}
    </span>
  );
}
