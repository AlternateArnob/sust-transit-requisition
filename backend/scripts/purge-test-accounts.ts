// Deletes the Applicant and Department Head accounts that have no directory link (the test accounts
// from before the university directory) and everything hanging off them.
//
//   npm run purge:test-accounts            dry run: prints counts only, changes nothing
//   npm run purge:test-accounts -- --yes   deletes, in one transaction
//
// Super Admin, Transport In-Charge, Transport Administrator and every linked account are never touched.
import "dotenv/config";
import { db } from "../src/db/knex.js";
import { purgeTestAccounts } from "../src/services/purgeTestAccounts.js";

const apply = process.argv.slice(2).includes("--yes");

async function main(): Promise<number> {
  const [row] = (await db.raw("SELECT DATABASE() AS name"))[0] as { name: string }[];
  console.log(`Database: ${row?.name ?? "?"}`);
  console.log(apply ? "Mode: DELETE (--yes)" : "Mode: dry run (nothing is changed)");

  const result = await purgeTestAccounts({ apply });
  for (const [what, total] of Object.entries(result.counts)) {
    console.log(`  ${what.padEnd(18)} ${total}`);
  }
  if (result.blockers.length > 0) {
    console.error("Nothing was deleted:");
    for (const blocker of result.blockers) console.error(`  - ${blocker}`);
    return 1;
  }
  if (result.applied) console.log("Done: the rows above were deleted.");
  else if (result.counts.accounts === 0) console.log("Nothing to delete.");
  else console.log("Dry run only. Run again with --yes to delete these rows.");
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
