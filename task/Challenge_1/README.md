# Challenge #1: Metrics with Prometheus and Grafana

Reference guide for the `obs-lab` Node.js project. It covers instrumenting the app, scraping with Prometheus, building a Grafana dashboard, and creating an alert rule. The "Resume Next Time" section is a quick checklist to get everything running again.

---

## What Was Built

```
Node.js app (localhost:3000)
   ├── /health   → health check
   ├── /         → hello message
   ├── /slow     → random delay 100–1500 ms
   ├── /flaky    → ~30% of requests return HTTP 500
   └── /metrics  → Prometheus metrics endpoint
          │
          ▼  scraped every 5s
Prometheus (localhost:9090)
          │
          ▼  data source
Grafana (localhost:3001)
   ├── Dashboard: requests/sec, % of 5xx, p95 latency
   └── Alert rule: High 5xx Error Rate (> 20%)
```

---

## Project Structure

```
obs-lab/
├── src/
│   └── app.js
├── prometheus.yml
├── docker-compose.yml
└── package.json
```

---

## Resume Next Time (Quick Start)

Use this checklist to bring the whole environment back up.

**1. Make sure Docker Desktop (or the Docker daemon) is running.**

**2. Terminal 1: start the Node.js app**

```bash
cd obs-lab
npm install        # only needed if node_modules is missing
npm start
```

**3. Terminal 2: start Prometheus and Grafana**

```bash
cd obs-lab
docker compose up -d
```

**4. Verify everything is up**

| Check                 | URL                                  | Expected                                      |
|-----------------------|--------------------------------------|-----------------------------------------------|
| App health            | http://localhost:3000/health         | `{"status":"ok 👌"}`                          |
| App metrics           | http://localhost:3000/metrics        | Shows `http_requests_total` and `http_request_duration_seconds` |
| Prometheus targets    | http://localhost:9090/targets        | `obs-lab-app` shows **1 / 1 up**              |
| Grafana               | http://localhost:3001                | Login page (`admin` / `admin`)                |

**5. Generate traffic** (see Section 8) and open your `obs-lab` dashboard in Grafana.

**6. When finished**

```bash
docker compose stop    # keeps containers and Grafana data
# or
docker compose down    # removes containers (Grafana dashboard and alert are LOST unless a volume is configured)
```

> **Tip:** To keep your Grafana dashboard and alert rule after `docker compose down`,
> add a volume (see "Optional: Persist Grafana Data" below).

---

## 1. Install `prom-client`

```bash
npm install prom-client
```

---

## 2. Instrument `src/app.js`

Adds default Node.js metrics, two custom HTTP metrics, and the `/metrics`, `/slow`, and `/flaky` endpoints.

- `http_requests_total` is a **counter** labeled by method, route, and status
- `http_request_duration_seconds` is a **histogram** labeled by method, route, and status

```javascript
const http = require("node:http");
const client = require("prom-client");

client.collectDefaultMetrics();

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
        })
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
```

---

## 3. Start and Verify the App

Restart the server after saving `src/app.js`. Press `Ctrl + C` first if an old instance is still running.

```bash
npm start
```

Verify in the browser:

| URL                              | Expected result                                              |
|----------------------------------|--------------------------------------------------------------|
| http://localhost:3000/health     | `{"status":"ok 👌"}`                                         |
| http://localhost:3000/flaky      | `200 OK` or `500 Internal Server Error` (about 30% fail)     |
| http://localhost:3000/metrics    | Exposes `http_requests_total` and `http_request_duration_seconds` |

---

## 4. Configure Prometheus (`prometheus.yml`)

```yaml
global:
  scrape_interval: 5s

scrape_configs:
  - job_name: "obs-lab-app"
    static_configs:
      - targets: ["host.docker.internal:3000"]
```

> `host.docker.internal` lets the Prometheus container reach the Node.js app
> running on your host machine.

---

## 5. Run Prometheus and Grafana (`docker-compose.yml`)

```yaml
services:
  prometheus:
    image: prom/prometheus:latest
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
    extra_hosts:
      - "host.docker.internal:host-gateway"

  grafana:
    image: grafana/grafana:latest
    ports:
      - "3001:3000"
    depends_on:
      - prometheus
```

Start the stack:

```bash
docker compose up -d
```

Confirm target health at http://localhost:9090/targets. `obs-lab-app` should show **1 / 1 up**.

### Optional: Persist Grafana Data

Add a named volume so dashboards, data sources, and alert rules survive `docker compose down`:

