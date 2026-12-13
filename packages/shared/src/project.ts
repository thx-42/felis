import { z } from "zod";

/** A `{{vault:name}}` reference: secrets never sit in a project's config (D-139). */
const vaultReference = z
  .string()
  .regex(/^\{\{vault:[a-z0-9][a-z0-9_-]{0,63}\}\}$/);

const mebibyte = 1024 ** 2;
const gibibyte = 1024 ** 3;

export const projectSizeSchema = z.enum(["small", "medium", "large", "custom"]);

/** Resources of a project's environment (D-138). */
export type ProjectResources = {
  cpus: number;
  memoryBytes: number;
  diskBytes: number;
};

/** Small 2 CPU 4 GB 10 GB, medium 4 CPU 8 GB 20 GB, large 8 CPU 16 GB 40 GB. */
export const projectSizes: Record<
  "small" | "medium" | "large",
  ProjectResources
> = {
  small: { cpus: 2, memoryBytes: 4 * gibibyte, diskBytes: 10 * gibibyte },
  medium: { cpus: 4, memoryBytes: 8 * gibibyte, diskBytes: 20 * gibibyte },
  large: { cpus: 8, memoryBytes: 16 * gibibyte, diskBytes: 40 * gibibyte },
};

/** The Git credential, kept as a vault reference (D-139). */
const gitCredential = vaultReference.optional();

/** The language a blank project starts with: its tools and a small program (D-182). */
export const projectStarterSchema = z.enum([
  "vue-ts",
  "react-ts",
  "node",
  "web",
  "python",
  "rust",
  "c",
  "go",
]);

/**
 * Where a project's first setup stands: its template, then its packages
 * (D-223). `none` is a project that was never set up, or before any start.
 */
export const projectSetupSchema = z.object({
  state: z.enum(["none", "preparing", "dependencies", "done", "failed"]),
  /** What went wrong, from the tool's own output; empty otherwise. */
  detail: z.string().max(2000),
  /** The end of what the setup printed so far, for the page to show. */
  log: z.string().max(4000),
});

/** Where the repository comes from: a blank project or a clone. */
export const projectSourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("empty"),
    credential: gitCredential,
    /** Written once, at the first start, into a folder with no file yet. */
    starter: projectStarterSchema.optional(),
  }),
  z.object({
    kind: z.literal("clone"),
    url: z.string().url().max(500),
    credential: gitCredential,
  }),
]);

export const projectStateSchema = z.enum([
  "stopped",
  "starting",
  "running",
  "stopping",
  "archived",
  "error",
]);

export const projectName = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9][a-z0-9-]*$/);

const environmentVariableName = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/);

/** The command « Lancer » types in a terminal (14b). */
const runCommand = z.string().min(1).max(500);

/** The smallest share: a quarter of a CPU and 256 MB, enough for a static site. */
export const customLimits = {
  minCpus: 0.25,
  maxCpus: 32,
  minMemoryBytes: 256 * mebibyte,
  maxMemoryBytes: 64 * gibibyte,
  minDiskBytes: gibibyte,
  maxDiskBytes: 500 * gibibyte,
} as const;

export const customResourcesSchema = z.strictObject({
  /** In quarters of a CPU. */
  cpus: z
    .number()
    .min(customLimits.minCpus)
    .max(customLimits.maxCpus)
    .multipleOf(0.25),
  memoryBytes: z
    .int()
    .min(customLimits.minMemoryBytes)
    .max(customLimits.maxMemoryBytes),
  diskBytes: z
    .int()
    .min(customLimits.minDiskBytes)
    .max(customLimits.maxDiskBytes),
});

export const projectSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  machineId: z.string(),
  name: projectName,
  source: projectSourceSchema,
  size: projectSizeSchema,
  cpus: z.number().positive(),
  memoryBytes: z.number().int().positive(),
  diskBytes: z.number().int().positive(),
  /** Minutes without use before the environment stops; null means never. */
  idleMinutes: z.number().int().nullable(),
  /** Last known activity (start, command, file); null when it was never used. */
  lastActiveAt: z.string().nullable(),
  localNetwork: z.boolean(),
  /** Environment variables, as vault references: visible to the project's agents. */
  variables: z.record(environmentVariableName, vaultReference),
  /** The command « Lancer » runs; null means detected from package.json. */
  runCommand: runCommand.nullable(),
  /** The command « Problèmes » runs; null means detected from package.json. */
  checkCommand: runCommand.nullable(),
  state: projectStateSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const projectsSchema = z.object({
  projects: z.array(projectSchema),
});

