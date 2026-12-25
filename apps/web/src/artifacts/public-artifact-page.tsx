import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api.ts";
import { ArtifactPreview } from "./artifact-preview.tsx";
import { usePublicArtifact } from "./queries.ts";

function Refused({ error, slug }: { error: Error; slug: string }) {
  const { t } = useTranslation("artifacts");
  const signIn = error instanceof ApiError && error.status === 401;
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-[21px]">
      <div className="m-pan grid max-w-sm justify-items-center gap-[13px] p-[21px] text-center">
        <p className="m-gmt">
          {signIn ? t("public.signIn") : t("public.notFound")}
        </p>
        {signIn ? (
          <Link
            to="/login"
            search={{ redirect: `/a/${slug}` }}
            className="m-bt m-go no-underline"
          >
            {t("public.signInAction")}
          </Link>
        ) : null}
      </div>
    </main>
  );
}

/**
 * `/a/<slug>` (D-120): the artifact alone, full screen, without felis's
 * interface around it; a visitor needs no account for a public one.
 */
export function PublicArtifactPage({ slug }: { slug: string }) {
  const { t } = useTranslation("artifacts");
  const query = usePublicArtifact(slug);
  if (query.error) return <Refused error={query.error} slug={slug} />;
  const shown = query.data;
  if (shown === undefined) {
    return <p className="m-hint2 p-[13px]">{t("panel.loading")}</p>;
  }
  return (
    <main className="flex h-dvh flex-col">
      <title>{shown.artifact.title}</title>
      <ArtifactPreview
        view={shown}
        signedIn={shown.signedIn}
        member={shown.place !== null}
      />
    </main>
  );
}
