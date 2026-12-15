import { APICallError, type ModelMessage } from "ai";
import { type ExecuteDeps, type Job, streamStep } from "./execute.ts";
import type { JoinedImage } from "./images.ts";
import type { Screen } from "./screen-view.ts";

type Images = Map<string, JoinedImage[]>;
type Prompt = { instructions: string; messages: ModelMessage[] };

/** A provider that refuses the request outright: likely a text-only model. */
function refusesImages(error: unknown): boolean {
  if (!APICallError.isInstance(error)) return false;
  const status = error.statusCode ?? 0;
  return (
    status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status)
  );
}

/**
 * One model step that shows the joined images and the agent's screen. A model that cannot read them
 * makes the provider refuse the request: the step, and the rest of the run,
 * go on without them (the text still says an image was joined).
 */
export async function stepWithImages(
  deps: ExecuteDeps,
  job: Job,
  input: {
    prepared: Parameters<typeof streamStep>[2]["prepared"];
    signal: AbortSignal;
    images: { current: Images };
    screen: Screen;
    build: (images: Images, screen: Screen) => Prompt;
  },
) {
  const { prepared, signal, images, screen, build } = input;
  try {
    return await streamStep(deps, job, {
      prepared,
      prompt: build(images.current, screen),
      signal,
    });
  } catch (error) {
    const shown = images.current.size > 0 || screen.latest !== undefined;
    if (!shown || !refusesImages(error)) throw error;
    images.current = new Map();
    screen.imagesRefused = true;
    screen.latest = undefined;
    return streamStep(deps, job, {
      prepared,
      prompt: build(new Map(), screen),
      signal,
    });
  }
}
