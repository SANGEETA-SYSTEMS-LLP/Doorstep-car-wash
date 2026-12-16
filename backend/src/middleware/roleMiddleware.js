import { isPrimaryAdminEmail } from "../../../shared/adminAccess.mjs";

export function requireAdmin(req, res, next) {
  if (!req.profile) return res.status(401).json({ message: "Authentication required." });
  if (req.profile.is_active === false) return res.status(403).json({ message: "This account is inactive. Contact support for help." });
  if (!["sub_admin", "super_admin"].includes(req.profile.role)) {
    return res.status(403).json({ message: "Administrator access required." });
  }
  next();
}

export function allowRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.profile) return res.status(401).json({ message: "Authentication required." });
    if (req.profile.is_active === false) return res.status(403).json({ message: "This account is inactive. Contact support for help." });
    if (!allowedRoles.includes(req.profile.role)) {
      return res.status(403).json({ message: "You do not have permission to perform this action." });
    }
    next();
  };
}

export function restrictSuperAdminToPrimaryEmail(req, res, next) {
  // The admin API is shared by the configured sub-admin workspace. Only the
  // super-admin role is restricted to the primary admin identity; sub-admin
  // identities are already validated against their configured email in
  // requireAuth.
  if (req.profile?.role === "sub_admin") return next();
  if (req.profile?.role !== "super_admin" || !isPrimaryAdminEmail(req.user?.email)) {
    return res.status(403).json({ message: "You do not have permission to access the admin console." });
  }
  next();
}
