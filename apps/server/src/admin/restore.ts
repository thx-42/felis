import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { defaultLocale } from "@felis/shared";
import { parseEnv } from "../env.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { assertAddressFree } from "../instance/address.ts";
import { restoreExport } from "../instance/backup/restore.ts";

/** Asked, never an argument: it would stay in the shell's history. */
async function askPassphrase(): Promise<string> {
  const lines = createInterface({ input: process.stdin });
  process.stderr.write(translate(defaultLocale, "api:restore.passphrase"));
  try {
    return await lines.question("");
  } finally {
    lines.close();
  }
}

try {
  const { dataDir, vaultKey, listen } = parseEnv(process.env);
  const [file] = process.argv.slice(2).filter((value) => value !== "--");
  if (file === undefined) {
    throw new AppError("NO_FILE", "api:restore.noFile");
  }
  await assertAddressFree(listen);
  await restoreExport({
    file: resolve(process.env.INIT_CWD ?? "", file),
    passphrase: await askPassphrase(),
    dataDir,
    vaultKey,
  });
  process.stdout.write(translate(defaultLocale, "api:restore.done"));
} catch (error) {
  if (!(error instanceof AppError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
