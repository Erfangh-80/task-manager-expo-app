const http = require("node:http");
const https = require("node:https");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const apiTarget = new URL(
  process.env.TASKFLOW_API_PROXY_TARGET ?? "http://127.0.0.1:3000",
);
const originalEnhanceMiddleware = config.server.enhanceMiddleware;

config.server.enhanceMiddleware = (middleware, server) => {
  const enhancedMiddleware = originalEnhanceMiddleware(middleware, server);

  return (request, response, next) => {
    const requestUrl = new URL(request.url ?? "/", "http://metro.local");
    const isApiRequest =
      requestUrl.pathname === "/health" ||
      requestUrl.pathname === "/api" ||
      requestUrl.pathname.startsWith("/api/");

    if (!isApiRequest) {
      return enhancedMiddleware(request, response, next);
    }

    const headers = { ...request.headers, host: apiTarget.host };
    // The proxy is same-origin from the browser's perspective; let the API
    // handle the request without applying browser CORS checks to the preview
    // host, which is intentionally not a production API origin.
    delete headers.origin;
    delete headers.referer;

    const proxyRequest = (apiTarget.protocol === "https:" ? https : http).request(
      {
        protocol: apiTarget.protocol,
        hostname: apiTarget.hostname,
        port: apiTarget.port || undefined,
        method: request.method,
        path: `${requestUrl.pathname}${requestUrl.search}`,
        headers,
      },
      (proxyResponse) => {
        response.writeHead(proxyResponse.statusCode ?? 502, proxyResponse.headers);
        proxyResponse.pipe(response);
      },
    );

    proxyRequest.on("error", () => {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      const body = JSON.stringify({
        error: {
          code: "API_PROXY_UNAVAILABLE",
          message: "The TaskFlow API proxy could not reach its configured backend.",
        },
      });

      response.writeHead(502, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(body),
      });
      response.end(body);
    });

    request.on("aborted", () => proxyRequest.destroy());
    response.on("close", () => {
      if (!response.writableEnded) {
        proxyRequest.destroy();
      }
    });
    request.pipe(proxyRequest);
  };
};

module.exports = config;
