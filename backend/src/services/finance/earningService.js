import {
  supabaseAdmin,
} from "../../config/supabase.js";

async function createSupervisorEarning({ bookingId, washerId, gross, percentage, platformFee, gstAmount, supervisorAmount, supervisorCommissionBase }) {
  const { data: booking, error: bookingError } = await supabaseAdmin.from("bookings")
    .select("payment_hold_at,status,customer_confirmed_at,service_validated_at")
    .eq("id", bookingId).maybeSingle();
  if (bookingError) throw bookingError;
  if (!booking || booking.payment_hold_at || booking.status === "disputed" || !booking.customer_confirmed_at || !booking.service_validated_at) return null;
  const { data: existing, error: existingError } = await supabaseAdmin.from("supervisor_earnings")
    .select("id,status").eq("booking_id", bookingId).maybeSingle();
  if (existingError) throw existingError;
  if (existing && existing.status !== "held") return existing;
  if (existing) {
    const { data: washer, error: washerError } = await supabaseAdmin
      .from("washers").select("id,supervisor_id").eq("id", washerId).maybeSingle();
    if (washerError) throw washerError;
    const { data: supervisor, error: supervisorError } = washer?.supervisor_id
      ? await supabaseAdmin.from("profiles").select("id,role,is_active").eq("id", washer.supervisor_id).maybeSingle()
      : { data: null, error: null };
    if (supervisorError) throw supervisorError;
    const eligibleSupervisor = supervisor?.role === "supervisor" && supervisor.is_active !== false ? supervisor : null;
    const { error } = await supabaseAdmin.from("supervisor_earnings").update({
      supervisor_id: eligibleSupervisor?.id || null,
      gross_amount: gross,
      platform_fee_amount: platformFee,
      gst_amount: gstAmount,
      commission_base_amount: supervisorCommissionBase,
      supervisor_amount: supervisorAmount,
      commission_percent: percentage,
      status: eligibleSupervisor || supervisorAmount === 0 ? "pending" : "held",
    }).eq("id", existing.id);
    if (error) throw error;
    return existing;
  }
  const { data: washer, error: washerError } = await supabaseAdmin
    .from("washers").select("id,supervisor_id").eq("id", washerId).maybeSingle();
  if (washerError) throw washerError;
  const { data: supervisor, error: supervisorError } = washer?.supervisor_id
    ? await supabaseAdmin.from("profiles").select("id,role,is_active").eq("id", washer.supervisor_id).maybeSingle()
    : { data: null, error: null };
  if (supervisorError) throw supervisorError;
  const eligibleSupervisor = supervisor?.role === "supervisor" && supervisor.is_active !== false ? supervisor : null;
  const { error } = await supabaseAdmin.from("supervisor_earnings").upsert({
    booking_id: bookingId, supervisor_id: eligibleSupervisor?.id || null, washer_id: washerId,
    gross_amount: gross,
    platform_fee_amount: platformFee,
    gst_amount: gstAmount,
    commission_base_amount: supervisorCommissionBase,
    supervisor_amount: supervisorAmount,
    commission_percent: percentage,
    status: eligibleSupervisor || supervisorAmount === 0 ? "pending" : "held",
  }, { onConflict: "booking_id", ignoreDuplicates: true });
  if (error) throw error;
  return { booking_id: bookingId, supervisor_id: eligibleSupervisor?.id || null };
}

