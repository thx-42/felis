import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { type FelisMobile, felisMobile } from "../push/felis-mobile.ts";
import {
  currentSubscription,
  disablePush,
  enablePush,
  pushSupported,
} from "../push/push-device.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { GroupHead } from "./kit.tsx";

const bellIcon = "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4";

function currentPermission(): NotificationPermission {
  return typeof Notification === "undefined"
    ? "denied"
    : Notification.permission;
}

function usePushToggle() {
  const [subscribed, setSubscribed] = useState<boolean>();
  const [pending, setPending] = useState(false);
  const [permission, setPermission] =
    useState<NotificationPermission>(currentPermission);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let mounted = true;
    currentSubscription()
      .then((subscription) => {
        if (mounted) setSubscribed(subscription !== null);
      })
      .catch((failure: unknown) => {
        if (!mounted) return;
        setSubscribed(false);
        setError(errorText(failure));
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function toggle(): Promise<void> {
    setPending(true);
    setError(undefined);
    try {
      if (subscribed === true) await disablePush();
      else await enablePush();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      const subscription = await currentSubscription().catch(
        (failure: unknown) => {
          setError(errorText(failure));
          return null;
        },
      );
      setSubscribed(subscription !== null);
      setPermission(currentPermission());
      setPending(false);
    }
  }

  return { subscribed, pending, permission, error, toggle };
}

/** Inside the phone app, notifications are the phone's own: its screen sets them. */
function PhoneNotifications({ phone }: { phone: FelisMobile }) {
  const { t } = useTranslation("settings");
  return (
    <section className="flex flex-col">
      <GroupHead title={t("notifications.title")} />
      <div className="card card-pad">
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => phone.openSettings()}
        >
          {t("notifications.phone")}
        </Button>
      </div>
    </section>
  );
}

export function NotificationsSection() {
  const phone = felisMobile();
  if (phone !== undefined) return <PhoneNotifications phone={phone} />;
  return <BrowserNotifications />;
}

function BrowserNotifications() {
  const { t } = useTranslation("settings");
  const supported = pushSupported();
  const { subscribed, pending, permission, error, toggle } = usePushToggle();
  return (
    <section className="flex flex-col">
      <GroupHead title={t("notifications.title")} />
      <div className="card card-pad flex flex-col gap-2.5">
        {supported ? (
          <label className="flex cursor-pointer items-center gap-3">
            <LineIcon d={bellIcon} className="size-5 flex-none text-ink-2" />
            <span className="flex-1 text-sm font-medium">
              {t("notifications.messages")}
            </span>
            <input
              type="checkbox"
              role="switch"
              className="peer sr-only"
              aria-checked={subscribed ?? false}
              checked={subscribed ?? false}
              disabled={subscribed === undefined || pending}
              onChange={() => void toggle()}
            />
            <span
              aria-hidden="true"
              className={cn(
                "switch peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-disabled:opacity-50",
                subscribed === true && "on",
              )}
            />
          </label>
        ) : (
          <p className="t3 flex items-start gap-3 text-sm">
            <LineIcon
              d={bellIcon}
              className="mt-0.5 size-5 flex-none text-ink-3"
            />
            <span>{t("notifications.unsupported")}</span>
          </p>
        )}
        {supported && permission === "denied" ? (
          <p className="t3 text-sm">{t("notifications.blocked")}</p>
        ) : null}
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
