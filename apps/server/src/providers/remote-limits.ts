import { type AccountLimit, type LimitWindow, z } from "@felis/shared";

/** What a service says of an account's allowances, read with its own key. */
export type RemoteLimits = Pick<AccountLimit, "windows" | "balance">;

type Fetch = typeof fetch;

/** The documented addresses; other presets have no way to ask. */
const addresses = {
  // https://opencode.ai/docs/console/go
  "opencode-go": "https://opencode.ai/inference/go/v1/usage",
  // https://openrouter.ai/docs/api/reference/limits
  openrouter: "https://openrouter.ai/api/v1/key",
  // https://api-docs.deepseek.com/api/get-user-balance
  deepseek: "https://api.deepseek.com/user/balance",
} as const;

const goMeter = z.object({
  percent: z.number(),
  resetsAt: z.iso.datetime().nullable().optional(),
});

const goSchema = z.object({
  usage: z.object({
    rolling: goMeter,
    weekly: goMeter,
    monthly: goMeter,
  }),
});

const openrouterSchema = z.object({
  data: z.object({
    limit: z.number().nullable(),
    limit_remaining: z.number().nullable(),
    limit_reset: z.string().nullable().optional(),
  }),
});

const deepseekSchema = z.object({
  balance_infos: z.array(
    z.object({ currency: z.string(), total_balance: z.coerce.number() }),
  ),
});

const percent = (value: number) =>
  Math.min(100, Math.max(0, Math.round(value)));

function opencode(body: unknown): RemoteLimits {
  const { rolling, weekly, monthly } = goSchema.parse(body).usage;
  const window = (
    period: LimitWindow["period"],
    meter: z.infer<typeof goMeter>,
  ): LimitWindow => ({
    period,
    usedPercent: percent(meter.percent),
    resetsAt: meter.resetsAt ?? null,
  });
  return {
    windows: [
      window("fiveHours", rolling),
      window("week", weekly),
      window("month", monthly),
    ],
    balance: null,
  };
}

const resets = {
  daily: "day",
  weekly: "week",
  monthly: "month",
} as const;

/** A key without a spending limit has nothing to fill: no window. */
function openrouter(body: unknown): RemoteLimits {
  const { limit, limit_remaining, limit_reset } =
    openrouterSchema.parse(body).data;
  if (limit === null || limit_remaining === null) {
    return { windows: [], balance: null };
  }
  const period = resets[limit_reset as keyof typeof resets] ?? "total";
  const used = limit > 0 ? ((limit - limit_remaining) / limit) * 100 : 100;
  return {
    windows: [{ period, usedPercent: percent(used), resetsAt: null }],
    balance: { amount: limit_remaining, currency: "USD" },
  };
}

function deepseek(body: unknown): RemoteLimits {
  const info = deepseekSchema.parse(body).balance_infos[0];
  return {
    windows: [],
    balance: info
      ? { amount: info.total_balance, currency: info.currency }
      : null,
  };
}

const readers = { "opencode-go": opencode, openrouter, deepseek };

export function hasRemoteLimits(
  preset: string,
): preset is keyof typeof addresses {
  return preset in addresses;
}

/** The key leaves only in this request, to the service that gave it. */
export async function remoteLimits(
  preset: keyof typeof addresses,
  apiKey: string,
  fetcher: Fetch = fetch,
): Promise<RemoteLimits> {
  const response = await fetcher(addresses[preset], {
    headers: { authorization: `Bearer ${apiKey}`, "user-agent": "felis" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`${preset} answered ${response.status} to its usage`);
  }
  return readers[preset](await response.json());
}
