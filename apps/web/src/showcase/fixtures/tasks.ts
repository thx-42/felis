// Routes of the tasks pages, registered with on() from ../fake-api.ts.
import type {
  Board,
  BoardCard,
  CardDetail,
  GoalDetail,
  GoalListItem,
} from "@felis/shared";
import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const boardId = "b-general";
const workspaceId = "ws-home";
const day = (d: number, hour: number) =>
  `2026-03-${String(d).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;

const columns = [
  { id: "c-todo", ...copy.tasks.columns.todo },
  { id: "c-doing", ...copy.tasks.columns.doing },
  { id: "c-review", ...copy.tasks.columns.review },
  { id: "c-done", ...copy.tasks.columns.done },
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
    title: copy.tasks.seeds.monday.title,
    description: copy.tasks.seeds.monday.description,
    agent: "minou",
    updatedAt: day(13, 18),
  },
  {
    id: "k-menu",
    column: "c-todo",
    title: copy.tasks.seeds.menu.title,
    description: copy.tasks.seeds.menu.description,
    agent: "olive",
    updatedAt: day(13, 12),
  },
  {
    id: "k-factures",
    column: "c-doing",
    title: copy.tasks.seeds.invoices.title,
    description: copy.tasks.seeds.invoices.description,
    agent: "tofu",
    updatedAt: day(14, 7),
  },
  {
    id: "k-hotel",
    column: "c-review",
    title: copy.tasks.seeds.hotel.title,
    description: copy.tasks.seeds.hotel.description,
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
    title: copy.tasks.seeds.reminder.title,
    description: copy.tasks.seeds.reminder.description,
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
  name: copy.tasks.board,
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
              from: copy.tasks.columns.todo.name,
              to: copy.tasks.columns.doing.name,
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
  title: copy.tasks.goal.title,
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
  effort: "medium",
  parts: [
    {
      id: "g-voyage",
      parentId: null,
      title: goal.title,
      objective: copy.tasks.goal.objective,
      criteria: [
        {
          id: "cr1",
          text: copy.tasks.goal.criteria.hotel,
          met: true,
          note: null,
        },
        {
          id: "cr2",
          text: copy.tasks.goal.criteria.cancellation,
          met: true,
          note: null,
        },
        {
          id: "cr3",
          text: copy.tasks.goal.criteria.porto,
          met: false,
          note: copy.tasks.goal.criteria.portoNote,
        },
      ],
      memberId: "m-luna",
      status: "checking",
      working: true,
      asks: null,
      report: null,
      workThreadId: null,
    },
  ],
  messages: [],
  agreements: [],
  mayManage: true,
  mayDecide: true,
  after: null,
  next: [],
};

on(/^\/api\/workspaces\/[^/]+\/goals\/[^/]+$/, () => goalDetail);
