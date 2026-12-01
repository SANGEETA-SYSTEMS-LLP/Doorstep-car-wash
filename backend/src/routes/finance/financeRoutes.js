import express from "express";
import multer from "multer";
import { requireAuth } from "../../middleware/authMiddleware.js";
import { cancelDraft, requireFinanceRole, listOperations, createOperation, reconcileOperation } from "../../controllers/finance/financeController.js";
import { getInvoice, getReport } from "../../controllers/finance/financeDocumentsController.js";
import { getServiceCompletions } from "../../controllers/operations/operationsController.js";
import { paymentActionRateLimit } from "../../middleware/rateLimitMiddleware.js";
import { allowRoles } from "../../middleware/roleMiddleware.js";
import { listManualPayouts, getManualPayout, recordManualPayout, exportManualPayouts, cancelManualPayout, listPayoutApprovalRequests, approvePayoutRequest } from "../../controllers/finance/manualPayoutController.js";
import { requireSupervisorServiceArea } from "../../services/supervisor/supervisorServiceArea.js";
import { listServiceFailureReports } from "../../controllers/finance/serviceFailureReportController.js";
import { getInvoiceSettings, saveInvoiceSettings } from "../../controllers/finance/invoiceSettingsController.js";
const router=express.Router();
const proofUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req,file,done) => {
  if (["image/jpeg","image/png","application/pdf"].includes(file.mimetype)) return done(null,true);
  return done(Object.assign(new Error("Payment proof must be a JPG, PNG, or PDF."),{status:400}));
} });
function parsePaymentProof(req,res,next) {
  proofUpload.single("proof")(req,res,error => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") return next(Object.assign(new Error("Payment proof must be 5 MB or smaller."),{status:400}));
    return next(error);
  });
}
router.use(requireAuth);
router.get("/invoices/:bookingId",getInvoice);
router.get("/service-completions",allowRoles("accountant","sub_admin","super_admin","supervisor"),requireSupervisorServiceArea,getServiceCompletions);
// These pages are explicitly part of the sub-admin workspace. Keep their
// access separate from the finance-only refund and payout operations below.
router.get("/invoice-settings",allowRoles("accountant","sub_admin","super_admin"),getInvoiceSettings);
router.put("/invoice-settings",allowRoles("accountant","sub_admin","super_admin"),saveInvoiceSettings);
router.get("/reports",allowRoles("accountant","sub_admin","super_admin"),getReport);
router.use(requireFinanceRole);
router.get("/operations",listOperations);
router.get("/service-failure-reports",listServiceFailureReports);
router.get("/manual-payouts/export",exportManualPayouts);
router.get("/payout-approval-requests",listPayoutApprovalRequests);
router.post("/payout-approval-requests/:bookingId/approve",paymentActionRateLimit,approvePayoutRequest);
router.get("/manual-payouts",listManualPayouts);
router.get("/manual-payouts/:id",getManualPayout);
router.patch("/manual-payouts/:id/status",paymentActionRateLimit,cancelManualPayout);
router.post("/manual-payouts/:id/transactions",paymentActionRateLimit,parsePaymentProof,recordManualPayout);
router.post("/operations",paymentActionRateLimit,createOperation);
router.post("/operations/:id/reconcile",paymentActionRateLimit,reconcileOperation);
router.post("/operations/:id/cancel",paymentActionRateLimit,cancelDraft);
export default router;
