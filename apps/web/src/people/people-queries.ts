import {
  addPersonCardFactSchema,
  addPersonCardNoteSchema,
  answerPersonQuestionSchema,
  circleInputSchema,
  circleSchema,
  createPersonCardSchema,
  libraryGraphSchema,
  mergePersonCardsSchema,
  personCardDetailSchema,
  personCardListSchema,
  personQuestionSchema,
  setPersonCardNameSchema,
  updatePersonCardSchema,
  z,
} from "@felis/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/people-cards`;
const rootKey = (workspaceId: string) => ["people-cards", workspaceId] as const;
const cardKey = (workspaceId: string, cardId: string) =>
  [...rootKey(workspaceId), "card", cardId] as const;
const cardUrl = (workspaceId: string, cardId: string) =>
  `${base(workspaceId)}/${encodeURIComponent(cardId)}`;

type UpdateCardInput = z.infer<typeof updatePersonCardSchema>;
type CreateCardInput = z.infer<typeof createPersonCardSchema>;
type AddFactInput = z.infer<typeof addPersonCardFactSchema>;
type AddNoteInput = z.infer<typeof addPersonCardNoteSchema>;
type SetNameInput = z.infer<typeof setPersonCardNameSchema>;

const factResultSchema = z.union([
  personCardDetailSchema,
  z.object({ question: personQuestionSchema }),
]);

export type CardMutationResult = { kind: "detail" } | { kind: "question" };

function refreshCards(queryClient: QueryClient, workspaceId: string) {
  return queryClient.invalidateQueries({
    queryKey: [...rootKey(workspaceId), "list"],
  });
}

/** Every circle and card the reader may see. */
export function usePersonCards(workspaceId: string) {
  return useQuery({
    queryKey: [...rootKey(workspaceId), "list"],
    queryFn: () => api(base(workspaceId), personCardListSchema),
  });
}

/** One card with its facts, notes, names and aliases. */
export function usePersonCard(workspaceId: string, cardId: string | undefined) {
  return useQuery({
    queryKey: cardKey(workspaceId, cardId ?? ""),
    queryFn: () =>
      api(cardUrl(workspaceId, cardId ?? ""), personCardDetailSchema),
    enabled: cardId !== undefined && cardId !== "",
  });
}

/** One card's documents and relatives, around the card. */
export function useCardGraph(workspaceId: string, cardId: string) {
  return useQuery({
    queryKey: [...cardKey(workspaceId, cardId), "graph"],
    queryFn: () =>
      api(`${cardUrl(workspaceId, cardId)}/graph`, libraryGraphSchema),
  });
}

/** Open people questions waiting for this member. */
export function usePersonQuestions(workspaceId: string) {
  return useQuery({
    queryKey: [...rootKey(workspaceId), "questions"],
    queryFn: () =>
      api(`${base(workspaceId)}/questions`, z.array(personQuestionSchema)),
    refetchInterval: 30_000,
  });
}

export function useCreateCircle(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string }) =>
      api(`${base(workspaceId)}/circles`, circleSchema, {
        method: "POST",
        body: circleInputSchema.parse(input),
      }),
    onSuccess: () => refreshCards(queryClient, workspaceId),
  });
}

export function useCreateCard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCardInput) =>
      api(base(workspaceId), personCardDetailSchema, {
        method: "POST",
        body: createPersonCardSchema.parse(input),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(cardKey(workspaceId, detail.id), detail);
      await refreshCards(queryClient, workspaceId);
    },
  });
}

export function useUpdateCard(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCardInput) =>
      api(cardUrl(workspaceId, cardId), personCardDetailSchema, {
        method: "PATCH",
        body: updatePersonCardSchema.parse(input),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(cardKey(workspaceId, cardId), detail);
      await refreshCards(queryClient, workspaceId);
    },
  });
}

export function useDeleteCard(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(cardUrl(workspaceId, cardId), { method: "DELETE" }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: cardKey(workspaceId, cardId) });
      await refreshCards(queryClient, workspaceId);
    },
  });
}

export function useAddFact(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AddFactInput): Promise<CardMutationResult> => {
      const result = await api(
        `${cardUrl(workspaceId, cardId)}/facts`,
        factResultSchema,
        {
          method: "POST",
          body: addPersonCardFactSchema.parse(input),
        },
      );
      if ("question" in result) return { kind: "question" };
      queryClient.setQueryData(cardKey(workspaceId, cardId), result);
      return { kind: "detail" };
    },
    onSuccess: async (result) => {
      await refreshCards(queryClient, workspaceId);
      if (result.kind === "question") {
        await queryClient.invalidateQueries({
          queryKey: [...rootKey(workspaceId), "questions"],
        });
      }
    },
  });
}

export function useAddNote(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AddNoteInput) =>
      api(`${cardUrl(workspaceId, cardId)}/notes`, personCardDetailSchema, {
        method: "POST",
        body: addPersonCardNoteSchema.parse(input),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(cardKey(workspaceId, cardId), detail);
      await refreshCards(queryClient, workspaceId);
    },
  });
}

export function useSetCardName(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetNameInput) =>
      api(`${cardUrl(workspaceId, cardId)}/names`, personCardDetailSchema, {
        method: "PUT",
        body: setPersonCardNameSchema.parse(input),
      }),
    onSuccess: (detail) => {
      queryClient.setQueryData(cardKey(workspaceId, cardId), detail);
    },
  });
}

export function useMergeCard(workspaceId: string, cardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { into: string }) =>
      api(`${cardUrl(workspaceId, cardId)}/merge`, personCardDetailSchema, {
        method: "POST",
        body: mergePersonCardsSchema.parse(input),
      }),
    onSuccess: async (detail) => {
      queryClient.setQueryData(cardKey(workspaceId, detail.id), detail);
      queryClient.removeQueries({ queryKey: cardKey(workspaceId, cardId) });
      await refreshCards(queryClient, workspaceId);
    },
  });
}

export function useAnswerPersonQuestion(
  workspaceId: string,
  questionId: string,
) {
  const queryClient = useQueryClient();
  const questionsKey = [...rootKey(workspaceId), "questions"];
  return useMutation({
    mutationFn: (answer: "yes" | "no") =>
      api(
        `${base(workspaceId)}/questions/${encodeURIComponent(questionId)}/answer`,
        personQuestionSchema,
        {
          method: "POST",
          body: answerPersonQuestionSchema.parse({ answer }),
        },
      ),
    onSuccess: async (answered) => {
      queryClient.setQueryData<z.infer<typeof personQuestionSchema>[]>(
        questionsKey,
        (list) => list?.filter((question) => question.id !== answered.id),
      );
      await refreshCards(queryClient, workspaceId);
    },
  });
}
