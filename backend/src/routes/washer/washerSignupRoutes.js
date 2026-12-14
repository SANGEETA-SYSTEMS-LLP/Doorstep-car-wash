import express from "express";
import { syncWasherSignup } from "../../controllers/washer/washerSignupController.js";
import { authAbuseRateLimit, paymentActionRateLimit } from "../../middleware/rateLimitMiddleware.js";
import { supabaseAuth } from "../../config/supabase.js";

const router = express.Router();
router.post("/washer-signup", paymentActionRateLimit, syncWasherSignup);
router.post("/login", authAbuseRateLimit, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  }

  const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password });
  if (error || !data.session?.access_token || !data.session?.refresh_token) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }

  return res.json({
    success: true,
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    },
  });
});
export default router;
