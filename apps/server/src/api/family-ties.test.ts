import { knowledgeSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { invoice, party, readerScene } from "./testing-people-docs.ts";

const tenants = [party("Lune Azur", "person"), party("Plume Flocon", "person")];

test("two clients of one invoice are still married when a later paper says so", async () => {
  const { server, base, setReply, upload } = await readerScene();
  try {
    const tie = { partyId: 2, toPartyId: 1, evidence: "Azur", confidence: 95 };
    for (const [name, relation] of [
      ["invoice.txt", "cliente"],
      ["wedding.txt", "épouse"],
    ] as const) {
      const reply = {
        ...invoice(tenants),
        relations: [{ ...tie, relation }],
      };
      setReply(reply);
      await upload(server.browser, name, name);
      await idle();
    }
    const graph = knowledgeSchema.parse(
      await (await server.browser.get(`${base}/knowledge`)).json(),
    );
    const said = graph.edges.filter((edge) => edge.kind === "relation");
    expect(JSON.stringify(said)).toContain("épouse");
  } finally {
    await server.cleanup();
  }
});
