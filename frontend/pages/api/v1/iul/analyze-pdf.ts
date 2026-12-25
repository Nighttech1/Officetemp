import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { NextApiRequest, NextApiResponse } from "next";

// Keep backpressure from the API. A generic rewrite clones the full body.
export const config = { api: { bodyParser: false, externalResolver: true } };

export default function analyzePdf(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  if (!req.headers.authorization) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  if (Number(req.headers["content-length"]) > 155 * 1024 * 1024) {
    return res.status(413).json({ detail: "Запрос слишком большой" });
  }
  const target = process.env.API_PROXY_TARGET || "http://127.0.0.1:8005";
  const url = new URL("/api/v1/iul/analyze-pdf", target);
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  const upstream = send(url, {
    method: "POST",
    headers: {
      authorization: req.headers.authorization,
      "content-type": req.headers["content-type"] || "",
      ...(req.headers["content-length"] && { "content-length": req.headers["content-length"] }),
    },
  }, (reply) => {
    res.statusCode = reply.statusCode || 502;
    res.setHeader("Content-Type", reply.headers["content-type"] || "application/json");
    reply.on("error", () => res.destroy());
    reply.pipe(res);
  });
  upstream.setTimeout(180_000, () => upstream.destroy(new Error("Timeout")));
  upstream.on("error", () => {
    if (!res.headersSent && !res.destroyed) {
      res.status(502).json({ detail: "Сервис разбора PDF недоступен" });
    } else {
      res.destroy();
    }
  });
  req.on("error", () => upstream.destroy());
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}
