import { ShieldCheck } from "lucide-react";

function ValidationStatus({ completed, disputed }) {
  return (
    <div className={`mt-6 flex gap-3 rounded-2xl border p-5 ${disputed ? "border-amber-200 bg-amber-50" : "border-green-100 bg-green-50"}`}>
      <ShieldCheck className={`shrink-0 ${disputed ? "text-amber-700" : "text-green-600"}`} />
      <div>
        <p className={`font-semibold ${disputed ? "text-amber-900" : "text-green-800"}`}>
          {disputed ? "Service report under review" : completed ? "Service confirmed" : "Review your service"}
        </p>
        <p className={`mt-1 text-sm leading-6 ${disputed ? "text-amber-800" : "text-green-700"}`}>
          {disputed
            ? "Your issue has been sent to Admin, Washer, and Supervisor. Earnings and payouts remain on hold while it is reviewed."
            : completed
            ? "The booking status has been updated for you, the washer, and the supervisor."
            : "Review the photos and confirm you received the service. The submitted photos must be validated first."}
        </p>
      </div>
    </div>
  );
}

export default ValidationStatus;
