import { supabaseAdmin as db } from "../../config/supabase.js";
import { uuid, invalid } from "./financeAccess.js";

export async function cancelDraft(req,res,next){
 try{if(!uuid.test(req.params.id))throw invalid("Invalid operation ID.");const {error}=await db.rpc("begin_finance_operation",{p_id:req.params.id,p_cancel:true});if(error)throw Object.assign(new Error(error.message),{status:409});res.json({success:true});}catch(error){next(error);}
}
