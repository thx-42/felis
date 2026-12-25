import type {
  Skill,
  SkillAuthor,
  SkillMeta,
  SkillRevision,
} from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SkillDetail } from "./skill-detail.tsx";

const teo: SkillAuthor = { memberId: "m-teo", name: "Teo", agentId: null };
const pixel: SkillAuthor = {
  memberId: "m-pixel",
  name: "pixel",
  agentId: "a-pixel",
};

const skill: Skill = {
  name: "resume-reunion",
  description: "Résume une réunion en décisions et prochaines étapes.",
  body: "# Réunion\n\nLes décisions prises.",
};

const meta: SkillMeta = {
  createdBy: teo,
  createdAt: Date.UTC(2026, 0, 2, 9, 0),
  updatedBy: pixel,
  updatedAt: Date.UTC(2026, 0, 3, 10, 30),
  uses: 3,
  lastUsedAt: Date.UTC(2026, 0, 4, 11, 0),
  usedBy: [
    {
      agentId: "a-pixel",
      name: "pixel",
      uses: 2,
      lastUsedAt: Date.UTC(2026, 0, 4, 11, 0),
    },
    {
      agentId: "a-minou",
      name: "minou",
      uses: 1,
      lastUsedAt: Date.UTC(2026, 0, 3, 16, 0),
    },
  ],
};

const history: SkillRevision[] = [
  {
    id: "r-delete",
    action: "delete",
    author: pixel,
    description: skill.description,
    body: skill.body,
    createdAt: Date.UTC(2026, 0, 5, 8, 0),
  },
  {
    id: "r-update",
    action: "update",
    author: teo,
    description: skill.description,
    body: skill.body,
    createdAt: Date.UTC(2026, 0, 3, 10, 30),
  },
];

test("shows the authors, the uses and no restore on a deletion", () => {
  const html = renderToStaticMarkup(
    <SkillDetail
      skill={skill}
      meta={meta}
      history={history}
      restoring={false}
      onEdit={() => undefined}
      onDelete={() => undefined}
      onRestore={() => undefined}
    />,
  );
  expect(html).toContain("Créé par Teo");
  expect(html).toContain("Modifié par pixel");
  expect(html).toContain("Utilisé 3 fois");
  expect(html).toContain("pixel");
  expect(html).toContain("minou");
  expect(html).toContain("Suppression");
  expect((html.match(/Restaurer cette version/g) ?? []).length).toBe(1);
});
