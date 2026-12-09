import { test,mock } from "node:test";
import assert from "node:assert/strict";
import { captureConsole } from "./helpers/captureConsole.js";
import { createHash } from "node:crypto";
import { calculateOfferDiscount } from "../src/services/customer/customerOfferService.js";
import { calculateCheckoutAmounts } from "../src/services/checkout/checkoutPricing.js";
let calls=[],fixtures={},covered=true;
const db={from(table){const call={table,steps:[]};calls.push(call);const q={};for(const method of ["select","eq","single","maybeSingle","insert","order","ilike","limit"])q[method]=(...args)=>{call.steps.push([method,...args]);return q;};q.then=(resolve,reject)=>Promise.resolve(typeof fixtures[table]==="function"?fixtures[table](call):fixtures[table]).then(resolve,reject);return q;}};
mock.module("../src/config/supabase.js",{namedExports:{supabaseAdmin:db}});
mock.module("../src/services/coverage/coverageService.js",{namedExports:{getCoverage:async()=>({available:covered})}});
const {createBooking,validateSchedule}=await import("../src/controllers/bookings/bookingController.js");
const id="11111111-1111-4111-8111-111111111111";
function reset(){calls=[];covered=true;fixtures={customers:{data:{id:"customer-record"}},bookings:c=>({data:c.steps.some(s=>s[0]==="insert")?{id}:null}),customer_addresses:{data:{address_line:"Test road",latitude:17,longitude:78,postal_code:"751001"}},vehicles:{data:{vehicle_type:"sedan"}},service_packages:{data:{id,name:"Premium Wash",vehicle_type:"sedan",price:600,is_active:true,washer_commission_percent:70,supervisor_commission_percent:10}}};}
async function run(paymentMethod="upi",promoCode=null,packageId=id){let result,status=200,error;await createBooking({user:{id:"auth-user"},body:{requestId:id,addressId:id,vehicleId:id,packageId,date:new Date(Date.now()+86400000).toISOString().slice(0,10),time:"12:00",paymentMethod,promoCode,total_amount:1}}, {status(code){status=code;return this;},json(value){result=value;}},err=>{error=err;});return {result,status,error};}
test("booking uses trusted package price and scopes address/vehicle ownership",async()=>{reset();const r=await run();assert.equal(r.status,201);const payload=calls.find(c=>c.steps.some(s=>s[0]==="insert")).steps.find(s=>s[0]==="insert")[1];assert.equal(payload.service_amount,600);assert.equal(payload.total_amount,calculateCheckoutAmounts(600,0,false).totalAmount);assert.equal(payload.customer_id,"customer-record");for(const table of ["customer_addresses","vehicles"])assert.ok(calls.find(c=>c.table===table).steps.some(s=>s[0]==="eq"&&s[1]==="customer_id"&&s[2]==="customer-record"));});
test("uncovered or mismatched vehicles cannot create bookings",async()=>{reset();covered=false;assert.equal((await run()).error.status,400);assert.ok(!calls.some(c=>c.steps.some(s=>s[0]==="insert")));reset();fixtures.vehicles={data:{vehicle_type:"suv"}};assert.equal((await run()).error.status,400);});
test("invalid calendar dates and past service times are rejected",()=>{const now=Date.parse("2026-02-01T00:00:00Z");assert.throws(()=>validateSchedule("2026-02-30","12:00",now));assert.throws(()=>validateSchedule("2026-01-31","12:00",now));assert.throws(()=>validateSchedule("2026-02-02","25:00",now));assert.doesNotThrow(()=>validateSchedule("2026-02-02","12:00",now));});

test("supported online payment methods are accepted",async()=>{
 for(const method of ["upi","card","netbanking","wallet"]){
  reset();const result=await run(method);assert.equal(result.error,undefined);assert.equal(result.status,201);
  const payload=calls.find(c=>c.steps.some(s=>s[0]==="insert")).steps.find(s=>s[0]==="insert")[1];
  assert.equal(payload.payment_method,method);
 }
});
test("cash on delivery is rejected",async()=>{
 reset();
 const result=await run("cod");
 assert.equal(result.error.status,400);
 assert.match(result.error.message,/Cash on delivery is not available/);
 assert.equal(calls.length,0);
});
test("unknown payment methods return a payment-specific error before database access",async()=>{
 reset();const result=await run("invalid");assert.equal(result.error.status,400);assert.match(result.error.message,/Cash on delivery is not available/);assert.equal(calls.length,0);
});

test("booking applies CLEAN20 using the configured Premium Monthly Plan rule",async()=>{
 reset();
 const serviceId="33333333-3333-4333-8333-333333333333";
 const catalogPackageId="44444444-4444-4444-8444-444444444444";
 const monthlyPackageId="monthly-"+createHash("sha256").update(`${serviceId}:sedan:12`).digest("hex").slice(0,32);
 fixtures.services={data:[{id:serviceId,name:"Exterior Wash"}]};
 fixtures.service_packages=call=>call.steps.some(s=>s[0]==="eq"&&s[1]==="service_id")
  ? {data:[{id:catalogPackageId,name:"Premium Monthly Plan",vehicle_type:"sedan",price:600,service_id:serviceId,is_active:true}]}
  : {data:{washer_commission_percent:70,supervisor_commission_percent:10}};
 const result=await run("upi","CLEAN20",monthlyPackageId);assert.equal(result.status,201);assert.equal(result.error,undefined);
 const payload=calls.find(c=>c.steps.some(s=>s[0]==="insert")).steps.find(s=>s[0]==="insert")[1];
 const discount=calculateOfferDiscount({code:"CLEAN20",servicePrice:1099,packageName:"Premium Monthly Plan - sedan",scheduledDate:new Date(Date.now()+86400000).toISOString().slice(0,10),firstBooking:false}).discountAmount;
 const totals=calculateCheckoutAmounts(1099,discount,false);
 assert.equal(payload.promo_code,"CLEAN20");assert.equal(payload.discount_amount,discount);assert.equal(payload.total_amount,totals.totalAmount);
 assert.equal(payload.washer_commission_percent_snapshot,60);assert.equal(payload.supervisor_commission_percent_snapshot,15);
});

test("missing checkout columns produce an actionable service error",async()=>{
 for(const code of ["PGRST204","42703"]){
  reset();fixtures.bookings=c=>c.steps.some(s=>s[0]==="insert")?{error:{code,message:"Missing latitude"}}:{data:null};
  const {result,entries}=await captureConsole(run);assert.equal(result.error.status,503);assert.match(result.error.message,/database update/);
  assert.ok(entries.some(entry=>entry.level==="error"&&entry.args[0]==="Booking database schema is incomplete:"));
 }
});

test("invalid booking status trigger produces an actionable service error",async()=>{
 reset();fixtures.bookings=c=>c.steps.some(s=>s[0]==="insert")?{error:{code:"22P02",message:'invalid input value for enum booking_status: "booking_update"'}}:{data:null};
 const {result,entries}=await captureConsole(run);assert.equal(result.error.status,503);assert.match(result.error.message,/booking-status trigger needs repair/);
 assert.ok(entries.some(entry=>entry.level==="error"&&entry.args[0]==="Booking status trigger configuration is invalid:"));
});