export async function createWasherEarning(
  bookingId
) {
  const {
    data: booking,
    error,
  } = await supabaseAdmin
    .from("bookings")
    .select(`
      id,
      assigned_washer_id,
      service_amount,
      extra_charge,
      platform_fee,
      tax_amount,
      total_amount,
      status,
      payment_hold_at,
      service_validated_at,
      customer_confirmed_at,
      washer_commission_percent_snapshot,
      supervisor_commission_percent_snapshot,

      package:service_packages (
      washer_commission_percent,
      supervisor_commission_percent
      )
    `)
    .eq("id", bookingId)
    .single();

  if (error) throw error;

  if (
    !booking.service_validated_at || !booking.customer_confirmed_at || booking.payment_hold_at ||
    !["customer_confirmed", "closed", "payment_completed"].includes(booking.status)
  ) {
    return null;
  }

  const {
    data: paidPayment,
    error: paymentError,
  } = await supabaseAdmin
    .from("payments")
    .select("id,amount")
    .eq("booking_id", bookingId)
    .eq("status", "paid")
    .gte("amount", booking.total_amount)
    .limit(1)
    .maybeSingle();

  if (paymentError) {
    throw paymentError;
  }

  if (!paidPayment || !booking.assigned_washer_id) {
    return null;
  }

  const packageData =
    Array.isArray(
      booking.package
    )
      ? booking.package[0]
      : booking.package;

  const washerPercentage = Number(booking.washer_commission_percent_snapshot ?? packageData?.washer_commission_percent ?? 60);
  const supervisorPercentage = Number(booking.supervisor_commission_percent_snapshot ?? packageData?.supervisor_commission_percent ?? 15);

  if (
    !Number.isFinite(washerPercentage) || washerPercentage < 0 || washerPercentage > 100 ||
    !Number.isFinite(supervisorPercentage) || supervisorPercentage < 0 || supervisorPercentage > 100 ||
    washerPercentage + supervisorPercentage > 100
  ) {
    throw new Error("Package washer and supervisor commissions must be valid percentages totaling no more than 100%.");
  }

  const platformFee = Number(booking.platform_fee || 0);
  const gstAmount = Number(booking.tax_amount || 0);
  const paidTotal = Number(booking.total_amount || 0);
  if (![platformFee, gstAmount, paidTotal].every(Number.isFinite) || platformFee < 0 || gstAmount < 0 || paidTotal < 0) {
    throw new Error("Booking total, platform fee and GST must be valid non-negative amounts.");
  }
  // Use the captured service portion, so discounts and approved extra charges
  // cannot make partner earnings exceed what the customer actually paid.
  const gross = Math.max(0, paidTotal - platformFee - gstAmount);

  const washerAmount = Number((gross * (washerPercentage / 100)).toFixed(2));
  const supervisorAmount = Number((gross * (supervisorPercentage / 100)).toFixed(2));
  const supervisorCommissionBase = gross;

  const commission = Number((gross * Math.max(0, 100 - washerPercentage - supervisorPercentage) / 100).toFixed(2));

  const earningAmounts = {
    washer_id:
      booking.assigned_washer_id,

    booking_id:
      booking.id,

    gross_amount:
      gross,

    platform_commission:
      commission,

    supervisor_amount:
      supervisorAmount,

    washer_amount:
      washerAmount,
  };

  const {
    data: existingEarning,
    error: existingEarningError,
  } = await supabaseAdmin
    .from("washer_earnings")
    .select("id, status")
    .eq("booking_id", booking.id)
    .maybeSingle();

  if (existingEarningError) {
    throw existingEarningError;
  }
  if (existingEarning) {
    await createSupervisorEarning({ bookingId: booking.id, washerId: booking.assigned_washer_id, gross, percentage: supervisorPercentage, platformFee, gstAmount, supervisorAmount, supervisorCommissionBase });
    if (existingEarning.status === "held") {
      const { data: supervisorLedger, error: supervisorLedgerError } = await supabaseAdmin.from("supervisor_earnings")
        .select("status,supervisor_id")
        .eq("booking_id", booking.id).maybeSingle();
      if (supervisorLedgerError) throw supervisorLedgerError;
      if (supervisorLedger?.status === "held" && !supervisorLedger.supervisor_id) return existingEarning;
      const { data, error: releaseError } = await supabaseAdmin.from("washer_earnings")
        .update({ ...earningAmounts, status: "pending" })
        .eq("id", existingEarning.id).eq("status", "held").select("*").maybeSingle();
      if (releaseError) throw releaseError;
      if (data) return data;
      const { data: currentEarning, error: currentEarningError } = await supabaseAdmin.from("washer_earnings")
        .select("id,status").eq("id", existingEarning.id).maybeSingle();
      if (currentEarningError) throw currentEarningError;
      return currentEarning || existingEarning;
    }
    return existingEarning;
  }

  await createSupervisorEarning({ bookingId: booking.id, washerId: booking.assigned_washer_id, gross, percentage: supervisorPercentage, platformFee, gstAmount, supervisorAmount, supervisorCommissionBase });

  const {
    data,
    error: earningError,
  } = await supabaseAdmin
        .from("washer_earnings")
        .insert({
          ...earningAmounts,
          status: "pending",
        })
        .select("*")
        .single();

  if (earningError?.code === "23505") {
    const { data: concurrentEarning, error: concurrentError } = await supabaseAdmin.from("washer_earnings")
      .select("id,status")
      .eq("booking_id", booking.id).maybeSingle();
    if (concurrentError) throw concurrentError;
    if (concurrentEarning) return concurrentEarning;
  }
  if (earningError) {
    throw earningError;
  }

  return data;
}
