# To spin everything back up next time and see your app, Prometheus target, Grafana dashboard, and alert rule

1. Start the Stack
Make sure Docker Desktop is running.

Terminal 1 — start the Node.js app:

```PowerShell
cd "D:\Specialization Trainigs\obs-lab"
npm start
```

Terminal 2 — start Prometheus and Grafana:

```PowerShell
cd "D:\Specialization Trainigs\obs-lab"
docker compose up -d
```

2. Verify Everything Is Up
App health: http://localhost:3000/health → {"status":"ok 👌"}

App metrics: http://localhost:3000/metrics → shows http_requests_total and http_request_duration_seconds

Prometheus targets: http://localhost:9090/targets → obs-lab-app shows 1 / 1 up

Grafana: http://localhost:3001 (admin / admin)

3. Generate Traffic to Populate Graphs & Alerts
Run the /flaky-only loop in Git Bash (keeps 5xx rate ~30% so the alert fires):

```Bash
for i in $(seq 1 300); do curl -s localhost:3000/flaky > /dev/null; sleep 0.3; done
```
Then open your obs-lab dashboard and check Alerting → Alert rules → High 5xx Error Rate.

4. Shut Down Safely (Keep Your Dashboard & Alert)
When you're done, use:

```PowerShell
docker compose stop
```
(Avoid docker compose down unless you add a named volume to docker-compose.yml, otherwise Grafana deletes your saved dashboard and alert rule when the container is removed.)

