import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import * as account from "./account.steps.ts";
import * as additions from "./additions.steps.ts";
import { usesAnAppWithAServer } from "./app-server.steps.ts";
import * as artifacts from "./artifacts.steps.ts";
import { busyToday } from "./busy-today.steps.ts";
import * as chat from "./chat.steps.ts";
import { codeSteps } from "./code.steps.ts";
import { managesAComputer } from "./computers.steps.ts";
import * as design from "./design.steps.ts";
import * as designPages from "./design-pages.steps.ts";
import { makesACardAGoal, reachesAGoal } from "./goals.steps.ts";
import * as install from "./install.steps.ts";
import * as interfaces from "./interfaces.steps.ts";
import * as mcp from "./mcp.steps.ts";
import * as memory from "./memory.steps.ts";
import { personalSteps } from "./personal.steps.ts";
import { linksAPhone } from "./phone-link.steps.ts";
import * as proactive from "./proactive.steps.ts";
import { givesRoles, makesATeamOfARole } from "./roles.steps.ts";
import * as rooms from "./rooms.steps.ts";
import * as safe from "./safe.steps.ts";
import * as subscriptions from "./subscriptions.steps.ts";
import * as tabs from "./tabs.steps.ts";
import * as tasks from "./tasks.steps.ts";
import * as updates from "./updates.steps.ts";
import * as welcome from "./welcome.steps.ts";
import { addsABlockByRightClick } from "./workflow-editing.steps.ts";
import { API_KEY, createWorld, type World } from "./world.ts";

/** Tranche 3 additions: commands, mentions, skills, generated interfaces. */
function additionSteps(world: () => World): void {
  test("slice 3, additions. / menu and /stats", () =>
    additions.offersCommands(world()));
  test("slice 3, additions. skill forced by $ and attached file", () =>
    additions.sendsAFileAndASkill(world()));
  test("slice 3, additions. A2UI interface sent back to the agent", () =>
    interfaces.showsAnInterface(world()));
  test("slice 3, additions. isolated free page", () =>
    interfaces.showsAFreePage(world()));
}

/** Tranche 26: one's own agent first, then a workspace, a tour and place cards. */
function welcomeSteps(world: () => World): void {
  test("slice 26. first agent, one's own, born in a chat", () =>
    install.createFirstAgent(world(), welcome.nuage));
  test("slice 26. a workspace offered by the agent, made from its card", () =>
    welcome.acceptsAWorkspace(world()));
  test("slice 26. the tour on arrival, to the end", () =>
    welcome.takesTheTour(world()));
  test("slice 26. the tour again, left with Escape", () =>
    welcome.replaysTheTour(world()));
  test("slice 26. a place card leads to the right settings", () =>
    welcome.opensAPlaceCard(world()));
}

/** Tranche 4: MCP servers, added every way, then used by the agent. */
function mcpSteps(world: () => World): void {
  test("slice 4, 1. catalog and registry", () =>
    mcp.browsesTheCatalog(world()));
  test("slice 4, 3. remote server with a header", () =>
    mcp.addsAHeaderServer(world()));
  test("slice 4, 2. OAuth server connected", () =>
    mcp.connectsWithOauth(world()));
  test("slice 4, 4. imported block", () => mcp.importsABlock(world()));
  test("slice 4, 5-6. the agent uses a lent server", () =>
    mcp.lendsAServerToTheAgent(world()));
  test("slice 4: accepts a server the agent proposes", () =>
    mcp.acceptsAProposedServer(world()));
}

/** Tranche 3: ChatGPT through Codex; tranche 29: what the providers were used for. */
function subscriptionSteps(world: () => World): void {
  test("slice 3, 1. ChatGPT connected with a code", () =>
    subscriptions.connectsChatgpt(world()));
  test("slice 3, 3-4. an agent answers through Codex", () =>
    subscriptions.answersOnChatgpt(world()));
  test("slice 29. the providers' usage, by model, agent and person", () =>
    subscriptions.showsTheUsage(world()));
}

/** Tranche 6: memory the agents write, the library's notes. */
function memorySteps(world: () => World): void {
  test("slice 6, 1-3. remembered, shown in chat and in the Memory tab", () =>
    memory.remembers(world()));
  test("slice 6, 5. a linked note written by the agent", () =>
    memory.keepsNotes(world()));
  test("slice 7, 1-3. the vault: 2FA, a login, locked again", () =>
    safe.keepsALogin(world()));
  test("artifacts, 1-5. an app made, used, shared by link", () =>
    artifacts.makesAndSharesAnApp(world()));
  test("artifacts, 6. a design edited by hand, commented by style", () =>
    design.editsADesign(world()));
  test("slice 27: design pages, full screen and a timeline", () =>
    designPages.browsesPagesAndPlays(world()));
  test("artifacts: a page broken at run time handed back to fix", () =>
    artifacts.handsBackABrokenPage(world()));
  test("artifacts: a blank design and an app, from their page", () =>
    artifacts.createsFromThePage(world()));
  test("artifacts: a compiled app and its own server", () =>
    usesAnAppWithAServer(world()));
}

/** A failed step takes its unread answers with it, so the next ones still get theirs,
 *  and leaves its screen behind, for a human look; with FELIS_SHOTS_EVERY, every
 *  step does, to compare the screens with their boards (D-148). */
function keepFailedScreens(world: () => World): void {
  let step = 0;
  afterEach(async (context) => {
    const folder = process.env.FELIS_SHOTS;
    step += 1;
    const failed = context.task.result?.state === "fail";
    if (failed) world().fake.forget();
    if (!folder || (!failed && !process.env.FELIS_SHOTS_EVERY)) return;
    const name = context.task.name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60);
    const prefix = failed ? "failed" : String(step).padStart(2, "0");
    await world().page.screenshot({ path: `${folder}/${prefix}-${name}.png` });
  });
}

