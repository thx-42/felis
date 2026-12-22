import {
  type AddDocumentNote,
  addDocumentNoteSchema,
  type DocumentDetail,
  type DocumentStage,
  documentDetailSchema,
  documentListSchema,
  renameDocumentSchema,
  setDocumentPeopleSchema,
  z,
} from "@felis/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { ApiError, api, apiVoid } from "../lib/api.ts";
import { base, type LibraryScope, scopeKey } from "./queries.ts";

const activeStages = new Set<DocumentStage>(["queued", "text", "analysis"]);

export function isReading(stage: DocumentStage): boolean {
  return activeStages.has(stage);
}

const errorSchema = z.object({ code: z.string(), message: z.string() });
const documentsKey = (scope: LibraryScope) =>
  ["library", ...scopeKey(scope), "documents"] as const;

type FileSource = (scope: LibraryScope, path: string) => string;

const serverFile: FileSource = (scope, path) =>
  `${base(scope)}/documents/file?path=${encodeURIComponent(path)}`;

let fileSource = serverFile;

/** For the demo: with no server, the browser needs the file from elsewhere. */
export function replaceDocumentFileSource(source: FileSource): void {
  fileSource = source;
}

/** The URL of a document's raw file, for the browser's preview. */
export function documentFileUrl(scope: LibraryScope, path: string): string {
  return fileSource(scope, path);
}

function invalidateDocuments(queryClient: QueryClient, scope: LibraryScope) {
  return queryClient.invalidateQueries({ queryKey: documentsKey(scope) });
}

async function uploadDocument(
  scope: LibraryScope,
  file: File,
): Promise<DocumentDetail> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${base(scope)}/documents`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "accept-language": currentLocale() },
    body: form,
  });
  if (!response.ok) {
    const payload = errorSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (payload.success) {
      throw new ApiError(
        payload.data.code,
        payload.data.message,
        response.status,
      );
    }
    throw new ApiError("INTERNAL", i18n.t("errors.server"), response.status);
  }
  return documentDetailSchema.parse(await response.json());
}

/** The files of the library, searched when the query is not empty. */
export function useDocuments(scope: LibraryScope, query: string) {
  const trimmed = query.trim();
  const search = trimmed === "" ? "" : `?q=${encodeURIComponent(trimmed)}`;
  return useQuery({
    queryKey: [...documentsKey(scope), "list", trimmed],
    queryFn: () => api(`${base(scope)}/documents${search}`, documentListSchema),
    refetchInterval: (state) =>
      state.state.data?.documents.some((doc) => isReading(doc.stage))
        ? 3_000
        : false,
  });
}

/** One file: its summary, what the agent noted, its notes and read text. */
export function useDocument(scope: LibraryScope, path: string | undefined) {
  return useQuery({
    queryKey: [...documentsKey(scope), "detail", path],
    queryFn: () =>
      api(
        `${base(scope)}/documents/one?path=${encodeURIComponent(path ?? "")}`,
        documentDetailSchema,
      ),
    enabled: path !== undefined && path !== "",
    refetchInterval: (state) =>
      state.state.data && isReading(state.state.data.stage) ? 3_000 : false,
  });
}

/** Asks the server to read a stopped file again, then refreshes its views. */
export function useRetryDocument(scope: LibraryScope, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(
        `${base(scope)}/documents/retry?path=${encodeURIComponent(path)}`,
        { method: "POST" },
      ),
    onSettled: () => invalidateDocuments(queryClient, scope),
  });
}

/** Adds files one after another, then refreshes the lists. */
export function useAddDocuments(scope: LibraryScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (files: readonly File[]) => {
      let added: DocumentDetail | undefined;
      for (const file of files) added = await uploadDocument(scope, file);
      return added;
    },
    onSettled: () => invalidateDocuments(queryClient, scope),
  });
}

/** Replaces the cards linked to a document, then refreshes the views. */
export function useSetDocumentPeople(scope: LibraryScope, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (people: readonly string[]) =>
      api(`${base(scope)}/documents/people`, documentDetailSchema, {
        method: "PUT",
        body: setDocumentPeopleSchema.parse({ path, people: [...people] }),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(
        [...documentsKey(scope), "detail", path],
        detail,
      );
      await invalidateDocuments(queryClient, scope);
    },
  });
}

/** Adds a note to a file, signed by the current member. */
export function useAddDocumentNote(scope: LibraryScope, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AddDocumentNote) =>
      api(
        `${base(scope)}/documents/notes?path=${encodeURIComponent(path)}`,
        documentDetailSchema,
        {
          method: "POST",
          body: addDocumentNoteSchema.parse(input),
        },
      ),
    onSettled: () => invalidateDocuments(queryClient, scope),
  });
}

/** Gives the file's sheet a readable title; the file keeps its own name. */
export function useRenameDocument(scope: LibraryScope, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      api(`${base(scope)}/documents/title`, documentDetailSchema, {
        method: "POST",
        body: renameDocumentSchema.parse({ path, title }),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(
        [...documentsKey(scope), "detail", path],
        detail,
      );
      await invalidateDocuments(queryClient, scope);
    },
  });
}
