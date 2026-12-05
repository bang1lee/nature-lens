// Node >=22.18. All secrets belong in process environment outside the repository.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {homedir} from 'node:os';
import {SupabaseQuotaLedger} from './supabase-quota.mjs';
import {QuotaLedger} from './quota.mjs';
import {DiscoveryStore} from './discovery-store.mjs';
import {LensCampStore} from './camp-store.mjs';
import {LensVaultStore} from './vault-store.mjs';
import {createSupabaseAuthenticator} from './supabase-auth.mjs';
import {createGateway} from './gateway.mjs';
const env=process.env;
const database=env.IDENTIFY_LEDGER_PATH||join(homedir(),'.local/share/nature-lens/identify.sqlite');
const vaultDir=env.LENS_VAULT_DIR||join(homedir(),'.local/share/nature-lens/vault');
const remoteLedger=env.IDENTIFY_LEDGER_BACKEND==='supabase';
if(!remoteLedger)mkdirSync(dirname(database),{recursive:true,mode:0o700});
const ledger=remoteLedger?new SupabaseQuotaLedger(env.SUPABASE_URL||'',env.SUPABASE_SERVICE_ROLE_KEY||''):new QuotaLedger(database);
const vault=new LensVaultStore(vaultDir,{
 guestSecret:env.LENS_GUEST_AUTH_SECRET||'',
 guestSecretPath:env.LENS_GUEST_SECRET_PATH||'',
 maxTotalPhotoBytes:Number(env.LENS_MAX_VAULT_BYTES)||undefined,
});
const camp=new LensCampStore(vaultDir,{
 maxTotalPhotoBytes:Number(env.LENS_MAX_CAMP_BYTES)||undefined,
 maxBoards:Number(env.LENS_MAX_CAMP_BOARDS)||undefined,
});
const authURL=env.SUPABASE_URL||'';
if(authURL&&!authURL.startsWith('https://'))throw new Error('SUPABASE_URL must use HTTPS');
const gateway=createGateway({
 enabled:env.IDENTIFY_ENABLED==='true'&&Boolean(authURL&&env.SUPABASE_PUBLISHABLE_KEY),
 origins:(env.IDENTIFY_ALLOWED_ORIGINS||'http://127.0.0.1:3107,http://localhost:3107').split(',').map(x=>x.trim()).filter(Boolean),
 keys:{plant:env.PLANTNET_API_KEY||'',insect:env.KINDWISE_INSECT_API_KEY||''},policyUrl:env.IDENTIFY_POLICY_URL||'',
 geminiKey:env.GEMINI_API_KEY||env.GOOGLE_API_KEY||'',
 demoIdentify:env.LENS_DEMO_IDENTIFY==='true',
 guestNameAuthEnabled:env.LENS_GUEST_AUTH_ENABLED==='true',
 trustProxy:env.TRUST_PROXY==='true',
 trustProxyMode:env.TRUST_PROXY_MODE||(env.TRUST_PROXY==='true'?'standard':'none'),
 trustProxyHops:Number(env.TRUST_PROXY_HOPS)||1,
},{ledger,vault,camp,discovery:env.DISCOVERY_ENABLED==='true'?new DiscoveryStore(authURL,env.SUPABASE_SERVICE_ROLE_KEY):undefined,
 authenticate:createSupabaseAuthenticator(authURL,env.SUPABASE_PUBLISHABLE_KEY)});
const HOST_HEADER_RE=/^[a-z0-9._:\[\]-]{1,255}$/i;
const server=createServer(async(req,res)=>{
 try {
  const hostHeader=req.headers.host;
  if(typeof hostHeader==='string'&&!HOST_HEADER_RE.test(hostHeader)){res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"invalid-host"}');return;}
  if(!req.url?.startsWith('/')){res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"invalid-request"}');return;}
  if(req.url==='/health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"status":"ok"}');return;}
  const request=new Request(`http://localhost${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
  const result=await gateway(request,{peerIp:req.socket?.remoteAddress||''});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"internal-error"}');}
});
server.requestTimeout=30_000;server.headersTimeout=10_000;
server.listen(Number(env.PORT||env.IDENTIFY_PORT||8787),env.IDENTIFY_HOST||'127.0.0.1',()=>console.log('Identification gateway listening; provider access requires explicit server configuration.'));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>{ledger.close();vault.close();camp.close();process.exit(0);}));
