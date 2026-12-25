import { useState } from "react";

const key = "felis-artifact-versions";

/** Whether the strip of versions shows under an artifact, kept between visits. */
export function useVersionsShown() {
  const [shown, setShown] = useState(
    () => localStorage.getItem(key) !== "hidden",
  );
  const onToggle = () => {
    localStorage.setItem(key, shown ? "hidden" : "shown");
    setShown(!shown);
  };
  return { shown, onToggle };
}
