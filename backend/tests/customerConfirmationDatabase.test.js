import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("customer confirmation enforces ownership and online payment completes the booking", async () => {
  const db = await createCanonicalDatabase();
  const customerUser = "11111111-1111-4111-8111-111111111111";
  const otherUser = "22222222-2222-4222-8222-222222222222";
  const bookingId = "33333333-3333-4333-8333-333333333333";
  const paymentId = "44444444-4444-4444-8444-444444444444";
  try {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'customer@test.example','{}'),($2,'other@test.example','{}')", [customerUser, otherUser]);
    const customerId = (await db.query("SELECT id FROM customers WHERE user_id=$1", [customerUser])).rows[0].id;
    const vehicleId = "55555555-5555-4555-8555-555555555555";
    const serviceId = "66666666-6666-4666-8666-666666666666";
    const packageId = "77777777-7777-4777-8777-777777777777";
    await db.query("INSERT INTO vehicles(id,customer_id,vehicle_number,vehicle_type) VALUES ($1,$2,'TEST123','sedan')", [vehicleId, customerId]);
    await db.query("INSERT INTO services(id,name) VALUES ($1,'Car wash')", [serviceId]);
    await db.query("INSERT INTO service_packages(id,service_id,name,vehicle_type,price,duration_minutes) VALUES ($1,$2,'Basic wash','sedan',300,60)", [packageId, serviceId]);
    await db.query(
      "INSERT INTO bookings(id,customer_id,vehicle_id,package_id,scheduled_date,scheduled_start_time,base_amount,service_amount,status,total_amount,payment_method) VALUES ($1,$2,$3,$4,current_date,'10:00',300,300,'service_completed',300,'online')",
      [bookingId, customerId, vehicleId, packageId],
    );

    const confirm = "SELECT confirm_customer_service($1,$2) AS booking";
    await assert.rejects(db.query(confirm, [bookingId, otherUser]), /Booking not found/);
    await assert.rejects(db.query(confirm, [bookingId, customerUser]), /photos must be validated/);

    await db.query("UPDATE bookings SET service_validated_at=now() WHERE id=$1", [bookingId]);
    const first = await db.query(confirm, [bookingId, customerUser]);
    assert.equal(first.rows[0].booking.status, "customer_confirmed");
    assert.equal((await db.query(confirm, [bookingId, customerUser])).rows[0].booking.status, "customer_confirmed");

    await db.query(
      "INSERT INTO payments(id,booking_id,customer_id,amount,payment_method,status,provider,paid_at) VALUES ($1,$2,$3,300,'online','paid','razorpay',now())",
      [paymentId, bookingId, customerId],
    );
    assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0].status, "payment_completed");
    assert.equal((await db.query("SELECT count(*)::int AS count FROM payments WHERE booking_id=$1", [bookingId])).rows[0].count, 1);
  } finally {
    await db.close();
  }
});
