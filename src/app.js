const http = require("node:http");
const client = require("prom-client");

// Collect default Node.js metrics
client.collectDefaultMetrics();

// Custom metrics
const httpRequestsTotal = new client.Counter({
  name: "http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status"],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Duration of HTTP requests in seconds",
  labelNames: ["method", "route", "status"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 1.5, 2],
});

function add(a, b) {
  return a + b;
}

function createApp() {
  return http.createServer(async (req, res) => {
    const start = process.hrtime.bigint();
    const route = req.url || "/";

    // Record metrics when the response finishes
    res.on("finish", () => {
      const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
      const labels = {
        method: req.method,
        route,
        status: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      httpRequestDurationSeconds.observe(labels, durationSeconds);
    });

    if (route === "/metrics") {
      res.setHeader("Content-Type", client.register.contentType);
      res.end(await client.register.metrics());
      return;
    }

    res.setHeader("Content-Type", "application/json");

    if (route === "/health") {
      res.end(JSON.stringify({ status: "ok 👌" }));
    } else if (route === "/") {
      res.end(
        JSON.stringify({
          message: "Hello from my CI/CD pipeline!",
          version: process.env.APP_VERSION || "dev",
        }),
      );
    } else if (route === "/slow") {
      const delay = Math.floor(Math.random() * (1500 - 100 + 1)) + 100;
      setTimeout(() => {
        res.end(JSON.stringify({ status: "ok", delay_ms: delay }));
      }, delay);
    } else if (route === "/flaky") {
      if (Math.random() < 0.3) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: "Internal Server Error" }));
      } else {
        res.end(JSON.stringify({ status: "ok" }));
      }
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "Page not found" }));
    }
  });
}

module.exports = { add, createApp };
