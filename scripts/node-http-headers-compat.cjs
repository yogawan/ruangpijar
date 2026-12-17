// Compatibility shim for Node.js 27+, where IncomingMessage.headers is created
// with a null prototype (Object.create(null)). Next.js 16 server code calls
// headers.hasOwnProperty(...), which throws "hasOwnProperty is not a function".
//
// This preload runs before Next.js and normalizes incoming request headers to a
// plain object with Object.prototype when needed. It is a no-op on Node <= 26.
const http = require("node:http");
const https = require("node:https");

function patchCreateServer(module) {
  const originalCreateServer = module.createServer;
  if (
    typeof originalCreateServer !== "function" ||
    originalCreateServer.__ruangpijarHeadersPatched
  ) {
    return;
  }

  const patchedCreateServer = function createServer(...args) {
    const listenerIndex = args.findIndex((arg) => typeof arg === "function");

    if (listenerIndex !== -1) {
      const listener = args[listenerIndex];
      args[listenerIndex] = function normalizedHeadersListener(req, res) {
        if (req.headers && typeof req.headers.hasOwnProperty !== "function") {
          req.headers = { ...req.headers };
        }
        return listener.call(this, req, res);
      };
    }

    return originalCreateServer.apply(this, args);
  };

  patchedCreateServer.__ruangpijarHeadersPatched = true;
  module.createServer = patchedCreateServer;
}

patchCreateServer(http);
patchCreateServer(https);
