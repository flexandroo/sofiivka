// Local migration test (npm run db:local:test): applies every repo migration to PGlite,
// then runs the CRM / write-consistency scenarios against real SQL.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDatabase } from "./database.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const db = await createDatabase({ log: message => process.env.VERBOSE && console.log(message) });
if (process.argv[2] === "--migrate-only") {
  console.log(JSON.stringify({ status: "ok", migrations: "applied" }));
  process.exit(0);
}
// The pre-launch suites use artificial brand/category pairs. Only those fixtures
// opt out of the launch selection. The release suite runs the unmodified SQL.
if (/^(scenarios|[\w-]+-scenarios)\.mjs$/.test(process.argv[2] || "scenarios.mjs")) {
  await db.exec(`create or replace function public._storefront_visible(brand_id text, category_id text)
    returns boolean language sql immutable parallel safe set search_path = '' as $$ select true $$;
    create or replace view public._storefront_cards with (security_invoker = true) as
      select * from public.catalog_product_cards`);
}
const scenario = await import(pathToFileURL(path.resolve(here, process.argv[2] || "scenarios.mjs")).href);
await scenario.run(db);
