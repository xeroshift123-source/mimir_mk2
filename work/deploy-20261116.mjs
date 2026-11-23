import fs from 'node:fs';
const config=JSON.parse(fs.readFileSync('C:/Users/xeros/AppData/Roaming/netlify/Config/config.json','utf8'));const token=config.users[config.userId].auth.token;
const siteId='ecedbbe5-df45-41e9-9eae-a698b0297a01';
const headers={Authorization:'Bearer '+token};
const before=await fetch('https://api.netlify.com/api/v1/sites/'+siteId,{headers});if(!before.ok)throw Error('Site lookup failed: '+before.status);const site=await before.json();if(site.id!==siteId||site.custom_domain!=='nikkemimir.xyz')throw Error('Unexpected production site');
fs.writeFileSync('work/production-before-20261116.json',JSON.stringify({id:site.id,domain:site.custom_domain,deployId:site.published_deploy?.id}));
const response=await fetch('https://api.netlify.com/api/v1/sites/'+siteId+'/deploys?title='+encodeURIComponent('MIMIR UI, recap and worldcup improvements'),{method:'POST',headers:{...headers,'Content-Type':'application/zip'},body:fs.readFileSync('work/mimir-release-20261116.zip')});if(!response.ok)throw Error('Deploy failed: '+response.status+' '+(await response.text()).slice(0,400));const deploy=await response.json();fs.writeFileSync('work/deploy-20261116.json',JSON.stringify({id:deploy.id,siteId:deploy.site_id,state:deploy.state,url:deploy.ssl_url,deployUrl:deploy.deploy_ssl_url}));console.log(JSON.stringify({id:deploy.id,state:deploy.state,url:deploy.ssl_url}));
