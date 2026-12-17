import { type Delivery, deliverySchema } from "@felis/shared";

const deliveryKey = "felis.delivery";

/** While an agent works, when it reads a message: at its next step by default. */
export function readDelivery(
  storage: Storage | undefined = globalThis.localStorage,
): Delivery {
  return deliverySchema.catch("now").parse(storage?.getItem(deliveryKey));
}

export function writeDelivery(
  value: Delivery,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  storage?.setItem(deliveryKey, value);
}
