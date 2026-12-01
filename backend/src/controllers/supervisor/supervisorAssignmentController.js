import { supabaseAdmin } from "../../config/supabase.js";
import { isWithinSupervisorArea } from "../../services/supervisor/supervisorServiceArea.js";

export async function assignSupervisorWasher(req, res) {
  try {
    const { bookingId } = req.params;
    const { washerId } = req.body || {};

    if (!washerId) {
      return res.status(400).json({
        success: false,
        message: "Washer ID is required.",
      });
    }

    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (req.profile?.role === "supervisor") {
      const { data: booking, error: bookingError } = await supabaseAdmin.from("bookings")
        .select("id,status,assigned_washer_id,latitude,longitude,service_address").eq("id", bookingId).maybeSingle();
      if (bookingError) throw bookingError;
      if (!booking || !isWithinSupervisorArea(booking, req.supervisorArea)) {
        return res.status(404).json({ success: false, message: "Booking not found in your service area." });
      }
      if (booking.assigned_washer_id || booking.status !== "payment_completed") {
        return res.status(409).json({
          success: false,
          message: "This booking is no longer waiting for washer assignment. Refresh the job to see its current status.",
        });
      }
    }

    let assignmentResult;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      assignmentResult = await supabaseAdmin.rpc(
        "supervisor_assign_washer",
        {
          p_booking_id: bookingId,
          p_washer_id: washerId,
          p_supervisor_id: req.user.id,
        }
      );
      if (assignmentResult.error?.code !== "55P03" || attempt === 2) break;
      // Lock timeouts roll the RPC transaction back completely. A short retry
      // lets an overlapping booking/washer update finish without replaying a
      // committed offer or making the supervisor click again.
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
    const { data, error } = assignmentResult;

    if (error) {
      console.error("Supervisor washer assignment:", error);
      const errorMessage = error.message || "";
      if (/record\s+"?(?:w|new)"?\s+has no field\s+"?(?:service_radius_km|booking_id)"?/i.test(errorMessage)) {
        return res.status(503).json({
          success: false,
          message: /booking_id/i.test(errorMessage)
            ? "The Supabase payout trigger is outdated. Apply migration 20261128100000_fix_manual_partner_payout_trigger_record_access.sql to the database used by the backend, then refresh this job."
            : "The Supabase assignment function is outdated. Apply migration 20261112140000_fix_supervisor_assignment_eligibility.sql to the database used by the backend, then retry.",
        });
      }
      const timedOut = [502, 503, 504].includes(error.status)
        || error.code === "57014"
        || error.name === "AbortError"
        || /upstream request timeout|statement timeout|timed? out|abort(?:ed)?/i.test(errorMessage);
      const offerAlreadyPending = /offer is already waiting/i.test(errorMessage);
      const lockContended = error.code === "55P03";
      if (timedOut || offerAlreadyPending || lockContended) {
        // PostgREST can time out after the database committed the offer but
        // before its response reached the API. Resolve that ambiguous result
        // from the assignment row so the UI does not report a false failure.
        try {
          const { data: pendingOffers, error: lookupError } = await supabaseAdmin
            .from("booking_assignments")
            .select("id,booking_id,washer_id,status,offered_at,expires_at,attempt_number")
            .eq("booking_id", bookingId)
            .eq("status", "pending")
            .gt("expires_at", new Date().toISOString())
            .order("offered_at", { ascending: false })
            .limit(1);
          if (lookupError) throw lookupError;
          const pendingOffer = pendingOffers?.[0];
          if (pendingOffer?.washer_id === washerId) {
            return res.status(200).json({
              success: true,
              message: "Offer sent. Waiting for washer acceptance.",
              assignment: pendingOffer,
            });
          }
          if (pendingOffer) {
            return res.status(409).json({
              success: false,
              message: "Another washer already has an active offer for this booking. Refresh the job to check its status.",
            });
          }
        } catch (lookupError) {
          console.error("Supervisor assignment timeout reconciliation failed:", {
            requestId: req.requestId,
            code: typeof lookupError.code === "string" ? lookupError.code : undefined,
            name: typeof lookupError.name === "string" ? lookupError.name : "Error",
          });
          return res.status(503).json({
            success: false,
            message: "Assignment status is temporarily unavailable. Refresh the job before retrying.",
          });
        }
        return res.status(timedOut ? 503 : 409).json({
          success: false,
          message: timedOut
            ? "The assignment service took too long to respond. Refresh the job and check for an active offer before retrying."
            : lockContended
              ? "The booking or washer is still busy with another update. Refresh the job and retry in a few seconds."
              : errorMessage,
        });
      }
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Offer sent. Waiting for washer acceptance.",
      assignment: data,
    });
  } catch (error) {
    console.error("Assign supervisor washer:", {
      requestId: req.requestId,
      code: typeof error.code === "string" ? error.code : undefined,
      name: typeof error.name === "string" ? error.name : "Error",
    });
    if (res.headersSent) return;
    return res.status(500).json({
      success: false,
      message: "Failed to assign washer.",
    });
  }
}

