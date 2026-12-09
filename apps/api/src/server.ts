import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { Store } from "./db.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8793);
const dbPath = process.env.DB_PATH ?? path.resolve(here, "../../../data/frc.sqlite");
const webDist = process.env.WEB_DIST ?? path.resolve(here, "../../web/dist");

if (dbPath !== ":memory:") {
  const { mkdirSync } = await import("node:fs");
  mkdirSync(path.dirname(dbPath), { recursive: true });
}

const app = createApp({ store: new Store(dbPath), webDist, adminToken: process.env.ADMIN_TOKEN });
app.set("trust proxy", process.env.TRUST_PROXY === "1");
app.listen(port, process.env.HOST ?? "127.0.0.1", () => {
  console.log(`finetune-run-compare API on http://${process.env.HOST ?? "127.0.0.1"}:${port} (db ${dbPath})`);
});
