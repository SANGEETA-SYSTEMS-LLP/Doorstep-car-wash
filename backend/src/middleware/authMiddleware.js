import {
  supabaseAuth,
  supabaseAdmin,
} from "../config/supabase.js";
import { reconcileSupervisorSignup, reconcileWasherSignup } from "../services/washer/washerSignupService.js";
import { configuredStaffRoleForEmail, isConfiguredStaffEmail } from "../../../shared/adminAccess.mjs";

export async function requireAuth(
  req,
  res,
  next
) {
  try {
    const authorization =
      req.headers.authorization;

    if (
      !authorization ||
      !authorization.startsWith(
        "Bearer "
      )
    ) {
      return res.status(401).json({
        message:
          "Authentication required.",
      });
    }

    const accessToken =
      authorization.replace(
        "Bearer ",
        ""
      );

    const {
      data: { user },
      error,
    } =
      await supabaseAuth.auth.getUser(
        accessToken
      );

    if (error && (!error.status || error.status >= 500)) {
      console.error("Supabase Auth unavailable:", {
        name: error.name,
        status: error.status,
        code: error.code,
      });
      return res.status(503).json({message: "Authentication service unavailable. Please try again shortly."});
    }
    if (error || !user) {
      return res.status(401).json({
        message:
          "Invalid or expired session.",
      });
    }

    const {
      data: profile,
      error: profileError,
    } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, full_name, phone, role, is_active"
      )
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Profile lookup failed:", { code: profileError.code });
      return res.status(503).json({ message: "Your profile could not be loaded. Please try again shortly." });
    }
    if (!profile) {
      return res.status(404).json({
        message:
          "Application profile not found.",
      });
    }
    if (profile.is_active === false) {
      return res.status(403).json({ message: "This account is inactive. Contact support for help." });
    }

    // These two staff identities are fixed by email. Repair legacy profiles
    // created as customers and keep the role correct on every authenticated
    // request; never trust user-editable auth metadata for staff privileges.
    const configuredRole = configuredStaffRoleForEmail(user.email);
    let authenticatedProfile = profile;
    if (configuredRole && profile.role !== configuredRole) {
      const { data: correctedProfile, error: roleError } = await supabaseAdmin
        .from("profiles")
        .update({ role: configuredRole })
        .eq("id", user.id)
        .select("id, full_name, phone, role, is_active")
        .maybeSingle();
      if (roleError) {
        console.error("Configured staff role repair failed:", { code: roleError.code });
        return res.status(503).json({ message: "Your staff profile could not be loaded. Please try again shortly." });
      }
      if (!correctedProfile) {
        return res.status(503).json({ message: "Your staff profile could not be loaded. Please try again shortly." });
      }
      authenticatedProfile = correctedProfile;
    }

    req.user = user;
    req.profile = await reconcileWasherSignup(user, authenticatedProfile);
    req.profile = await reconcileSupervisorSignup(user, req.profile);

    if (["sub_admin", "super_admin"].includes(req.profile.role) &&
        !isConfiguredStaffEmail(req.profile.role, user.email)) {
      return res.status(403).json({ message: "This staff dashboard is restricted to its configured account." });
    }

    next();
  } catch (error) {
    console.error("Authentication middleware failed", {
      name: typeof error.name === "string" ? error.name : "Error",
      code: typeof error.code === "string" ? error.code : undefined,
    });

    return res.status(500).json({
      message:
        "Authentication failed.",
    });
  }
}
