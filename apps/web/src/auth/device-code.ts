import { z } from "@felis/shared";

const deviceStatusSchema = z.object({
  user_code: z.string(),
  status: z.enum(["pending", "approved", "denied"]),
  client_id: z.string().optional(),
});

export type DeviceStatus = z.infer<typeof deviceStatusSchema>;

export function normalizeCode(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export async function claimCode(code: string): Promise<DeviceStatus> {
  const response = await fetch(
    `/api/auth/device?user_code=${encodeURIComponent(code)}`,
    { credentials: "include" },
  );
  if (!response.ok) throw new Error(`device claim failed: ${response.status}`);
  return deviceStatusSchema.parse(await response.json());
}

export async function sendDecision(
  userCode: string,
  approve: boolean,
): Promise<void> {
  const action = approve ? "approve" : "deny";
  const response = await fetch(`/api/auth/device/${action}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userCode }),
  });
  if (!response.ok)
    throw new Error(`device ${action} failed: ${response.status}`);
}
