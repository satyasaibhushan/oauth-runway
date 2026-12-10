import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { BlockList, connect } from "node:net";
import { publicUrl } from "./input";

const reserved = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) reserved.addSubnet(ip, bits, "ipv4");

for (const [ip, bits] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) reserved.addSubnet(ip, bits, "ipv6");

const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");

async function resolvePublic(host: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const addresses = await new Promise<LookupAddress[]>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    void lookup(host, { all: true, order: "ipv4first" }).then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
  const address = addresses.find((item) => {
    if (item.family === 4) return !reserved.check(item.address, "ipv4");
    return globalIPv6.check(item.address, "ipv6") && !reserved.check(item.address, "ipv6");
  });
  if (!address) throw new Error("Public destination unavailable.");
  return address;
}

export async function readPublicPage(address: string, signal: AbortSignal, redirects = 4):
  Promise<{ url: string; content: string }> {
  signal = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
  signal.throwIfAborted();
  const url = publicUrl(address);
  if (!url) throw new Error("Invalid public page URL.");
  const ip = await resolvePublic(url.hostname, signal);
  signal.throwIfAborted();
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  const options: RequestOptions = {
    signal,
    agent: false,
    hostname: ip.address,
    servername: url.hostname,
    headers: {
      Host: url.host,
      "User-Agent": "Mozilla/5.0",
      Accept: "text/html,text/plain,text/markdown,application/markdown",
    },
  };
  const result = await new Promise<{ redirect?: string; content?: string }>((resolve, reject) => {
    const req = request(url, options, (res) => {
      res.on("error", reject);
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirects) {
        resolve({ redirect: res.headers.location });
        res.destroy();
        return;
      }
      if (code !== 200 || !/^(text\/|application\/(?:x-)?markdown)/i.test(res.headers["content-type"] || "")) {
        reject(new Error("Page text unavailable."));
        res.destroy();
        return;
      }
      let content = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        content += chunk;
        if (content.length > 1_500_000) {
          resolve({ content: content.slice(0, 1_500_000) });
          res.destroy();
        }
      });
      res.on("end", () => resolve({ content }));
    });
    req.on("error", reject);
    req.end();
  });
  if (result.redirect) return readPublicPage(new URL(result.redirect, url).href, signal, redirects - 1);
  return { url: url.href, content: result.content || "" };
}

// Chromium sends CONNECT through this loopback proxy. Resolve and pin the
// public address here so page redirects and subresources cannot reach private IPs.
export async function startBrowserProxy(signal: AbortSignal): Promise<{ url: string; close: () => void }> {
  signal.throwIfAborted();
  const sockets = new Set<ReturnType<typeof connect>>();
  const server = createServer((_req, res) => res.writeHead(403).end());
  const close = () => {
    for (const socket of sockets) socket.destroy();
    server.close();
    signal.removeEventListener("abort", close);
  };
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("connect", async (req, client, head) => {
    try {
      const authority = req.url || "";
      const target = /:443$/.test(authority) && publicUrl(`https://${authority}`);
      if (!target || authority.toLowerCase() !== `${target.hostname}:443`) {
        client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      const ip = await resolvePublic(target.hostname, signal);
      if (signal.aborted || client.destroyed) return;
      const upstream = connect({ host: ip.address, port: 443, family: ip.family });
      sockets.add(upstream);
      upstream.setTimeout(12_000, () => upstream.destroy());
      upstream.on("error", () => client.destroy());
      upstream.once("close", () => {
        sockets.delete(upstream);
        client.destroy();
      });
      client.once("close", () => upstream.destroy());
      upstream.once("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
    } catch {
      client.destroy();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  signal.addEventListener("abort", close, { once: true });
  if (signal.aborted) close();
  signal.throwIfAborted();
  const address = server.address();
  if (!address || typeof address === "string") {
    close();
    throw new Error("Browser proxy unavailable.");
  }
  return { url: `http://127.0.0.1:${address.port}`, close };
}

export type PublicProbeResponse = { status: number; location?: string; body?: string };
export type PublicProbeReader = (
  address: string, signal: AbortSignal, kind: "metadata" | "portal",
) => Promise<PublicProbeResponse>;

/** One credential-free HTTPS request. The probe owns the shared budget and follows redirects. */
export const readPublicProbe: PublicProbeReader = async (address, signal, kind) => {
  const url = publicUrl(address);
  if (!url || url.protocol !== "https:" || /#/.test(address)) throw new Error("Invalid public HTTPS URL.");
  const ip = await resolvePublic(url.hostname, signal);
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, {
      signal,
      agent: false,
      hostname: ip.address,
      servername: url.hostname,
      headers: {
        Host: url.host,
        Accept: kind === "metadata" ? "application/json,application/*+json" : "text/html",
      },
    }, (response) => {
      response.on("error", reject);
      const status = response.statusCode ?? 0;
      const result: PublicProbeResponse = { status, location: response.headers.location };
      const maxBytes = 64 * 1024;
      const contentType = response.headers["content-type"] ?? "";
      if (kind === "portal" || status < 200 || status >= 300 ||
          !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;|\s*$)/i.test(contentType) ||
          Number(response.headers["content-length"]) > maxBytes) {
        resolve(result);
        response.destroy();
        return;
      }
      let bytes = 0;
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          resolve(result);
          response.destroy();
        } else {
          chunks.push(chunk);
        }
      });
      response.on("end", () => {
        try { result.body = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
        catch { /* Invalid UTF-8 leaves no metadata. */ }
        resolve(result);
      });
    });
    request.on("error", reject);
    request.end();
  });
};
