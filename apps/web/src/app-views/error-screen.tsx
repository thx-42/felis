import { Component, type ErrorInfo, type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { shouldReload } from "../lib/stale-app.ts";

function FallbackBox({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-[21px] text-ink">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col gap-[13px] rounded-lg border border-line bg-panel p-[21px]"
      >
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-ink-2">{body}</p>
        <div className="pt-2">
          <button type="button" onClick={onAction} className="btn btn-primary">
            {actionLabel}
          </button>
        </div>
      </div>
    </main>
  );
}

/** Catches unhandled render errors anywhere in the React tree. */
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {}

  override render() {
    if (this.state.failed) {
      return (
        <FallbackBox
          title={i18n.t("common:errors.boundaryTitle")}
          body={i18n.t("common:errors.boundaryBody")}
          actionLabel={i18n.t("common:errors.reload")}
          onAction={() => window.location.reload()}
        />
      );
    }
    return this.props.children;
  }
}

/** TanStack Router fallback for unexpected route loader/render failures. */
export function RouteErrorScreen() {
  const { t } = useTranslation("common");
  useEffect(() => {
    if (shouldReload(sessionStorage)) window.location.reload();
  }, []);
  return (
    <FallbackBox
      title={t("errors.boundaryTitle")}
      body={t("errors.boundaryBody")}
      actionLabel={t("errors.reload")}
      onAction={() => window.location.reload()}
    />
  );
}

/** TanStack Router fallback for unknown routes. */
export function NotFoundScreen() {
  const { t } = useTranslation("common");
  return (
    <FallbackBox
      title={t("errors.notFoundTitle")}
      body={t("errors.notFoundBody")}
      actionLabel={t("errors.home")}
      onAction={() => {
        window.location.assign("/");
      }}
    />
  );
}
