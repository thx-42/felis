import { z } from "zod";
import { AppError } from "../../errors.ts";
import type { GatewayAdapterContext, GatewayFile } from "../types.ts";

export const WHATSAPP_GRAPH_URL = "https://graph.facebook.com/v21.0";

const mediaUploadSchema = z.object({ id: z.string().min(1) });

const mediaInfoSchema = z.object({ url: z.string().min(1) });

/** Fetches a media's temporary URL, then its bytes, both with the access token. */
export async function downloadCloudMedia(
  context: GatewayAdapterContext,
  mediaId: string,
  doFetch: typeof fetch,
): Promise<Uint8Array> {
  const accessToken = context.resolveSecret("accessToken");
  const infoResponse = await doFetch(
    `${WHATSAPP_GRAPH_URL}/${encodeURIComponent(mediaId)}`,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (!infoResponse.ok) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error(
        `WhatsApp Cloud media info responded ${infoResponse.status}`,
      ),
    });
  }
  let payload: unknown;
  try {
    payload = await infoResponse.json();
  } catch (error) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: error,
    });
  }
  const parsed = mediaInfoSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: parsed.error,
    });
  }
  // The access token only goes to Meta's own media servers, over HTTPS.
  const mediaUrl = new URL(parsed.data.url);
  if (
    mediaUrl.protocol !== "https:" ||
    !/(^|\.)(fbsbx|facebook|whatsapp)\.(com|net)$/.test(mediaUrl.hostname)
  ) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error("WhatsApp Cloud media URL is not on Meta's servers"),
    });
  }
  const mediaResponse = await doFetch(parsed.data.url, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!mediaResponse.ok) {
    throw new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
      cause: new Error(
        `WhatsApp Cloud media download responded ${mediaResponse.status}`,
      ),
    });
  }
  return new Uint8Array(await mediaResponse.arrayBuffer());
}

async function uploadCloudMedia(
  context: GatewayAdapterContext,
  phoneNumberId: string,
  file: GatewayFile,
  doFetch: typeof fetch,
): Promise<string> {
  const accessToken = context.resolveSecret("accessToken");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append(
    "file",
    new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }),
    file.name,
  );
  const response = await doFetch(
    `${WHATSAPP_GRAPH_URL}/${encodeURIComponent(phoneNumberId)}/media`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
      body: form,
    },
  );
  if (!response.ok) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: new Error(`WhatsApp Cloud media API responded ${response.status}`),
    });
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: error,
    });
  }
  const parsed = mediaUploadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: parsed.error,
    });
  }
  return parsed.data.id;
}

/** Uploads media, then sends it as a native image or document. */
export async function sendCloudFile(
  context: GatewayAdapterContext,
  phoneNumberId: string,
  to: string,
  file: GatewayFile,
  doFetch: typeof fetch,
): Promise<void> {
  const image = file.mimeType === "image/png" || file.mimeType === "image/jpeg";
  const mediaId = await uploadCloudMedia(context, phoneNumberId, file, doFetch);
  const accessToken = context.resolveSecret("accessToken");
  const response = await doFetch(
    `${WHATSAPP_GRAPH_URL}/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        ...(image
          ? { type: "image", image: { id: mediaId } }
          : {
              type: "document",
              document: { id: mediaId, filename: file.name },
            }),
      }),
    },
  );
  if (!response.ok) {
    throw new AppError("GATEWAY_SEND_FAILED", "common:errors.internal", {
      cause: new Error(`WhatsApp Cloud API responded ${response.status}`),
    });
  }
}
