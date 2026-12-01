import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("canonical profile policies prevent self-promotion and recursive reads", async () => {
  const db = await createCanonicalDatabase();
  const ownId = "11111111-1111-4111-8111-111111111111";
  const otherId = "22222222-2222-4222-8222-222222222222";
  try {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'own@test.example','{}'),($2,'other@test.example','{}')", [ownId, otherId]);
    await db.exec(`SET request.jwt.claim.sub = '${ownId}'; SET ROLE authenticated;`);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM profiles")).rows[0].count, 1);
    await assert.rejects(db.exec("UPDATE profiles SET role='super_admin'"), /permission denied/);
    await assert.rejects(db.exec("UPDATE washers SET is_verified=true"), /permission denied/);
    await assert.rejects(db.exec("UPDATE customers SET total_spent=0"), /permission denied/);

    await db.exec("RESET ROLE; UPDATE profiles SET role='support' WHERE id='11111111-1111-4111-8111-111111111111'; SET ROLE authenticated;");
    assert.equal((await db.query("SELECT count(*)::int AS count FROM profiles")).rows[0].count, 2);
    await db.exec("RESET ROLE; UPDATE profiles SET is_active=false WHERE id='11111111-1111-4111-8111-111111111111'; SET ROLE authenticated;");
    assert.equal((await db.query("SELECT current_profile_role() AS role")).rows[0].role, null);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM profiles")).rows[0].count, 1);
  } finally {
    await db.exec("RESET ROLE;").catch(() => {});
    await db.close();
  }
});
