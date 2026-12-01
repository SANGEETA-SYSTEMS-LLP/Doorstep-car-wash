import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanonicalDatabase } from "./helpers/createCanonicalDatabase.js";

test("washer acceptance requires a verified online washer and confirms one booking atomically", async () => {
  const db = await createCanonicalDatabase();
  const ids = {
    user: "11111111-1111-4111-8111-111111111111",
    user2: "12111111-1111-4111-8111-111111111111",
    washer: "22222222-2222-4222-8222-222222222222",
    washer2: "23222222-2222-4222-8222-222222222222",
    supervisor: "33333333-3333-4333-8333-333333333333",
    customer: "99999999-9999-4999-8999-999999999999",
    vehicle: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    booking: "44444444-4444-4444-8444-444444444444",
    package: "55555555-5555-4555-8555-555555555555",
    service: "66666666-6666-4666-8666-666666666666",
    accepted: "77777777-7777-4777-8777-777777777777",
    other: "88888888-8888-4888-8888-888888888888",
  };
  const asSql = id => `'${id}'`;
  try {
    await db.exec(`
      INSERT INTO auth.users(id,email,raw_user_meta_data,raw_app_meta_data) VALUES
        (${asSql(ids.user)},'washer@test.example','{}','{"role":"washer"}'),
        (${asSql(ids.user2)},'washer2@test.example','{}','{"role":"washer"}'),
        (${asSql(ids.supervisor)},'supervisor@test.example','{"requested_role":"supervisor"}','{}'),
        (${asSql(ids.customer)},'customer@test.example','{}','{}');
      INSERT INTO washers(id,user_id,supervisor_id,status,is_active,is_verified,service_radius_km,current_address)
        VALUES (${asSql(ids.washer)},${asSql(ids.user)},${asSql(ids.supervisor)},'available',true,true,5,'Bhubaneswar, 751001');
      INSERT INTO washers(id,user_id,status,is_active,is_verified)
        VALUES (${asSql(ids.washer2)},${asSql(ids.user2)},'available',true,true);
      INSERT INTO washer_payout_accounts(washer_id,account_label,destination_encrypted,updated_by)
        VALUES (${asSql(ids.washer)},'Bank account •••• 7890','encrypted-test-value',${asSql(ids.user)});
      INSERT INTO supervisor_service_areas(supervisor_id,address,latitude,longitude)
        VALUES (${asSql(ids.supervisor)},'Bhubaneswar, 751001',20.3,85.8);
      INSERT INTO washer_locations(washer_id,latitude,longitude,service_latitude,service_longitude,updated_at)
        VALUES (${asSql(ids.washer)},20.3,85.8,20.3,85.8,now());
      INSERT INTO services(id,name) VALUES (${asSql(ids.service)},'Wash');
      INSERT INTO service_packages(id,service_id,name,vehicle_type,price,duration_minutes)
        VALUES (${asSql(ids.package)},${asSql(ids.service)},'Basic wash','sedan',300,60);
      INSERT INTO vehicles(id,customer_id,vehicle_number,vehicle_type)
        VALUES (${asSql(ids.vehicle)},(SELECT id FROM customers WHERE user_id=${asSql(ids.customer)}),'TEST123','sedan');
      INSERT INTO bookings(id,customer_id,vehicle_id,package_id,scheduled_date,scheduled_start_time,status,base_amount,service_amount,total_amount,payment_method,service_address,latitude,longitude)
        VALUES (${asSql(ids.booking)},(SELECT id FROM customers WHERE user_id=${asSql(ids.customer)}),${asSql(ids.vehicle)},${asSql(ids.package)},current_date,'23:30','payment_completed',300,300,300,'online','Bhubaneswar, 751001',20.3,85.8);
      INSERT INTO washer_availability(washer_id,day_of_week,start_time,end_time,is_available)
        VALUES (${asSql(ids.washer)},extract(dow from current_date)::integer,'00:00','23:59',true);
      INSERT INTO washer_skills(washer_id,service_id) VALUES (${asSql(ids.washer)},${asSql(ids.service)});
      INSERT INTO booking_assignments(id,booking_id,washer_id,status,offered_at,expires_at,attempt_number)
        VALUES (${asSql(ids.accepted)},${asSql(ids.booking)},${asSql(ids.washer)},'pending',now(),now()+interval '2 minutes',1),
               (${asSql(ids.other)},${asSql(ids.booking)},${asSql(ids.washer2)},'pending',now(),now()+interval '2 minutes',1);
      SET request.jwt.claim.sub = ${asSql(ids.user)};
    `);

    await assert.rejects(
      db.query("SELECT supervisor_assign_washer($1,$2,$3)", [ids.booking, ids.washer, ids.user]),
      /Active supervisor account required/,
    );
    await assert.rejects(
      db.query("SELECT supervisor_assign_washer($1,$2,$3)", [ids.booking, ids.washer, ids.supervisor]),
      /already waiting/,
    );
    await db.query("UPDATE booking_assignments SET expires_at=now()-interval '1 minute' WHERE booking_id=$1", [ids.booking]);
    const offer = await db.query("SELECT supervisor_assign_washer($1,$2,$3) AS result", [ids.booking, ids.washer, ids.supervisor]);
    assert.equal(offer.rows[0].result.status, "pending");
    assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [ids.booking])).rows[0].status, "finding_washer");

    await db.query("UPDATE booking_assignments SET status='pending',expires_at=now()+interval '2 minutes' WHERE id=$1", [ids.other]);
    const accepted = await db.query("SELECT accept_booking_assignment($1) AS result", [ids.accepted]);
    assert.equal(accepted.rows[0].result.booking.status, "washer_assigned");
    assert.equal(accepted.rows[0].result.assignment.status, "accepted");
    assert.equal((await db.query("SELECT status FROM washers WHERE id=$1", [ids.washer])).rows[0].status, "busy");
    assert.equal((await db.query("SELECT status FROM booking_assignments WHERE id=$1", [ids.other])).rows[0].status, "cancelled");

    await db.query("UPDATE bookings SET status='confirmed',assigned_washer_id=NULL WHERE id=$1", [ids.booking]);
    await db.query("UPDATE washers SET status='offline' WHERE id=$1", [ids.washer]);
    await db.query("UPDATE booking_assignments SET status='pending',expires_at=now()+interval '2 minutes' WHERE id=$1", [ids.accepted]);
    await assert.rejects(db.query("SELECT accept_booking_assignment($1)", [ids.accepted]), /Go online before accepting/);

    await db.query("UPDATE washers SET status='available',is_verified=false WHERE id=$1", [ids.washer]);
    await assert.rejects(db.query("SELECT accept_booking_assignment($1)", [ids.accepted]), /Supervisor verification is required/);
    await db.query("UPDATE washers SET is_verified=true WHERE id=$1", [ids.washer]);
    await db.query("DELETE FROM washer_payout_accounts WHERE washer_id=$1", [ids.washer]);
    assert.equal((await db.query("SELECT booking_washer_is_eligible($1,$2) AS eligible", [ids.booking, ids.washer])).rows[0].eligible, false);
  } finally {
    await db.close();
  }
});
