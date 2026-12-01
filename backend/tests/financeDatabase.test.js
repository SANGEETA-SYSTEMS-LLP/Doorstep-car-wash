import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("manual payouts require verified earnings and record washer/supervisor transfers", async () => {
  const db = await createCanonicalDatabase();
  const ids = {
    accountant: "11111111-1111-4111-8111-111111111111",
    washerUser: "22222222-2222-4222-8222-222222222222",
    supervisor: "33333333-3333-4333-8333-333333333333",
    customer: "44444444-4444-4444-8444-444444444444",
    washer: "55555555-5555-4555-8555-555555555555",
    booking: "66666666-6666-4666-8666-666666666666",
    payment: "77777777-7777-4777-8777-777777777777",
    washerEarning: "88888888-8888-4888-8888-888888888888",
    supervisorEarning: "99999999-9999-4999-8999-999999999999",
    vehicle: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    service: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    package: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  };
  const q = value => `'${value}'`;
  try {
    await db.exec(`
      INSERT INTO auth.users(id,email,raw_user_meta_data,raw_app_meta_data) VALUES
        (${q(ids.accountant)},'finance@test.example','{}','{"role":"accountant"}'),
        (${q(ids.washerUser)},'washer@test.example','{}','{"role":"washer"}'),
        (${q(ids.supervisor)},'supervisor@test.example','{"requested_role":"supervisor"}','{}'),
        (${q(ids.customer)},'customer@test.example','{}','{}');
      INSERT INTO washers(id,user_id,supervisor_id,status,is_active,is_verified)
        VALUES (${q(ids.washer)},${q(ids.washerUser)},${q(ids.supervisor)},'available',true,true);
      INSERT INTO vehicles(id,customer_id,vehicle_number,vehicle_type)
        VALUES (${q(ids.vehicle)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),'TEST123','sedan');
      INSERT INTO services(id,name) VALUES (${q(ids.service)},'Car wash');
      INSERT INTO service_packages(id,service_id,name,vehicle_type,price,duration_minutes)
        VALUES (${q(ids.package)},${q(ids.service)},'Basic wash','sedan',500,60);
      INSERT INTO bookings(id,customer_id,vehicle_id,package_id,assigned_washer_id,scheduled_date,scheduled_start_time,status,base_amount,service_amount,total_amount,payment_method,service_validated_at,customer_confirmed_at,washer_commission_percent_snapshot,supervisor_commission_percent_snapshot)
        VALUES (${q(ids.booking)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),${q(ids.vehicle)},${q(ids.package)},${q(ids.washer)},current_date,'10:00','customer_confirmed',500,500,500,'online',now(),now(),80,10);
      INSERT INTO payments(id,booking_id,customer_id,amount,payment_method,status,provider,provider_payment_id,paid_at)
        VALUES (${q(ids.payment)},${q(ids.booking)},(SELECT id FROM customers WHERE user_id=${q(ids.customer)}),500,'online','paid','razorpay','pay_test',now());
      INSERT INTO washer_earnings(id,booking_id,washer_id,gross_amount,washer_amount,supervisor_amount,platform_commission,status)
        VALUES (${q(ids.washerEarning)},${q(ids.booking)},${q(ids.washer)},500,400,50,50,'pending');
      INSERT INTO supervisor_earnings(id,booking_id,supervisor_id,washer_id,gross_amount,supervisor_amount,commission_percent,status)
        VALUES (${q(ids.supervisorEarning)},${q(ids.booking)},${q(ids.supervisor)},${q(ids.washer)},500,50,10,'pending');
    `);

    const approval = await db.query("SELECT approve_partner_payout_booking($1,$2,'Verified service') AS result", [ids.booking, ids.accountant]);
    assert.equal(approval.rows[0].result.payout_count, 2);
    const payouts = (await db.query("SELECT id,recipient_id,recipient_type,amount,status FROM partner_payouts WHERE booking_id=$1 ORDER BY recipient_type", [ids.booking])).rows;
    assert.equal(payouts.length, 2);
    assert.deepEqual(payouts.map(row => [row.recipient_type, Number(row.amount)]), [["supervisor", 50], ["washer", 400]]);

    await db.query("SELECT record_manual_payout_transaction($1,$2,'upi',$3,$4,now(),'successful','paid via test transfer',NULL)", [payouts[0].id, ids.accountant, "UTR-SUP-123", payouts[0].amount]);
    await db.query("SELECT record_manual_payout_transaction($1,$2,'bank_transfer',$3,$4,now(),'successful','paid via test transfer',NULL)", [payouts[1].id, ids.accountant, "UTR-WSH-123", payouts[1].amount]);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM payout_transactions WHERE status='successful'")).rows[0].count, 2);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM partner_payouts WHERE status='paid'")).rows[0].count, 2);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM washer_earnings WHERE status='settled'")).rows[0].count, 1);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM supervisor_earnings WHERE status='settled'")).rows[0].count, 1);
    await assert.rejects(
      db.query("SELECT record_manual_payout_transaction($1,$2,'upi','UTR-AGAIN-123',$3,now(),'successful',NULL,NULL)", [payouts[0].id, ids.accountant, payouts[0].amount]),
      /immutable/,
    );
  } finally {
    await db.close();
  }
});
