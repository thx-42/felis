// Routes of the library pages, registered with on() from ../fake-api.ts.
import {
  type DocumentDetail,
  type DocumentSummary,
  type Ingestion,
  type LibraryGraph,
  type MemoryView,
  type Note,
  type NoteSummary,
  type SkillListItem,
  setIngestionSchema,
} from "@felis/shared";
import { replaceDocumentFileSource } from "../../library/document-queries.ts";
import { showcaseCopy, showcaseLocale } from "../copy.ts";
import { documentPreview } from "../document-preview.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const at = (d: number, h = 9) =>
  `2026-03-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.000Z`;

const path = {
  boiler: "maison/Chauffagiste Durand",
  studio: "maison/Logement Studio 12",
  menus: "maison/Menus de la semaine",
  paul: "personnes/Paul Girard",
  canteen: "famille/Cantine",
} as const;
const notes = copy.library.notes;

const bodies: Record<string, string> = {
  [path.boiler]: notes.boiler.body,
  [path.studio]: notes.studio.body,
  [path.menus]: notes.menus.body,
  [path.paul]: notes.paul.body,
  [path.canteen]: notes.canteen.body,
};

const titles: Record<string, string> = {
  [path.boiler]: notes.boiler.title,
  [path.studio]: notes.studio.title,
  [path.menus]: notes.menus.title,
  [path.paul]: notes.paul.title,
  [path.canteen]: notes.canteen.title,
};

const authors: Record<string, string> = {
  [path.boiler]: "Tofu",
  [path.studio]: "Minou",
  [path.menus]: "Olive",
  [path.paul]: "Minou",
  [path.canteen]: "Caramel",
};

const titleOf = (notePath: string) =>
  titles[notePath] ?? notePath.split("/").pop() ?? notePath;
const summaries: NoteSummary[] = Object.keys(bodies).map((notePath, i) => ({
  path: notePath,
  title: titleOf(notePath),
  updatedAt: at(14 - i, 8),
  modifiedBy: authors[notePath] ?? null,
}));

const links = (body: string) =>
  [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => {
    const target = m[1] ?? "";
    return {
      target,
      path: summaries.find((s) => s.title === target)?.path ?? null,
    };
  });

const noteOf = (path: string): Note => {
  const summary = summaries.find((s) => s.path === path) ?? summaries[0];
  const body = bodies[summary?.path ?? ""] ?? "";
  return {
    path: summary?.path ?? path,
    title: summary?.title ?? titleOf(path),
    updatedAt: summary?.updatedAt ?? at(14),
    modifiedBy: summary?.modifiedBy ?? null,
    body,
    links: links(body),
    backlinks: summaries.filter(
      (s) =>
        s.path !== path &&
        links(bodies[s.path] ?? "").some((l) => l.path === path),
    ),
  };
};

on(/^\/api\/(workspaces|agents)\/[^/]+\/library\/notes$/, () => ({
  notes: summaries,
}));
on(/^\/api\/(workspaces|agents)\/[^/]+\/library\/note$/, (url) =>
  noteOf(url.searchParams.get("path") ?? ""),
);
on(/^\/api\/(workspaces|agents)\/[^/]+\/library\/search$/, (url) => {
  const q = (url.searchParams.get("q") ?? "").toLowerCase();
  return {
    hits: summaries
      .filter((s) => (bodies[s.path] ?? "").toLowerCase().includes(q))
      .map((s) => ({ path: s.path, title: s.title, snippet: s.title })),
  };
});
on(
  /^\/api\/(workspaces|agents)\/[^/]+\/library\/graph$/,
  (url): LibraryGraph => {
    const path = url.searchParams.get("path") ?? "";
    const note = noteOf(path);
    const others = [
      ...note.links,
      ...note.backlinks.map((b) => ({
        target: b.title,
        path: b.path,
      })),
    ];
    return {
      nodes: [
        { id: note.title, path: note.path, title: note.title, kind: "note" },
        ...others.map((o) => ({
          id: o.target,
          path: o.path,
          title: o.target,
          kind: "note" as const,
        })),
      ],
      edges: others.map((o) => ({ from: note.title, to: o.target })),
    };
  },
);

