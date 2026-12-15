export type WebhookLimits = {
  /** Requests allowed per sensor in one window. */
  maxRequests?: number;
  windowMs?: number;
  /** How long a delivery id is remembered. */
  deliveryWindowMs?: number;
  maxDeliveries?: number;
};

type SensorState = {
  requests: number[];
  deliveries: Map<string, number>;
};

export type WebhookGuard = {
  admit(
    sensorId: string,
    deliveryKey: string | undefined,
    now: number,
  ): "ok" | "duplicate" | "limited";
};

const defaultWindowMs = 60_000;
const defaultMaxRequests = 60;
const defaultDeliveryWindowMs = 10 * 60_000;
const defaultMaxDeliveries = 1000;

function pruneDeliveries(state: SensorState, now: number): void {
  for (const [key, expiresAt] of state.deliveries) {
    if (expiresAt > now) break;
    state.deliveries.delete(key);
  }
}

export function createWebhookGuard(limits: WebhookLimits = {}): WebhookGuard {
  const windowMs = limits.windowMs ?? defaultWindowMs;
  const maxRequests = limits.maxRequests ?? defaultMaxRequests;
  const deliveryWindowMs = limits.deliveryWindowMs ?? defaultDeliveryWindowMs;
  const maxDeliveries = limits.maxDeliveries ?? defaultMaxDeliveries;
  const bySensor = new Map<string, SensorState>();

  const stateOf = (sensorId: string): SensorState => {
    let state = bySensor.get(sensorId);
    if (!state) {
      state = { requests: [], deliveries: new Map() };
      bySensor.set(sensorId, state);
    }
    return state;
  };

  return {
    admit: (sensorId, deliveryKey, now) => {
      const state = stateOf(sensorId);
      pruneDeliveries(state, now);
      if (deliveryKey !== undefined && state.deliveries.has(deliveryKey)) {
        return "duplicate";
      }
      const cutoff = now - windowMs;
      while ((state.requests[0] ?? Infinity) < cutoff) state.requests.shift();
      if (state.requests.length >= maxRequests) return "limited";
      state.requests.push(now);
      if (deliveryKey !== undefined) {
        state.deliveries.set(deliveryKey, now + deliveryWindowMs);
        while (state.deliveries.size > maxDeliveries) {
          const oldest = state.deliveries.keys().next().value;
          if (oldest === undefined) break;
          state.deliveries.delete(oldest);
        }
      }
      return "ok";
    },
  };
}
