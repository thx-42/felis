import "./zod-config.ts";
import { z } from "zod";

export { z } from "zod";
export * from "./a2ui.ts";
export * from "./agenda.ts";
export * from "./agent.ts";
export * from "./agent-change.ts";
export * from "./agent-hierarchy.ts";
export * from "./agent-talk.ts";
export * from "./appearance.ts";
export * from "./artifact.ts";
export * from "./board.ts";
export * from "./card.ts";
export * from "./chat.ts";
export * from "./computer.ts";
export * from "./computer-settings.ts";
export * from "./git-path.ts";
export * from "./goal.ts";
export * from "./goal-state.ts";
export * from "./library.ts";
export * from "./limits.ts";
export * from "./locale.ts";
export * from "./machine.ts";
export * from "./mcp.ts";
export * from "./mcp-api.ts";
export * from "./org.ts";
export * from "./presence.ts";
export * from "./project.ts";
export * from "./project-activity.ts";
export * from "./project-agents.ts";
export * from "./project-editor.ts";
export * from "./project-sessions.ts";
export * from "./provider.ts";
export * from "./push.ts";
export * from "./random-appearance.ts";
export * from "./room.ts";
export * from "./run.ts";
export * from "./safe.ts";
export * from "./sensor.ts";
export * from "./sensor-api.ts";
export * from "./session.ts";
export * from "./setup.ts";
export * from "./sidebar.ts";
export * from "./skill.ts";
export * from "./subscription.ts";
export * from "./tool.ts";
export * from "./vm.ts";
export * from "./workflow.ts";
export * from "./workflow-api.ts";
export * from "./workspace.ts";

export const healthSchema = z.object({
  status: z.literal("ok"),
  name: z.literal("felis"),
});

export type Health = z.infer<typeof healthSchema>;
export * from "./desktop.ts";
export * from "./grapheme.ts";
export * from "./host-screen.ts";
export * from "./memory.ts";
export * from "./project-files.ts";
export * from "./project-git.ts";
export * from "./stats.ts";
export * from "./text.ts";
export * from "./upload.ts";
export * from "./voice.ts";
