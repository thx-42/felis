import type { Message, ThreadState, ToolCall } from "@felis/shared";
import { on } from "../fake-api.ts";

const noMentions = {
  members: [],
  files: [],
  artifacts: [],
  cards: [],
  skills: [],
};
const message = (
  id: string,
  author: string,
  at: string,
  bodyMd: string,
  extra: Partial<Message> = {},
): Message => ({
  id,
  authorMemberId: `m-${author}`,
  bodyMd,
  runId: null,
  createdAt: `2026-03-14T${at}:00.000Z`,
  card: null,
  mentions: noMentions,
  ...extra,
});

const summary = [
  "Bonjour Camille. Voici la nuit en quatre lignes :",
  "",
  "- **Caramel** a trié 14 mails et n'en a gardé que deux pour toi.",
  "- **Pixel** a vérifié les sauvegardes : tout est bon.",
  "- **Tofu** a classé la facture d'électricité : 12 € de moins que le mois dernier.",
  "",
  "Une seule chose attend ta réponse : le devis de la cuisine.",
].join("\n");

const messages: Message[] = [
  message("msg-1", "minou", "06:30", summary, { runId: "run-minou" }),
  message(
    "msg-2",
    "luna",
    "06:41",
    "J'ai regardé les trains pour Lisbonne : deux allers-retours à 64 € le 9 mai, départ à 7 h 12. Je les mets de côté, sans rien réserver.",
    { runId: "run-luna" },
  ),
  message("msg-3", "camille", "07:48", "@caramel il dit quoi, ce devis ?", {
    mentions: { ...noMentions, members: ["m-caramel"] },
  }),
  message(
    "msg-4",
    "caramel",
    "07:49",
    "Il est descendu à 6 480 €, pose comprise. Il me manque juste ton choix.\n\nChêne ou stratifié ?",
    {
      runId: "run-caramel",
      card: {
        kind: "choices",
        question: "Chêne ou stratifié ?",
        options: ["Chêne", "Stratifié"],
        details: [
          "+ 310 € et deux semaines de délai",
          "6 480 €, pose comprise",
        ],
        multiple: false,
      },
    },
  ),
];

const run = (id: string, member: string, at: string) => ({
  id,
  agentMemberId: `m-${member}`,
  status: "done" as const,
  model: "demo",
  error: null,
  usage: null,
  startedAt: `2026-03-14T${at}:00.000Z`,
  text: "",
});

const call = (
  id: string,
  toolName: string,
  summary: string,
  output: string,
  input: Record<string, unknown>,
): ToolCall => ({
  id,
  runId: "run-luna",
  toolName,
  summary,
  input,
  status: "done",
  output,
  exitCode: null,
  startedAt: "2026-03-14T06:39:00.000Z",
  endedAt: "2026-03-14T06:39:04.000Z",
});

const toolCalls: ToolCall[] = [
  call(
    "tc-1",
    "web_search",
    "trains Paris Lisbonne 9 mai",
    "2 résultats : 7 h 12 → 21 h 40, 64 € · 9 h 05 → 23 h 30, 64 €",
    { query: "trains Paris Lisbonne 9 mai" },
  ),
  call(
    "tc-2",
    "web_fetch",
    "https://www.sncf-connect.com/lisbonne",
    "Tarif Prem's : 64 € par personne, échangeable jusqu'à la veille.",
    { url: "https://www.sncf-connect.com/lisbonne" },
  ),
];

const state: ThreadState = {
  messages,
  selfMemberId: "m-camille",
  origin: null,
  runs: [
    run("run-minou", "minou", "06:29"),
    run("run-luna", "luna", "06:38"),
    run("run-caramel", "caramel", "07:48"),
  ],
  toolCalls,
  cursor: 1,
};

on(/^\/api\/threads\/[^/]+\/messages$/, (_url, init) =>
  init?.method === "POST" ? messages.at(-1) : state,
);
on(/^\/api\/threads\/[^/]+\/(read|skip-question|handover)$/, () => ({
  ok: true,
}));
on(/^\/api\/tool-calls\/[^/]+\/decision$/, () => ({ ok: true }));