```yaml
services:
  prometheus:
    image: prom/prometheus:latest
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
    extra_hosts:
      - "host.docker.internal:host-gateway"

  grafana:
    image: grafana/grafana:latest
    ports:
      - "3001:3000"
    depends_on:
      - prometheus
    volumes:
      - grafana-data:/var/lib/grafana

volumes:
  grafana-data:
```

---

## 6. Create the Grafana Dashboard

1. Open http://localhost:3001 and log in (default: `admin` / `admin`)
2. Go to **Connections → Data sources → Add data source → Prometheus**
3. Set **URL** to `http://prometheus:9090`
4. Choose **Save & test**
5. Go to **Dashboards → New → New dashboard** and add 3 panels using **Code** mode:

**Panel 1: Requests per second**

```promql
sum(rate(http_requests_total[1m]))
```

**Panel 2: Percentage of 5xx responses**

```promql
100 * (sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])))
```

**Panel 3: p95 latency (seconds)**

```promql
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[1m])) by (le))
```

6. Save the dashboard (for example, as `obs-lab`)

---

## 7. Create the Alert Rule

Go to **Alerting → Alert rules → New alert rule** and configure:

| Setting                | Value                |
|------------------------|----------------------|
| Name                   | `High 5xx Error Rate`|
| Query (A)              | see below            |
| Threshold (C)          | `IS ABOVE 20`        |
| Folder                 | `obs-lab`            |
| Evaluation group       | `obs-lab`            |
| Evaluation interval    | `1m`                 |
| Pending period         | `1m`                 |

Query (A):

```promql
100 * (sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])))
```

Save the rule.

---

## 8. Generate Traffic and Trigger the Alert

**Combined traffic** keeps the 5xx rate around 15%, usually below the 20% threshold, so the alert should stay Normal:

```bash
for i in $(seq 1 300); do curl -s localhost:3000/flaky > /dev/null; curl -s localhost:3000/slow > /dev/null; done
```

**`/flaky`-only traffic** pushes the 5xx rate to about 30%, which triggers the alert:

```bash
for i in $(seq 1 300); do curl -s localhost:3000/flaky > /dev/null; sleep 0.3; done
```

### Expected Alert Lifecycle

| State       | Condition                                                          |
|-------------|--------------------------------------------------------------------|
| **Normal**  | 5xx rate is 20% or below                                           |
| **Pending** | 5xx rate is above 20%, waiting out the 1-minute pending period     |
| **Firing**  | 5xx rate stayed above 20% for the full 1-minute pending period     |

---

## Troubleshooting

| Problem                                          | Likely cause and fix                                                                 |
|--------------------------------------------------|--------------------------------------------------------------------------------------|
| Target shows **DOWN** in Prometheus              | The Node.js app is not running. Run `npm start` and re-check `/targets`.             |
| `host.docker.internal` not resolving (Linux)     | Confirm `extra_hosts: "host.docker.internal:host-gateway"` is in `docker-compose.yml`. |
| Grafana data source test fails                   | Use `http://prometheus:9090` (the service name), not `localhost`.                    |
| Panels show **No data**                          | Generate traffic first, wait about 30 seconds, then refresh.                         |
| Dashboard or alert gone after restart            | `docker compose down` removed the container. Use `docker compose stop`, or add the Grafana volume. |
| Port already in use                              | Another process is using 3000, 3001, or 9090. Stop it or change the port mapping.    |
| Alert never fires                                | Use the `/flaky`-only loop. Combined traffic stays below 20%.                        |

---

## Useful Commands

| Command                          | Purpose                                      |
|----------------------------------|----------------------------------------------|
| `npm start`                      | Start the Node.js app                        |
| `docker compose up -d`           | Start Prometheus and Grafana in the background |
| `docker compose ps`              | Show running containers                      |
| `docker compose logs -f prometheus` | Follow Prometheus logs                    |
| `docker compose stop`            | Stop containers, keeping their data          |
| `docker compose down`            | Remove containers (and unpersisted data)     |

---

## Key Concepts

- **Counter**: a value that only increases (`http_requests_total`); use `rate()` to get requests per second
- **Histogram**: records observations in buckets (`http_request_duration_seconds`); use `histogram_quantile()` to compute percentiles such as p95
- **Scrape interval**: how often Prometheus pulls `/metrics` from the app (5 seconds here)
- **`rate(...[1m])`**: per-second average increase over the last minute
- **Pending period**: how long a condition must stay true before an alert moves from Pending to Firing, which helps avoid noisy alerts from short spikes