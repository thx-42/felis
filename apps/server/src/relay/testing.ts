import { once } from "node:events";
import { type RequestOptions, request } from "node:http";
import type { Duplex } from "node:stream";
import { connect, type TLSSocket } from "node:tls";

/** The phone's end of a tunnel: TLS to the instance, then HTTP in it. */
export async function secure(raw: Duplex): Promise<TLSSocket> {
  const socket = connect({ socket: raw, rejectUnauthorized: false });
  socket.on("error", () => {});
  await once(socket, "secureConnect");
  return socket;
}

async function ask(socket: TLSSocket, options: RequestOptions, body?: string) {
  const asked = request({ createConnection: () => socket, ...options });
  // Cut after its answer, a connection kept open still reports it here.
  asked.on("error", () => {});
  asked.end(body);
  const [response] = await once(asked, "response");
  const bytes = Buffer.concat(await response.toArray());
  return { status: response.statusCode, bytes };
}

export async function send(socket: TLSSocket, path: string, body?: unknown) {
  const method = body === undefined ? "GET" : "POST";
  // Kept open after the answer, as a web view does.
  const headers = {
    "content-type": "application/json",
    connection: "keep-alive",
  };
  const options = { path, method, headers };
  const { status, bytes } = await ask(socket, options, JSON.stringify(body));
  return { status, body: bytes.length ? JSON.parse(bytes.toString()) : null };
}

export const get = async (socket: TLSSocket, path: string, headers = {}) =>
  (await ask(socket, { path, headers })).bytes;
