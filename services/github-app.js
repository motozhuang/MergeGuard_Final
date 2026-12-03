import crypto from 'node:crypto';
import {secret,github} from './common.js';
let cached;
export function createJWT(appId, privateKey, now=Math.floor(Date.now()/1000)) {
 const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const data=`${encode({alg:'RS256',typ:'JWT'})}.${encode({iat:now-60,exp:now+540,iss:String(appId)})}`;
 return `${data}.${crypto.sign('RSA-SHA256',Buffer.from(data),privateKey.replace(/\\n/g,'\n')).toString('base64url')}`;
}
export async function getInstallationToken(repository){
 const cfg=await secret();
 const {github_app_id:appId,github_installation_id:installationId,github_app_private_key:privateKey}=cfg;
 if(!appId||!installationId||!privateKey)throw Error('GitHub App configuration missing');
 const cacheKey=`${appId}:${installationId}:${repository}`;
 if(cached?.key===cacheKey&&Date.now()<cached.expires-60000)return cached.token;
 const result=await github(`/app/installations/${installationId}/access_tokens`,'POST',{repositories:[repository.split('/')[1]],permissions:{checks:'write'}},createJWT(appId,privateKey));
 if(!result.token||!Number.isFinite(Date.parse(result.expires_at)))throw Error('Invalid installation token response');
 cached={key:cacheKey,token:result.token,expires:Date.parse(result.expires_at)};
 return cached.token;
}
