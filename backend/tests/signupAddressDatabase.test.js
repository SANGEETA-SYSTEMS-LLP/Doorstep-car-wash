import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("customer signup saves complete valid addresses and ignores invalid locations", async () => {
  const db = await createCanonicalDatabase();
  try {
    const address = { address: "123 Test Street, Bhubaneswar", latitude: 20.29, longitude: 85.82, city: "Bhubaneswar", state: "Odisha", postalCode: "751001", flatNumber: "A-2" };
    const inputs = [
      { requested_role: "customer", signup_address: address },
      { requested_role: "washer", signup_address: address },
      { signup_address: { ...address, latitude: "bad" } },
      { signup_address: { ...address, latitude: 120 } },
      { signup_address: { ...address, postalCode: "bad" } },
      {},
    ];
    for (let i = 0; i < inputs.length; i += 1) {
      const id = `11111111-1111-4111-8111-${String(i + 1).padStart(12, "0")}`;
      await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)", [id, `signup${i}@test.example`, JSON.stringify(inputs[i])]);
    }

    const { rows } = await db.query("SELECT * FROM customer_addresses ORDER BY created_at, customer_id");
    assert.equal(rows.length, 3);
    assert.ok(rows.every(row => row.address_line === address.address));
    const mappedAddress = rows.find(row => row.latitude !== null);
    assert.equal(mappedAddress.flat_number, "A-2");
    assert.equal(mappedAddress.is_default, true);
    assert.equal(mappedAddress.latitude, address.latitude);
    assert.equal(rows.filter(row => row.latitude === null).length, 2);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM customers")).rows[0].count, 6);
  } finally {
    await db.close();
  }
});
