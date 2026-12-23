import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import {
  currentSubscription,
  disablePush,
  enablePush,
  pushSupported,
} from "../push/push-device.ts";
import { errorText } from "./errors.ts";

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

/** Whether this device is told of private messages and questions. */
export function NotificationsSection() {
  const { t } = useTranslation("settings");
  const supported = pushSupported();
  const { subscribed, pending, permission, error, toggle } = usePushToggle();
  return (
    <Box title={t("notifications.title")}>
      <Row
        title={t("notifications.messages")}
        text={
          supported
            ? permission === "denied"
              ? t("notifications.blocked")
              : undefined
            : t("notifications.unsupported")
        }
        aside={
          supported ? (
            <Switch
              label={t("notifications.messages")}
              checked={subscribed ?? false}
              disabled={subscribed === undefined || pending}
              onChange={() => void toggle()}
            />
          ) : null
        }
      />
      {error === undefined ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
    </Box>
  );
}
