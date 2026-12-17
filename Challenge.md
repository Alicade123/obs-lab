# Observability Lab Exercises

> 💡 **Project:** make a folder `obs-lab` and copy the Node app (`src/app.js`, `src/server.js`, `package.json`) from the earlier `ci-lab` exercises. Any small HTTP app works if you prefer your own. Run `npm install`, then `npm start` and check that `localhost:3000/health` answers.
>
> **Ports used:** app 3000, Grafana 3001, Prometheus 9090, Loki 3100, Jaeger UI 16686, Jaeger OTLP 4318.
>
> **How to work:** do the steps in order, tick the finish line before moving on, and keep one `docker-compose.yml` that grows from challenge to challenge. If you are stuck for more than 10 minutes, reach out to a colleague and ask the question, then ask for a review.

---

## Challenge 1: Metrics with Prometheus and Grafana

**Goal:** a Grafana dashboard that shows request rate, error percentage and 95th percentile latency of your app, plus an alert that fires when errors spike.

### Steps

1. Add two routes to the app: `/slow` (answers after a random delay of 100 to 1500 ms) and `/flaky` (returns status 500 about 30% of the time).
2. Install `prom-client`. Collect the default metrics and expose them on `GET /metrics`.
3. Create a counter for requests with labels for method, route and status, and a histogram for request duration in seconds. Update both when each response finishes.
4. Start the app, call every route a few times, and open `/metrics`. Find your two metrics in the output.
5. Write a `docker-compose.yml` with Prometheus and Grafana, and a `prometheus.yml` that scrapes your app every 5 seconds.
6. Open Prometheus at `localhost:9090`, go to **Status > Targets**, and make your app show as **UP**.
7. Generate traffic with a loop, for example: `for i in $(seq 1 300); do curl -s localhost:3000/flaky > /dev/null; curl -s localhost:3000/slow > /dev/null; done`
8. In Grafana (`localhost:3001`) add Prometheus as a data source. Build three panels: requests per second, percentage of 5xx responses, and p95 latency.
9. Create an alert rule: error percentage above 20% for 1 minute. Run the traffic loop again and watch it go from Normal to Pending to Firing.

### Done when

- [ ] Targets page shows your app as UP
- [ ] All three panels show live data after you run the loop
- [ ] Your alert has fired at least once

---

## Challenge 2: Logs with structured logging and Loki

**Goal:** your app writes one JSON log line per request, the logs land in Loki, and you can answer four questions about them in Grafana.

### Steps

1. Install `pino` and `pino-loki`.
2. Create a logger and replace `console.log`. For every request, log one line with: method, route, status, `duration_ms` and a `requestId` that you generate per request. Also send the id back in an `x-request-id` response header.
3. Make `/flaky` failures log at level `error` with a message, and requests slower than 1000 ms log at level `warn`.
4. Add Loki (`grafana/loki`, port 3100) to your Compose file. In Grafana, add a Loki data source with URL `http://loki:3100`.
5. Configure the `pino-loki` transport to push logs to Loki. Give the stream only two labels: `app` and `env`.
6. Run the traffic loop from Challenge 1. In Grafana open **Explore**, choose Loki, and run `{app="obs-lab"}`. Logs should appear.
7. Write LogQL queries that show:
   - (a) only error-level lines
   - (b) the number of errors per minute
   - (c) every line for one `requestId` copied from a response header
   - (d) only requests slower than 1000 ms
8. Put a logs panel (errors only) and an errors-per-minute graph on a dashboard and save it.

### Done when

- [ ] Logs from your app appear in Grafana Explore
- [ ] All four queries in step 7 return the right lines
- [ ] Your dashboard is saved with both panels

---

## Challenge 3: Traces with OpenTelemetry and Jaeger

**Goal:** see one request as a trace, find which step makes it slow, and jump from a log line to its trace.

### Steps

1. Run Jaeger and open its UI at `localhost:16686`. Expose ports 16686 and 4318 (see the hints for the image).
2. Install `@opentelemetry/sdk-node`, `@opentelemetry/auto-instrumentations-node` and `@opentelemetry/exporter-trace-otlp-http`.
3. Create `tracing.js` that starts the Node SDK with a service name, the auto-instrumentations, and an OTLP HTTP exporter pointing at `http://localhost:4318/v1/traces`.
4. Start the app with tracing loaded before your code: `node --require ./tracing.js src/server.js`.
5. Call `/health` and `/slow`. In Jaeger choose your service and click **Find Traces**. Open one trace.
6. Add a `/checkout` route with three fake steps: `validate`, `db-query` (about 100 ms) and `payment` (about 800 ms). Wrap each step in its own manual span using `@opentelemetry/api`, and add one attribute to each.
7. Call `/checkout`, open the trace, and read the waterfall. Which step takes the most time, and by what percentage of the whole request?
8. Make `payment` throw an error 20% of the time. Record the exception on its span and set the span status to error. Find a failed trace in Jaeger.
9. Connect traces and logs: add the current trace ID to every log line from Challenge 2. Then take a trace ID from a log line in Grafana and search for it in Jaeger.

### Done when

- [ ] A `/checkout` trace shows a parent span with three child spans
- [ ] A failed trace is marked with an error and shows the exception
- [ ] You opened a trace in Jaeger starting from a trace ID found in a Loki log line
