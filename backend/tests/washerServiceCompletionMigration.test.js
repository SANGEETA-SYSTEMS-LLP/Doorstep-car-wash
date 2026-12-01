import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("canonical service validation releases washers and increments completed jobs once", async () => {
  const db = await createCanonicalDatabase();
  const ids = {
    customer: "11111111-1111-4111-8111-111111111111",
    user1: "22222222-2222-4222-8222-222222222222",
    user2: "33333333-3333-4333-8333-333333333333",
    washer1: "44444444-4444-4444-8444-444444444444",
    washer2: "55555555-5555-4555-8555-555555555555",
    vehicle: "66666666-6666-4666-8666-666666666666",
    service: "77777777-7777-4777-8777-777777777777",
    package: "88888888-8888-4888-8888-888888888888",
    booking1: "99999999-9999-4999-8999-999999999999",
    booking2: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  };
  const q = value => `'${value}'`;
  try {
    await db.exec(`
      INSERT INTO auth.users(id,email,raw_user_meta_data,raw_app_meta_data) VALUES
        (${q(ids.customer)},'customer@test.example','{}','{}'),
        (${q(ids.user1)},'washer1@test.example','{}','{"role":"washer"}'),
        (${q(ids.user2)},'washer2@test.example','{}','{"role":"washer"}');
      INSERT INTO washers(id,user_id,status,jobs_completed) VALUES
        (${q(ids.washer1)},${q(ids.user1)},'busy',0),
        (${q(ids.washer2)},${q(ids.user2)},'busy',0);
      INSERT INTO vehicles(id,customer_id,vehicle_number,vehicle_type)
        VALUES (${q(ids.vehicle)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),'TEST123','sedan');
      INSERT INTO services(id,name) VALUES (${q(ids.service)},'Wash');
      INSERT INTO service_packages(id,service_id,name,vehicle_type,price,duration_minutes)
        VALUES (${q(ids.package)},${q(ids.service)},'Basic wash','sedan',300,60);
      INSERT INTO bookings(id,customer_id,vehicle_id,package_id,assigned_washer_id,scheduled_date,scheduled_start_time,status,base_amount,service_amount,total_amount,payment_method)
        VALUES (${q(ids.booking1)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),${q(ids.vehicle)},${q(ids.package)},${q(ids.washer1)},current_date,'10:00','service_completed',300,300,300,'online'),
               (${q(ids.booking2)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),${q(ids.vehicle)},${q(ids.package)},${q(ids.washer2)},current_date,'12:00','service_completed',300,300,300,'online');
    `);

    await db.query("UPDATE bookings SET service_validated_at=now() WHERE id=$1", [ids.booking1]);
    assert.deepEqual((await db.query("SELECT status,jobs_completed FROM washers WHERE id=$1", [ids.washer1])).rows[0], { status: "available", jobs_completed: 1 });

    assert.equal((await db.query("SELECT status FROM washers WHERE id=$1", [ids.washer2])).rows[0].status, "busy");
    await db.query("UPDATE bookings SET service_validated_at=now() WHERE id=$1", [ids.booking2]);
    assert.deepEqual((await db.query("SELECT status,jobs_completed FROM washers WHERE id=$1", [ids.washer2])).rows[0], { status: "available", jobs_completed: 1 });
    await db.query("UPDATE bookings SET service_validated_at=now() WHERE id=$1", [ids.booking2]);
    assert.equal((await db.query("SELECT jobs_completed FROM washers WHERE id=$1", [ids.washer2])).rows[0].jobs_completed, 1);
  } finally {
    await db.close();
  }
});
