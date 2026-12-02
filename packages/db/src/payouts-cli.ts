/**
 * What we owe referrers, and recording that you've paid them.
 *   npm run payouts -- list            every unpaid payout (name, email, amount)
 *   npm run payouts -- paid <id>       after you've sent the money (UPI/bank), mark that payout as paid
 * Automatic payouts (RazorpayX) come later, after the legal/CA check.
 */
import { config } from "dotenv";
config({ path: "../../.env" });
import { createDb, markPayoutPaid, pendingPayouts } from "./index";

async function main() {
  const [cmd, id] = process.argv.slice(2);
  const db = createDb();
  if (cmd === "paid") {
    if (!id) throw new Error("Usage: npm run payouts -- paid <payout-id>");
    console.log((await markPayoutPaid(db, id)) ? "✓ marked as paid" : "No unpaid payout with that id");
  } else {
    const rows = await pendingPayouts(db);
    if (!rows.length) console.log("Nothing owed right now.");
    let total = 0;
    for (const r of rows) {
      total += r.amountPaise;
      console.log(`${r.id}  ₹${(r.amountPaise / 100).toFixed(2).padStart(9)}  ${r.name} <${r.email}>  since ${r.createdAt.toISOString().slice(0, 10)}`);
    }
    if (rows.length) console.log(`Total owed: ₹${(total / 100).toFixed(2)}`);
  }
  process.exit(0);
}
main().catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exit(1); });