/** Tranche 5: workflows built by an agent, the org chart, sensors, agenda. */
function proactiveSteps(world: () => World): void {
  test("slice 5, 8. Minou builds a workflow, previewed then accepted", () =>
    proactive.acceptsAWorkflow(world()));
  test("slice 5, 1. launched by hand, each step in the runs", () =>
    proactive.launchesTheWorkflow(world()));
  test("slice 9. right click adds a block, the if leads yes or no", () =>
    addsABlockByRightClick(world()));
  test("slice 5, 7, 4. org chart, heartbeat, between agents, agenda", () =>
    proactive.organizesTheAgents(world()));
  test("slice 12. a card for a group, ticked, commented, moved", () =>
    tasks.managesACard(world()));
  test("slice 12. a second board for another project", () =>
    tasks.addsABoard(world()));
  test("slice 12. a space hidden then pinned back", () =>
    tasks.hidesASpace(world()));
  test("slice 12. a card named with # in a conversation", () =>
    tasks.mentionsACard(world()));
  test("slice 21. a goal launched, answered, checked and reached", () =>
    reachesAGoal(world()));
  test("slice 21. a card made a goal leaves the to-do", () =>
    makesACardAGoal(world()));
  test("slice 5, 3. a webhook sensor and the notifications", () =>
    proactive.addsASensor(world()));
}

/** Nothing went wrong unseen, and no secret reached a log. */
function checksTheLogs(world: World): void {
  // Only the free page's refused request and the broken artifact are expected.
  expect(
    world.problems.filter(
      (text) =>
        !text.includes(interfaces.pageProbe) &&
        !text.includes(artifacts.brokenProbe),
    ),
  ).toEqual([]);
  const logs = [...world.logs, world.server.logs()].join("");
  for (const secret of [API_KEY, "secret-1", "secret-agenda"]) {
    expect(logs).not.toContain(secret);
  }
  for (const call of world.fake.calls) {
    expect(call.userAgent).toMatch(/^felis/);
  }
}

/** Rooms, the settings of a workspace and of a room, and the tabs. */
function settingsSteps(world: () => World): void {
  test("rooms and categories: create, rename, move, delete", () =>
    rooms.managesRooms(world()));
  test("slice 25. a role made a team, then locked", () =>
    makesATeamOfARole(world()));
  test("slice 25. roles given from a page and a right click", () =>
    givesRoles(world()));
  test("slice 4: tabs and ⌘K search", () => tabs.opensTabsAndSearches(world()));
}

/** What opens a session, and what closes it. */
function sessionSteps(world: () => World): void {
  test("15. revoking a session", () => account.revokesASession(world()));
  test("slice 34. a phone linked by its QR code", () => linksAPhone(world()));
}

/** The steps follow "Parcours à tester" of docs/tranches/1.md, in order. */
describe("slice 1 in a real browser", () => {
  let world: World;

  beforeAll(async () => {
    world = await createWorld();
  });
  afterAll(async () => {
    await world?.close();
  });
  keepFailedScreens(() => world);

  test("2. warning when the address is not HTTPS", () =>
    install.warnsWithoutHttps(world));
  test("1, 3. setup link, account, photo and password", async () => {
    await install.createAccount(world);
  });
  test("4. tested provider, key in the vault", () =>
    install.testsAProvider(world));
  welcomeSteps(() => world);
  test("6. the workspace's agent, born in a chat", () =>
    welcome.bornInTheWorkspace(world));
  test("7. arrival in #général", () => install.arrivesInGeneral(world));
  test("8. Markdown answer", () => chat.streamsMarkdown(world));
  test("8. stopping an answer", () => chat.stopsAnAnswer(world));
  test("9. reload during an answer", () => chat.survivesAReload(world));
  test("9 bis. writing while it works, then replying", () =>
    chat.writesWhileWorkingAndReplies(world));
  test("10. second thread, separate context", () =>
    chat.keepsThreadsApart(world));
  test("10 bis. Agents space and private threads", () =>
    chat.opensPrivateThreads(world));
  test("a choice on Today answers the original conversation", () =>
    chat.answersFromToday(world));
  test("10 ter. unread avatar in the rail", () =>
    chat.stacksUnreadAnswers(world));
  test("11. editing the agent", () => chat.editsTheAgent(world));
  test("12. restart during an answer", () => chat.recoversFromARestart(world));
  test("14. nickname, photo and theme", () => account.editsTheProfile(world));
  test("14 bis. dressing up your cat", () => account.dressesOwnCat(world));
  sessionSteps(() => world);
  test("15. passkey as a second factor: add, delete, sign in", () =>
    account.managesPasskeys(world));
  test("13. phone size, by touch", () => account.worksOnAPhone(world));
  test("16. single-use recovery link", () =>
    account.recoversALostPassword(world));

  additionSteps(() => world);
  mcpSteps(() => world);
  subscriptionSteps(() => world);

  settingsSteps(() => world);
  proactiveSteps(() => world);
  memorySteps(() => world);
  personalSteps(() => world);
  codeSteps(() => world);
  test("slice 24. a computer added, woken, renamed, deleted", () =>
    managesAComputer(world));
  test("Today groups concurrent requests across conversations", () =>
    busyToday(world));
  test("slice 23. an update found, waited for, then installed", () =>
    updates.updatesTheInstance(world));
  test("slice 23. a failed update, tried again on a phone", () =>
    updates.retriesAFailedUpdate(world));
  test("no console error, no key in the logs", () => checksTheLogs(world));
});
