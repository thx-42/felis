// Routes of the library pages, registered with on() from ../fake-api.ts.
import type {
  DocumentDetail,
  DocumentSummary,
  LibraryGraph,
  MemoryView,
  Note,
  NoteSummary,
  SkillListItem,
} from "@felis/shared";
import { on } from "../fake-api.ts";

const at = (d: number, h = 9) =>
  `2026-03-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.000Z`;

const bodies: Record<string, string> = {
  "maison/Chauffagiste Durand": `# Chauffagiste Durand

Entretien chaudière : 186,40 € en mars.

Technicien : Karim.

Prévenir en mars.

Voir [[Paul Girard]] et [[Logement Studio 12]].
`,
  "maison/Logement Studio 12": `# Logement Studio 12

Le studio que Paul Girard nous loue, rue des Tanneurs.

- Loyer : 640 € par mois, le 5
- Chaudière entretenue par [[Chauffagiste Durand]]
- Préavis de départ : trois mois
`,
  "maison/Menus de la semaine": `# Menus de la semaine

- Lundi : soupe de potimarron
- Mardi : cantine pour Léo, pâtes au pesto pour nous
- Jeudi : poisson, riz
`,
  "personnes/Paul Girard": `# Paul Girard

Propriétaire du [[Logement Studio 12]]. Il préfère qu'on lui écrive plutôt qu'on l'appelle.
`,
  "famille/Cantine": `# Cantine

Le menu et la facture arrivent par mail le lundi. Paiement avant le mardi midi.
`,
};

const authors: Record<string, string> = {
  "maison/Chauffagiste Durand": "Tofu",
  "maison/Logement Studio 12": "Minou",
  "maison/Menus de la semaine": "Olive",
  "personnes/Paul Girard": "Minou",
  "famille/Cantine": "Caramel",
};

const titleOf = (path: string) => path.split("/").pop() ?? path;
const summaries: NoteSummary[] = Object.keys(bodies).map((path, i) => ({
  path,
  title: titleOf(path),
  updatedAt: at(14 - i, 8),
  modifiedBy: authors[path] ?? null,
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
  mediaType: "application/pdf",
  type,
  date,
  status: "read",
  noteCount: 0,
  people,
  classifiedBy: "Tofu",
  summary,
  data,
  notes: [],
  text: summary,
  read: "pdf-text",
  pages: 1,
});

const documents: DocumentDetail[] = [
  doc(
    "facture-chauffagiste-durand.pdf",
    "Facture",
    "2026-03-06",
    "Facture d'entretien de la chaudière, réglée par virement.",
    [
      { key: "Montant", value: "186,40 €", where: "page 1" },
      { key: "Émetteur", value: "Chauffagiste Durand", where: "page 1" },
    ],
  ),
  doc(
    "bail-studio-12.pdf",
    "Contrat",
    "2025-09-01",
    "Bail du studio 12 : loyer de 640 € par mois, préavis de trois mois.",
    [{ key: "Loyer", value: "640 €", where: "page 2" }],
    [{ cardId: "p-girard", name: "Paul Girard", kind: "person" }],
  ),
  doc(
    "facture-cantine-mars.pdf",
    "Facture",
    "2026-03-09",
    "Cantine de février pour Léo : 74,20 €, à payer avant le mardi 10 à midi.",
    [{ key: "Montant", value: "74,20 €", where: "page 1" }],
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

on(/^\/api\/workspaces\/[^/]+\/skills$/, () => ({
  skills: [
    skill(
      "classer-une-facture",
      "Range une facture dans le bon dossier et note son montant.",
      14,
    ),
    skill(
      "relancer-un-client",
      "Écrit une relance polie, ferme, jamais agressive.",
      5,
    ),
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
    memory(
      "mem1",
      "Léo mange à la cantine le mardi et le jeudi.",
      "permanent",
      true,
    ),
    memory(
      "mem2",
      "Camille préfère qu'on lui écrive plutôt qu'on l'appelle.",
      "mentioned",
    ),
    memory(
      "mem3",
      "La réunion de parents a lieu le vendredi soir.",
      "inferred",
    ),
  ],
  usedTokens: 120,
  budgetTokens: 2000,
}));
on(/^\/api\/workspaces\/[^/]+\/sessions$/, () => ({ sessions: [] }));
