// The container that replaces felis's own containers (D-237): born from the
// new image, it removes itself once done.
import { hostname } from "node:os";
import Docker from "dockerode";
import { pino } from "pino";
import { planSchema } from "./plan.ts";
import { replaceInstance } from "./replace.ts";

const logger = pino({ name: "felis-update" });
const docker = new Docker();
try {
  const plan = planSchema.parse(JSON.parse(process.env.FELIS_PLAN ?? ""));
  await replaceInstance(
    {
      docker,
      places: { data: "/data", backup: "/backup" },
      log: (message, detail) =>
        detail === undefined
          ? logger.info(message)
          : logger.error({ err: detail }, message),
    },
    plan,
  );
} catch (error) {
  // Docker starts it again: it then finishes bringing the old version back.
  logger.error({ err: error }, "The update stopped midway");
  process.exit(1);
}
await docker.getContainer(hostname()).remove({ force: true });
