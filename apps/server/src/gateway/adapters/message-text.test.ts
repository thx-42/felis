// What reaches felis from a Discord or Slack message: mentions by account id.
import { expect, test } from "vitest";
import { discordText } from "./discord-text.ts";
import { slackText } from "./slack-text.ts";

test("Discord keeps user mentions as ids and names channels, roles and emoji", () => {
  const names = {
    channels: new Map([["42", "général"]]),
    roles: new Map([["7", "admins"]]),
  };
  expect(
    discordText("<@!111> et <@222> sur <#42> pour <@&7> <:chat:999>", names),
  ).toBe("<@111> et <@222> sur #général pour @admins :chat:");
});

test("Slack keeps user mentions as ids and reads links, channels and escapes", () => {
  expect(
    slackText(
      "<@U1|admin> <@U2> dans <#C1|général> <!here> voir <https://felis.dev|le site> &lt;b&gt; &amp;",
    ),
  ).toBe(
    "<@U1> <@U2> dans #général @here voir le site (https://felis.dev) <b> &",
  );
  expect(slackText("<mailto:a@b.fr|a@b.fr> <https://x.fr>")).toBe(
    "a@b.fr https://x.fr",
  );
});
