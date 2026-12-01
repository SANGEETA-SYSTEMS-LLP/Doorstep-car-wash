import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { WashNowBrand } from "../../../components/layout/WashNowBrand";
import RegistrationFields from "./RegistrationFields";

function RegistrationForm(props) {
  const { handleSubmit } = props;
  return (
    <div className="flex min-w-0 items-start justify-center px-4 py-6 sm:px-8 sm:py-10 lg:px-10">
      <div className="w-full max-w-2xl">
        <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft size={17} /> Back to home
        </Link>
        <div className="mb-8 lg:hidden">
          <WashNowBrand />
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <label className="mb-5 block text-sm font-semibold text-slate-800">Account type
          <select value={props.accountType} onChange={event => props.setAccountType(event.target.value)} className="mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium text-slate-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-700/20">
            <option value="customer">Customer</option>
            <option value="washer">Washer</option>
            <option value="supervisor">Supervisor</option>
          </select>
        </label>
        <p className="text-xs font-semibold tracking-widest text-green-600">{props.accountType.toUpperCase()} SIGN UP</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{props.accountType !== "customer" ? "Join as a " + props.accountType : "Create your account"}</h1>
        <p className="mt-3 text-slate-500">{props.accountType === "supervisor" ? "Create your supervisor account and start managing operations after signup." : props.accountType === "washer" ? "Register your details. A supervisor will verify your washer account before you can accept jobs." : "A few details now. Effortless car care starts here."}</p>
        <RegistrationFields {...props} form={{ ...props.form, handleSubmit }} />
        <p className="mt-7 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-green-600">Login</Link>
        </p>
        </div>
      </div>
    </div>
  );
}

export default RegistrationForm;
