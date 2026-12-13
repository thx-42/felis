// Run before `pnpm dev` starts anything: Vite would otherwise stay up on its own.
import { parseEnv } from "../env.ts";
import { AppError } from "../errors.ts";
import { assertAddressFree } from "./address.ts";

try {
  await assertAddressFree(parseEnv(process.env).listen);
} catch (error) {
  if (!(error instanceof AppError)) throw error;
  process.stderr.write(`\n${error.message}\n\n`);
  process.exitCode = 1;
}
