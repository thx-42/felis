import { type Upload, uploadSchema, uploadsSchema } from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { api, apiBinary } from "../lib/api.ts";

export const filesKey = (workspaceId: string) => ["files", workspaceId];

/** The workspace's files, latest first: names for chips and for #. */
export function useWorkspaceFiles(workspaceId: string) {
  return useQuery({
    queryKey: filesKey(workspaceId),
    queryFn: async () =>
      (
        await api(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/files`,
          uploadsSchema,
        )
      ).files,
  });
}

/** Sends one file in a thread; the server checks its size and type. */
export function sendFile(threadId: string, file: File): Promise<Upload> {
  return apiBinary(
    `/api/threads/${encodeURIComponent(threadId)}/files`,
    uploadSchema,
    {
      method: "POST",
      body: file,
      contentType: file.type || "application/octet-stream",
      headers: { "x-file-name": encodeURIComponent(file.name) },
    },
  );
}

/** Sends one file in a thread and refreshes the workspace's list of files. */
export function useUploadFile(workspaceId: string, threadId: string) {
  const queryClient = useQueryClient();
  return async (file: File): Promise<Upload> => {
    const sent = await sendFile(threadId, file);
    await queryClient.invalidateQueries({ queryKey: filesKey(workspaceId) });
    return sent;
  };
}

function formatSize(value: number, digits: number): string {
  return new Intl.NumberFormat(currentLocale(), {
    maximumFractionDigits: digits,
  }).format(value);
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) {
    return i18n.t("chat:uploads.bytes", { size: formatSize(bytes, 0) });
  }
  if (bytes < 1024 * 1024) {
    return i18n.t("chat:uploads.kilobytes", {
      size: formatSize(Math.round(bytes / 1024), 0),
    });
  }
  return i18n.t("chat:uploads.megabytes", {
    size: formatSize(bytes / 1024 / 1024, 1),
  });
}
