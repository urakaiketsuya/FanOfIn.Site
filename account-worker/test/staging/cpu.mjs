// Start during deployment propagation. Never persist request headers.
// Handled overloads are counted by the runner using the dedicated 503 header.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const tail = spawn(process.execPath, ["../node_modules/wrangler/bin/wrangler.js", "tail",
  "--format", "json", "-c", "wrangler.staging.jsonc"], { stdio: ["ignore", "pipe", "inherit"] });
const stop = () => tail.kill();
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
setTimeout(stop, 180000).unref();

let record = "";
for await (const line of createInterface({ input: tail.stdout })) {
  if (!record && !line.startsWith("{")) continue;
  record += line;
  if (line !== "}" && !line.startsWith("{\"")) continue;
  const trace = JSON.parse(record);
  record = "";
  const { eventTimestamp, cpuTime, wallTime, outcome, event } = trace;
  console.log(JSON.stringify({ version: trace.scriptVersion?.id, eventTimestamp, cpuTime, wallTime, outcome, status: event?.response?.status,
    unhandledD1Overload: trace.exceptions?.some(e => e.message.includes("D1 DB is overloaded")) }));
}
if (tail.exitCode) process.exitCode = tail.exitCode;
