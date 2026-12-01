import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("canonical grants block browser workflow writes and booking numbers remain unique", async () => {
  const db = await createCanonicalDatabase();
  try {
    await db.query("SELECT setval('booking_number_seq', 999999, true)");
    const numbers = (await db.query("SELECT next_booking_number() AS first, next_booking_number() AS second")).rows[0];
    assert.ok(numbers.first.endsWith("-1000000"));
    assert.ok(numbers.second.endsWith("-1000001"));

    await db.exec("SET ROLE authenticated");
    await assert.rejects(db.exec("INSERT INTO payments(id) VALUES (NULL)"), /permission denied/);
    await assert.rejects(db.exec("UPDATE washer_settlements SET status='paid'"), /permission denied/);
    await assert.rejects(db.exec("SELECT find_washer_for_booking(NULL)"), /permission denied/);
  } finally {
    await db.exec("RESET ROLE;").catch(() => {});
    await db.close();
  }
});
