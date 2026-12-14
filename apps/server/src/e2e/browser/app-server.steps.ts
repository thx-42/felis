import {
  answered,
  button,
  openWorkspace,
  pressInFrame,
  shot,
  write,
} from "./actions.ts";
import { artifactWindow } from "./artifacts.steps.ts";
import { openPixel } from "./memory.steps.ts";
import type { World } from "./world.ts";

const title = "Liste commune";

/** Without npm: the journey needs no network. */
const files = [
  {
    path: "src/main.tsx",
    content: `import "./style.css";
declare const felis: any;
const root = document.getElementById("root")!;
root.className = "grid gap-4 p-8";
root.innerHTML = '<h1 class="text-2xl font-bold">${title}</h1><button class="rounded-lg bg-indigo-600 px-4 py-2 text-white">Ajouter</button><p></p>';
const show = async () => {
  const items: { author: string }[] = await felis.api.list();
  root.querySelector("p")!.textContent = "Articles : " + items.length + (items[0] ? " par " + items[0].author : "");
};
root.querySelector("button")!.onclick = async () => { await felis.api.add({ title: "Pain" }); await show(); };
void show();`,
  },
  { path: "src/style.css", content: '@import "tailwindcss";' },
  {
    path: "server.ts",
    content: `export const list = ({ db }) => db.all("SELECT * FROM item");
export function add({ db, user }, { title }) {
  db.run("INSERT INTO item VALUES (?, ?)", title, user ? "un membre" : "un visiteur");
}`,
  },
  {
    path: "migrations/0001_item.sql",
    content: "CREATE TABLE item (title TEXT, author TEXT);",
  },
];

/** An app compiled by felis, whose own server keeps the data (D-234, D-235). */
export async function usesAnAppWithAServer(world: World): Promise<void> {
  const { page, fake } = world;
  await openWorkspace(page);
  await openPixel(page, world);
  fake.queue(
    {
      chunks: ["Je la prépare."],
      tool: {
        name: "begin_artifact",
        input: { title, plan: "Une liste et son serveur." },
      },
    },
    { chunks: [], tool: { name: "create_artifact", input: { title, files } } },
    { chunks: ["La liste est là."] },
  );
  await write(page, "Fais une liste commune.");
  await answered(page, "La liste est là.");
  const panel = artifactWindow(page, title);
  const app = page.frameLocator(`iframe[title="${title}"]`);
  await app.getByText("Articles : 0").waitFor();
  await pressInFrame(app.getByRole("button", { name: "Ajouter" }));
  await app.getByText("Articles : 1 par un membre").waitFor();
  await shot(page, "artifact-app-server");
  await button(panel, "Fermer").click();
}