export const createProjectSchema = z
  .strictObject({
    name: projectName,
    /** A machine to run on, or `vm`: a VM of its own at a boat.dev account (D-149). */
    machineId: z.string().optional(),
    vm: z
      .strictObject({
        accountId: z.string().min(1),
        /** The SSH key felis connects with, from the clicker's vault. */
        keyRef: vaultReference,
      })
      .optional(),
    source: projectSourceSchema,
    size: projectSizeSchema,
    custom: customResourcesSchema.optional(),
    /** 15, 60 or 240 minutes, or null to never stop. */
    idleMinutes: z
      .union([z.literal(15), z.literal(60), z.literal(240), z.null()])
      .default(60),
  })
  .superRefine((input, context) => {
    if ((input.machineId === undefined) === (input.vm === undefined)) {
      context.addIssue({
        code: "custom",
        path: ["machineId"],
        message: "either a machine or a VM account",
      });
    }
    if (input.size === "custom" && input.custom === undefined) {
      context.addIssue({
        code: "custom",
        path: ["custom"],
        message: "required for a custom size",
      });
    }
  });

export const updateProjectSchema = z
  .strictObject({
    name: projectName.optional(),
    size: projectSizeSchema.optional(),
    custom: customResourcesSchema.optional(),
    idleMinutes: z
      .union([z.literal(15), z.literal(60), z.literal(240), z.null()])
      .optional(),
    localNetwork: z.boolean().optional(),
    variables: z.record(environmentVariableName, vaultReference).optional(),
    /** null goes back to the detected command. */
    runCommand: runCommand.nullable().optional(),
    /** null goes back to the detected command. */
    checkCommand: runCommand.nullable().optional(),
    /** The Git key of the project; null takes it away. */
    credential: vaultReference.nullable().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, "nothing to change");

/** The command « Lancer » runs: the project's own, or one detected in package.json. */
export const projectRunCommandSchema = z.object({
  command: runCommand.nullable(),
  detected: z.boolean(),
});

/** One error or warning the check command printed, its path relative to /workspace. */
export const projectProblemSchema = z.object({
  path: z.string(),
  line: z.int().min(1),
  column: z.int().min(1),
  severity: z.enum(["error", "warning"]),
  message: z.string(),
  /** The tool that printed it: tsc, eslint, biome, or the generic format. */
  source: z.string(),
});

/** What the check command found; `command` is null when there is none to run. */
export const projectProblemsSchema = z.object({
  command: runCommand.nullable(),
  problems: z.array(projectProblemSchema),
  /** More problems than shown (500 at most). */
  truncated: z.boolean(),
  /** The command did not end within its time. */
  timedOut: z.boolean(),
});

/** A TCP port listening in the project's container. */
export const projectPortSchema = z.object({
  port: z.int().min(1).max(65535),
  address: z.string(),
});

/** The files a person touched lately, to offer them in a message (D-224). */
export const projectRecentFilesSchema = z.object({
  files: z.array(z.string()).max(20),
});

export const projectPortsSchema = z.object({
  ports: z.array(projectPortSchema),
});

/** The port of a running project to preview (D-170). */
export const projectPreviewOpenSchema = z.strictObject({
  port: z.number().int().min(1).max(65_535),
});

/** Where the preview opens: a one-minute entry address, and its origin. */
export const projectPreviewSchema = z.object({
  url: z.url(),
  origin: z.url(),
});

/** Deleting a project needs its name typed again (D-137). */
export const deleteProjectSchema = z.strictObject({ confirm: z.string() });

export type ProjectSize = z.infer<typeof projectSizeSchema>;
export type ProjectSource = z.infer<typeof projectSourceSchema>;
export type ProjectState = z.infer<typeof projectStateSchema>;
/** The actions a project declares for `mise run`, such as dev, test or lint (D-182). */
export const projectTasksSchema = z.object({
  tasks: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      /** What to type in the terminal to run it. */
      command: z.string(),
    }),
  ),
});

export type ProjectTasks = z.infer<typeof projectTasksSchema>;
export type ProjectStarter = z.infer<typeof projectStarterSchema>;
export type Project = z.infer<typeof projectSchema>;
export type ProjectProblem = z.infer<typeof projectProblemSchema>;
export type ProjectProblems = z.infer<typeof projectProblemsSchema>;
export type CreateProject = z.infer<typeof createProjectSchema>;
export type UpdateProject = z.infer<typeof updateProjectSchema>;
export type DeleteProject = z.infer<typeof deleteProjectSchema>;
export type ProjectRunCommand = z.infer<typeof projectRunCommandSchema>;
export type ProjectPort = z.infer<typeof projectPortSchema>;
export type ProjectPorts = z.infer<typeof projectPortsSchema>;
export type ProjectSetup = z.infer<typeof projectSetupSchema>;
export type ProjectPreview = z.infer<typeof projectPreviewSchema>;
