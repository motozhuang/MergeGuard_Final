import {db,get,github} from './common.js';
import {UpdateCommand} from '@aws-sdk/lib-dynamodb';
import {getInstallationToken} from './github-app.js';
export async function handler(event){
 const id=event.scan_id||event.detail?.scan_id;if(!id)throw Error('scan_id required');
 const j=await get(id);
 if(!j)return {skipped:'scan not found',scan_id:id};
 if(!['COMPLETED','FAILED','TIMED_OUT'].includes(j.status))return {skipped:'scan not terminal',scan_id:id};
 if(j.check_published_at)return {skipped:'already published',scan_id:id,check_run_id:j.check_run_id};
 if(!/^[\w.-]+\/[\w.-]+$/.test(j.repository||'')||!/^[a-f0-9]{40}$/.test(j.sha||''))throw Error('Invalid repository or SHA');
 if(process.env.ALLOWED_REPO && j.repository.toLowerCase()!==process.env.ALLOWED_REPO.toLowerCase())throw Error('Repository not authorized');
 let conclusion='failure',summary=j.error||j.status;
 if(j.status==='COMPLETED'){
  const report=j.report;
  if(!report||!Number.isInteger(report.count)||!Number.isInteger(report.high)||report.high<0||report.count<report.high)throw Error('Completed scan has invalid report');
  conclusion=report.high>0?'failure':'success';summary=`${report.count} findings, ${report.high} HIGH severity`;
 }
 const token=await getInstallationToken(j.repository);
 const body={name:'MergeGuard SAST',head_sha:j.sha,status:'completed',conclusion,completed_at:new Date().toISOString(),external_id:id,output:{title:`MergeGuard ${j.status}`,summary}};
 // A network failure after creation or concurrent invocations can still duplicate checks.
 const r=await github(`/repos/${j.repository}/check-runs`,'POST',body,token);
 console.log(JSON.stringify({scan_id:id,check_run_id:r.id,check_url:r.html_url,conclusion}));
 await db.send(new UpdateCommand({TableName:process.env.TABLE_NAME,Key:{scan_id:id},UpdateExpression:'SET check_published_at=:t, check_run_id=:r',ConditionExpression:'attribute_not_exists(check_published_at)',ExpressionAttributeValues:{':t':Date.now(),':r':r.id}})).catch(e=>{if(e.name!=='ConditionalCheckFailedException')throw e;});
 return {success:true,scan_id:id,check_run_id:r.id,check_url:r.html_url,conclusion};
}
