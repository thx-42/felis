import { type ReactNode, useEffect, useState } from "react";
import { UpdateProgress } from "../updates/update-progress.tsx";
import { CommandPalette } from "./command-palette.tsx";
import { DesktopIntegrationBanner } from "./desktop-integration-banner.tsx";
import { DockerBanner } from "./docker-banner.tsx";
import { SearchProvider } from "./search-window.tsx";
import { commandHeld } from "./shortcut.ts";
import { TabStrip } from "./tab-strip.tsx";
import { TabsProvider } from "./use-tabs.tsx";

function Framed({ children }: { children: ReactNode }) {
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!commandHeld(event) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setSearching((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex h-dvh flex-col bg-bg text-ink">
      <TabStrip />
      <DockerBanner />
      <DesktopIntegrationBanner />
      <div className="flex min-h-0 flex-1 flex-col">
        <SearchProvider open={() => setSearching(true)}>
          {children}
        </SearchProvider>
      </div>
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
    </div>
  );
}

/** The app's frame: tabs and ⌘K, the same before and after the person is known. */
export function DesktopFrame({
  userId,
  children,
}: {
  userId: string | undefined;
  children: ReactNode;
}) {
  return (
    <TabsProvider userId={userId}>
      <Framed>{children}</Framed>
      {userId === undefined ? null : <UpdateProgress />}
    </TabsProvider>
  );
}
