import fs from 'node:fs';let p='src/account-client.ts',s=fs.readFileSync(p,'utf8');
s=s.replace("export async function api<T>(path:string,body?:unknown):Promise<T>{if(isTestAccount())", "export const usesFirebase=import.meta.env.VITE_ACCOUNT_BACKEND!=='oci';\nexport async function api<T>(path:string,body?:unknown):Promise<T>{if(isTestAccount())");
s=s.replace(" as T;let response:Response;", " as T;if(usesFirebase)return (await (await import('./firebase-client')).firebaseApi(path,body)) as T;let response:Response;");
s=s.replace("const accountReady=loadSession(false)","const accountReady=loadSession(false)");
s=s.replace("export const accountReady=loadSession(false);", "export const accountReady=loadSession(false);\nif(usesFirebase)void accountReady.then(async()=>{const {watchFirebaseAuth}=await import('./firebase-client');watchFirebaseAuth(()=>{if(!isTestAccount())void loadSession();});});");
s=s.replace('accounts/\'+selected.id','accounts/\'+encodeURIComponent(selected.id)');
s=s.replace("'/accounts/'+accountProfile.account.id", "'/accounts/'+encodeURIComponent(accountProfile.account.id)");
s=s.replace("<a class=\"account-google\" ${session.configured?'href=\"/api/auth/google\"':'aria-disabled=\"true\"'}>Google로 계속하기</a>","${usesFirebase?`<button class=\"account-google\" data-account=\"google-login\" ${!session.configured||busy?'disabled':''}>Google로 계속하기</button>`:`<a class=\"account-google\" ${session.configured?'href=\"/api/auth/google\"':'aria-disabled=\"true\"'}>Google로 계속하기</a>`}");
s=s.replace('OCI DB와 Google 로그인 설정을 완료하면 이용할 수 있어요.','Google 로그인 설정을 확인한 뒤 다시 시도해 주세요.');
s=s.replace("case 'dev-login':", "case 'google-login':await run(async()=>{await (await import('./firebase-client')).firebaseLogin();await loadSession();if(accountSession.user){if(!page)close();location.hash='/account';}});return;case 'dev-login':");
s=s.replace('1. 확인 코드를 발급하고 BLABLALINK 소개글에 추가해 주세요.','1. ${usesFirebase?\"‘미미르만만세’를\":\"확인 코드를 발급하고\"} BLABLALINK 소개글에 추가해 주세요.');
s=s.replace('10분 동안 유효해요. 기존 소개글에 코드를 덧붙이면 됩니다.','${usesFirebase?\"기존 미미르와 같은 확인 문구입니다.\":\"10분 동안 유효해요.\"} 기존 소개글에 덧붙이면 됩니다.');
// Re-render an already open login dialog/page when restored auth arrives.
s=s.replace("const observer=new MutationObserver", "document.addEventListener('mimir-account-changed',()=>{if(dialog.isConnected)render();},{signal:controller.signal});\n const observer=new MutationObserver");
fs.writeFileSync(p,s);
p='src/commander-journey.ts';s=fs.readFileSync(p,'utf8').replace('showAccountDialog,isTestAccount','showAccountDialog,isTestAccount');s=s.replace('api,accountSession,isTestAccount','api,accountSession,isTestAccount,usesFirebase');s=s.replace("let selected=[...state.displayedBadgeIds]", "const displayLimit=usesFirebase&&!isTestAccount()?4:10;let selected=[...state.displayedBadgeIds]");s=s.replace('${selected.length}/10','${selected.length}/${displayLimit}').replace('selected.length<10','selected.length<displayLimit').replace("notice='뱃지는 최대 10개까지 전시할 수 있어요.'", "notice=`뱃지는 최대 ${displayLimit}개까지 전시할 수 있어요.`");fs.writeFileSync(p,s);
p='src/deck-publish.ts';s=fs.readFileSync(p,'utf8').replace('isTestAccount}', 'isTestAccount,usesFirebase}').replace('maxlength=\"5000\"','maxlength=\"${usesFirebase?1200:5000}\"');fs.writeFileSync(p,s);
