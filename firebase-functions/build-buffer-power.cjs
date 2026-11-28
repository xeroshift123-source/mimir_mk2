const {buildSync}=require('esbuild');
const catalog=require('../public/data/nikkes.json').filter(n=>[5169,5065,5130].includes(n.blablaNameCode));
buildSync({stdin:{contents:`
 import {profileGrowth} from './src/account-profile';
 import {level40Attack} from './src/profile-controls';
 const catalog=${JSON.stringify(catalog)};
 export function bufferPowers(profile){
  if(!Array.isArray(profile?.characters)||!Array.isArray(profile.recycleRoom))return {};
  const {roster}=profileGrowth({profile,scores:{}},catalog);
  const powers={};
  for(const g of roster){
   const value=level40Attack(g);
   if(Number.isSafeInteger(value))powers[g.nikke.blablaNameCode]=value;
  }
  return powers;
 }
 `,resolveDir:require('path').resolve(__dirname,'..')},bundle:true,platform:'node',format:'cjs',outfile:require('path').join(__dirname,'buffer-power.generated.cjs')});
