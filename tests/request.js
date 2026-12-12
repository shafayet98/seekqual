import { IncomingMessage, ServerResponse } from "node:http";
import { Duplex } from "node:stream";

// Exercise the actual Express middleware without opening a network port.
export function request(
  app,
  method,
  path,
  { body, headers = {}, cookie } = {},
) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, done) {
        done();
      },
    });
    Object.defineProperty(socket, "remoteAddress", { value: "127.0.0.1" });
    const req = new IncomingMessage(socket);
    req.method = method;
    req.url = path;
    req.httpVersion = "1.1";
    const binary = Buffer.isBuffer(body);
    const payload =
      body === undefined
        ? null
        : binary
          ? body
          : Buffer.from(JSON.stringify(body));
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
    );
    req.headers = {
      host: "seekquel.test",
      ...(cookie ? { cookie } : {}),
      ...(payload
        ? {
            "content-type": binary
              ? "application/octet-stream"
              : "application/json",
            "content-length": String(payload.length),
          }
        : {}),
      ...normalizedHeaders,
    };
    req.rawHeaders = Object.entries(req.headers).flatMap(([key, value]) => [
      key,
      value,
    ]);
    const res = new ServerResponse(req);
    res.on("error", reject);
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks);
      let json;
      try {
        json = JSON.parse(body.toString());
      } catch {}
      res.finished = true;
      res.emit("finish");
      const responseHeaders = res.getHeaders();
      if (typeof responseHeaders["set-cookie"] === "string")
        responseHeaders["set-cookie"] = [responseHeaders["set-cookie"]];
      resolve({ status: res.statusCode, headers: responseHeaders, body, json });
      socket.destroy();
      return res;
    };
    req.on("error", reject);
    app.handle(req, res);
    if (payload) req.push(payload);
    req.push(null);
  });
}

export async function multipart(fields = {}, image) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (image)
    form.set("image", new Blob([image], { type: "image/jpeg" }), "page.jpg");
  const req = new Request("http://seekquel.test", {
    method: "POST",
    body: form,
  });
  return {
    body: Buffer.from(await req.arrayBuffer()),
    headers: { "content-type": req.headers.get("content-type") },
  };
}
export const cookieFrom = (response) =>
  response.headers["set-cookie"]?.map((c) => c.split(";")[0]).join("; ");
