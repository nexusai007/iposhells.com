import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeCsv } from "@/lib/audit-engine";

export async function executeCsvAudit(args:{
 admin:SupabaseClient;userId:string;assetId:string;csvText:string;sourceType?:"csv_upload"|"integration";
}){
 const {admin,userId,assetId,csvText}=args;
 const {data:run,error:runError}=await admin.from("audit_runs").insert({
  user_id:userId,data_asset_id:assetId,status:"running",source_type:args.sourceType||"csv_upload",started_at:new Date().toISOString()
 }).select("id").single();
 if(runError||!run)throw runError||new Error("Unable to create audit run.");

 let resultsPersisted=false;
 const markFailed=async(error:unknown)=>{
  await admin.from("audit_runs").update({
   status:"failed",
   error_message:error instanceof Error?error.message.slice(0,300):"Audit processing failed",
   completed_at:new Date().toISOString()
  }).eq("id",run.id).eq("user_id",userId);
 };
 const rollbackResults=async()=>{
  const [{error:findingsDeleteError},{error:recommendationsDeleteError}]=await Promise.all([
   admin.from("audit_findings").delete().eq("audit_run_id",run.id).eq("user_id",userId),
   admin.from("audit_recommendations").delete().eq("audit_run_id",run.id).eq("user_id",userId)
  ]);
  if(findingsDeleteError||recommendationsDeleteError)throw new Error("Audit result rollback failed; the run must remain failed and be reviewed.");
 };

 try{
  const result=analyzeCsv(csvText);
  const findingRows=result.findings.map(f=>({audit_run_id:run.id,user_id:userId,severity:f.severity,category:f.category,title:f.title,description:f.description,evidence:f.evidence}));
  const recommendationRows=result.findings.map(f=>({audit_run_id:run.id,user_id:userId,priority:f.recommendation.priority,title:f.recommendation.title,description:f.recommendation.description,expected_outcome:f.recommendation.expected_outcome}));

  if(findingRows.length){
   const {error:findingsError}=await admin.from("audit_findings").insert(findingRows);
   if(findingsError)throw new Error("Unable to save audit findings.");
   resultsPersisted=true;
  }
  if(recommendationRows.length){
   const {error:recommendationsError}=await admin.from("audit_recommendations").insert(recommendationRows);
   if(recommendationsError)throw new Error("Unable to save audit recommendations.");
  }
  resultsPersisted=true;

  const completedAt=new Date().toISOString();
  const {error:updateError}=await admin.from("audit_runs").update({
   status:"completed",row_count:result.rowCount,findings_count:result.findings.length,summary:result.summary,completed_at:completedAt
  }).eq("id",run.id).eq("user_id",userId);
  if(updateError)throw new Error("Unable to finalize the audit run.");

  // The audit result is authoritative once marked completed. Scheduling a future
  // optimization pass is a separate concern and must not turn a completed audit
  // into a failed audit if that secondary write is temporarily unavailable.
  let optimizationScheduled=true;
  const {error:programError}=await admin.from("optimization_programs").upsert({
   user_id:userId,status:"active",cadence_days:7,last_run_at:completedAt,
   next_run_at:new Date(Date.now()+7*86400000).toISOString(),updated_at:completedAt
  },{onConflict:"user_id"});
  if(programError){
   optimizationScheduled=false;
   await admin.from("automation_events").insert({
    user_id:userId,event_type:"optimization.schedule_failed",
    payload:{audit_run_id:run.id,message:"Audit completed; recurring optimization scheduling needs retry."}
   });
  }

  await admin.from("automation_events").insert({
   user_id:userId,event_type:"audit.completed",
   payload:{audit_run_id:run.id,asset_id:assetId,findings:result.findings.length,rows:result.rowCount}
  });
  return {auditRunId:run.id,rowCount:result.rowCount,findingsCount:result.findings.length,summary:result.summary,optimizationScheduled};
 }catch(error){
  if(resultsPersisted){
   try{await rollbackResults();}catch(rollbackError){
    await markFailed(rollbackError);
    throw rollbackError;
   }
  }
  await markFailed(error);
  throw error;
 }
}
