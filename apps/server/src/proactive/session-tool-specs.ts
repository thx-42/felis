import type { Locale } from "@felis/shared";
import { z } from "zod";
import { perLocale, translate } from "../i18n/i18n.ts";

export const sessionToolNames = [
  "list_recent_sessions",
  "read_thread",
  "resume_thread",
] as const;

export const listSessionsInput = z.object({
  limit: z.int().min(1).max(20).optional(),
  onlyOpen: z.boolean().optional(),
});

export const readThreadInput = z.object({
  threadId: z.string().min(1),
  limit: z.int().min(1).max(40).optional(),
});

export const resumeThreadInput = z.object({
  threadId: z.string().min(1),
  note: z.string().trim().min(1).max(600),
});

export const sessionToolSpecs = perLocale((locale: Locale) => ({
  list_recent_sessions: {
    description: translate(locale, "runs:tools.listRecentSessions"),
    inputSchema: listSessionsInput,
  },
  read_thread: {
    description: translate(locale, "runs:tools.readThread"),
    inputSchema: readThreadInput,
  },
  resume_thread: {
    description: translate(locale, "runs:tools.resumeThread"),
    inputSchema: resumeThreadInput,
  },
}));
