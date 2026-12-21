// Routes of the tasks pages, registered with on() from ../fake-api.ts.
import type {
  Board,
  BoardCard,
  CardDetail,
  GoalDetail,
  GoalListItem,
} from "@felis/shared";
import { on } from "../fake-api.ts";

const boardId = "b-general";
const workspaceId = "ws-home";
const day = (d: number, hour: number) =>
  `2026-03-${String(d).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;

const columns = [
  { id: "c-todo", name: "À faire", description: "Ce qui attend." },
  { id: "c-doing", name: "En cours", description: "Ce sur quoi on travaille." },
  {
    id: "c-review",
    name: "À vérifier",
    description: "Prêt pour un coup d'œil.",
  },
  { id: "c-done", name: "Fait", description: "Terminé." },
];

type Seed = {
  id: string;
  column: string;
  title: string;
  description: string;
  agent: string;
  updatedAt: string;
  goal?: BoardCard["goal"];
};

const seeds: Seed[] = [
  {
    id: "k-lundi",
    column: "c-todo",
    title: "Préparer le point du lundi",
    description:
      "Les sujets à passer en revue avec toute la famille.\n\n- [x] Relire l'agenda de la semaine\n- [ ] Lister les factures à payer\n- [ ] Préparer les menus",
    agent: "minou",
    updatedAt: day(13, 18),
  },
  {
    id: "k-menu",
    column: "c-todo",
    title: "Chercher une idée de menu",
    description:
      "Trois repas simples pour la semaine.\n\n- [ ] Un plat végétarien\n- [ ] Un plat que Léo mange sans discuter",
    agent: "olive",
    updatedAt: day(13, 12),
  },
  {
    id: "k-factures",
    column: "c-doing",
    title: "Classer les factures de mars",
    description:
      "Ranger chaque facture dans le bon dossier de la bibliothèque.\n\n- [x] Électricité\n- [x] Internet\n- [ ] Chauffagiste\n- [ ] Cantine",
    agent: "tofu",
    updatedAt: day(14, 7),
  },
  {
    id: "k-hotel",
    column: "c-review",
    title: "Réserver l'hôtel à Graça",
    description:
      "Trois nuits à Lisbonne, près du tram 28, annulation gratuite.",
    agent: "luna",
    updatedAt: day(13, 20),
    goal: {
      id: "g-voyage",
      status: "checking",
      paused: null,
      asks: false,
      turnsUsed: 6,
      maxTurns: 12,
      memberIds: ["m-luna"],
    },
  },
  {
    id: "k-relance",
    column: "c-done",
    title: "Envoyer la relance de la facture 107",
    description:
      "Relancer poliment le client.\n\n- [x] Retrouver la facture\n- [x] Rédiger le message\n- [x] L'envoyer",
    agent: "caramel",
    updatedAt: day(12, 9),
  },
];

const count = (md: string) => {
  const items = md.match(/^\s*[-*+] \[[ xX]\]/gm) ?? [];
  return {
    done: items.filter((i) => /\[[xX]\]$/.test(i)).length,
    total: items.length,
  };
};

const card = (s: Seed): BoardCard => ({
  id: s.id,
  boardId,
  columnId: s.column,
  title: s.title,
  description: s.description,
  assignees: [{ kind: "member", memberId: `m-${s.agent}` }],
  checklist: count(s.description),
  comments: s.id === "k-factures" ? 1 : 0,
  sessions: [],
  goal: s.goal ?? null,
  archived: false,
  createdByMemberId: "m-camille",
  updatedAt: s.updatedAt,
});

const board: Board = {
  id: boardId,
  name: "Général",
  columns,
  cards: seeds.map(card),
};

const detail = (id: string): CardDetail | undefined => {
  const found = board.cards.find((c) => c.id === id);
  if (found === undefined) return undefined;
  const moved = id === "k-factures";
  return {
    ...found,
    activity: [
      { id: "a1", kind: "created", memberId: "m-camille", at: day(10, 9) },
      ...(moved
        ? ([
            {
              id: "a2",
              kind: "moved",
              memberId: "m-tofu",
              at: found.updatedAt,
              from: "À faire",
              to: "En cours",
            },
          ] as const)
        : []),
    ],
  };
};

on(/^\/api\/workspaces\/[^/]+\/boards$/, () => ({
  boards: [{ id: boardId, name: board.name }],
}));
on(/^\/api\/workspaces\/[^/]+\/boards\/[^/]+$/, (url) =>
  url.searchParams.get("archived") === "1" ? { ...board, cards: [] } : board,
);
on(/^\/api\/workspaces\/[^/]+\/cards$/, () => ({
  cards: board.cards.map((c) => ({
    id: c.id,
    title: c.title,
    boardId,
    boardName: board.name,
    columnName: columns.find((col) => col.id === c.columnId)?.name ?? "",
  })),
}));
on(/^\/api\/workspaces\/[^/]+\/board\/cards\/([^/]+)$/, (url) => {
  const id = url.pathname.split("/").pop() ?? "";
  return detail(id) ?? board.cards[0];
});

const goal: GoalListItem = {
  id: "g-voyage",
  title: "Organiser le voyage à Lisbonne",
  status: "checking",
  paused: null,
  asks: false,
  turnsUsed: 6,
  maxTurns: 12,
  memberIds: ["m-luna"],
  criteria: { met: 2, total: 3 },
  needsYou: false,
  asking: [],
  doing: [{ memberId: "m-luna", doing: null }],
  mayManage: true,
  endedAt: null,
};

on(/^\/api\/workspaces\/[^/]+\/goals$/, () => ({ goals: [goal] }));

const goalDetail: GoalDetail = {
  id: goal.id,
  workspaceId,
  cardId: "k-hotel",
  groupId: null,
  createdByMemberId: "m-camille",
  trustMemberId: null,
  paused: null,
  error: null,
  turnsUsed: goal.turnsUsed,
  maxTurns: goal.maxTurns,
  parts: [
    {
      id: "g-voyage",
      parentId: null,
      title: goal.title,
      objective:
        "Trouver un hôtel à Graça pour trois nuits, avec annulation gratuite, et préparer le trajet.",
      criteria: [
        { id: "cr1", text: "Un hôtel réservé à Graça", met: true, note: null },
        { id: "cr2", text: "Annulation gratuite", met: true, note: null },
        {
          id: "cr3",
          text: "Les billets de train depuis Porto",
          met: false,
          note: "Pas encore trouvé de créneau le dimanche.",
        },
      ],
      memberId: "m-luna",
      status: "checking",
      working: true,
      asks: null,
      report: null,
    },
  ],
  messages: [],
  agreements: [],
  mayManage: true,
};

on(/^\/api\/workspaces\/[^/]+\/goals\/[^/]+$/, () => goalDetail);