const doc = (
  name: string,
  type: string,
  date: string,
  summary: string,
  data: { key: string; value: string; where: string }[],
  people: DocumentSummary["people"] = [],
): DocumentDetail => ({
  path: `documents/${name}`,
  name,
  title: null,
  addedBy: null,
  mediaType: "application/pdf",
  type,
  date,
  status: "read",
  stage: "done",
  problem: null,
  position: null,
  noteCount: 0,
  people,
  classifiedBy: "Tofu",
  summary,
  data: data.map((item) => ({ ...item, group: null, highlight: false })),
  notes: [],
  parties: people.map(({ cardId, name, kind }) => ({
    name,
    kind: kind === "company" ? ("company" as const) : ("person" as const),
    role: null,
    about: null,
    cardId,
  })),
  next: null,
  text: summary,
  read: "pdf-text",
  pages: 1,
});

const docs = copy.library.documents;
const documents: DocumentDetail[] = [
  doc(docs.boiler.name, docs.boiler.type, "2026-03-06", docs.boiler.summary, [
    {
      key: docs.boiler.fields.amount,
      value: docs.boiler.values.amount,
      where: docs.boiler.where,
    },
    {
      key: docs.boiler.fields.issuer,
      value: docs.boiler.values.issuer,
      where: docs.boiler.where,
    },
  ]),
  doc(
    docs.studio.name,
    docs.studio.type,
    "2025-09-01",
    docs.studio.summary,
    [
      {
        key: docs.studio.fields.rent,
        value: docs.studio.values.rent,
        where: docs.studio.where,
      },
    ],
    [{ cardId: "p-girard", name: "Paul Girard", kind: "person" }],
  ),
  doc(
    docs.canteen.name,
    docs.canteen.type,
    "2026-03-09",
    docs.canteen.summary,
    [
      {
        key: docs.canteen.fields.amount,
        value: docs.canteen.values.amount,
        where: docs.canteen.where,
      },
    ],
  ),
];

on(/^\/api\/(workspaces|agents)\/[^/]+\/library\/documents$/, () => ({
  documents,
}));
on(
  /^\/api\/(workspaces|agents)\/[^/]+\/library\/documents\/one$/,
  (url) =>
    documents.find((d) => d.path === url.searchParams.get("path")) ??
    documents[0],
);
replaceDocumentFileSource((_scope, path) => {
  const doc = documents.find((d) => d.path === path);
  return doc === undefined ? "" : documentPreview(doc, showcaseLocale());
});

let ingestion: Ingestion = { mode: "auto", waiting: 0, canChange: true };
on(/^\/api\/(workspaces|agents)\/[^/]+\/library\/ingestion$/, (_url, init) => {
  if (init?.method === "PUT") {
    const body: unknown = JSON.parse(String(init.body ?? ""));
    ingestion = { ...ingestion, mode: setIngestionSchema.parse(body).mode };
  }
  return ingestion;
});
on(
  /^\/api\/(workspaces|agents)\/[^/]+\/library\/ingestion\/run$/,
  () => ingestion,
);

const skill = (
  name: string,
  description: string,
  uses: number,
): SkillListItem => ({
  name,
  description,
  meta: {
    createdBy: { memberId: "m-minou", name: "minou", agentId: "a-minou" },
    createdAt: Date.parse(at(2)),
    updatedBy: null,
    updatedAt: null,
    uses,
    lastUsedAt: Date.parse(at(13)),
    usedBy: [],
  },
});

const skills = copy.library.skills;
on(/^\/api\/workspaces\/[^/]+\/skills$/, () => ({
  skills: [
    skill(skills.classify.name, skills.classify.description, 14),
    skill(skills.followUp.name, skills.followUp.description, 5),
  ],
}));

const memory = (
  id: string,
  text: string,
  type: MemoryView["type"],
  pinned = false,
): MemoryView => ({
  id,
  ownerMemberId: null,
  type,
  confidence: type === "inferred" ? "likely" : null,
  pinned,
  text,
  authorMemberId: "m-minou",
  sourceThreadId: null,
  createdAt: at(3),
  updatedAt: at(3),
  expiresAt: null,
  expired: false,
  injected: true,
});

on(/^\/api\/(workspaces|agents)\/[^/]+\/memories$/, () => ({
  memories: [
    memory("mem1", copy.library.memories.canteen, "permanent", true),
    memory("mem2", copy.library.memories.write, "mentioned"),
    memory("mem3", copy.library.memories.parents, "inferred"),
  ],
  usedTokens: 120,
  budgetTokens: 2000,
}));
on(/^\/api\/workspaces\/[^/]+\/sessions$/, () => ({ sessions: [] }));
