export function intakeEnabled(request,env){
 const url=new URL(request.url);
 if(env.ENVIRONMENT==='local')return env.DFY_FORM_LOCAL_ENABLED==='true'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(env.DFY_FORM_ENABLED!=='true'||url.protocol!=='https:')return false;
 const hosts=env.ENVIRONMENT==='production'?['crush-note-api.aldoramadhan16.workers.dev','product.internal']:env.ENVIRONMENT==='sandbox'?['crush-note-sandbox-api.aldoramadhan16.workers.dev','product.internal']:[];
 return hosts.includes(url.hostname);
}
