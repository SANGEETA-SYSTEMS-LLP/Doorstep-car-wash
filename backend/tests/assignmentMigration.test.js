import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("canonical assignment functions return offers and deny unauthorized actors", async () => {
  const db = await createCanonicalDatabase();
  try {
    assert.equal(
      (await db.query("SELECT pg_get_function_result('public.accept_booking_assignment(uuid)'::regprocedure) AS result")).rows[0].result,
      "jsonb",
    );
    await assert.rejects(
      db.query("SELECT supervisor_assign_washer(NULL, NULL, NULL)"),
      /Active supervisor account required/,
    );
    await assert.rejects(
      db.query("SELECT accept_booking_assignment(NULL)"),
      /Authentication required/,
    );
    assert.equal(
      (await db.query("SELECT has_function_privilege('authenticated','public.supervisor_assign_washer(uuid,uuid,uuid)','EXECUTE') AS allowed")).rows[0].allowed,
      false,
    );
  } finally {
    await db.close();
  }
});
