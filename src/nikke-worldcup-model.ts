import type {Nikke} from './deck-model';
export type WorldcupEntrant=Pick<Nikke,'id'|'name'|'imageUrl'>&Partial<Nikke>&{isNpc?:boolean};
export interface WorldcupScope{includeMassProduced:boolean;includeCollaboration:boolean;includeNpc?:boolean}
export function worldcupParticipants<T extends WorldcupEntrant>(catalog:T[],scope:WorldcupScope){return catalog.filter(n=>n.isNpc?scope.includeNpc===true:(scope.includeMassProduced||n.rank!=='R')&&(scope.includeCollaboration||n.company!=='Abnormal'));}
export interface WorldcupState{pool:string[];next:string[];index:number;picks:number;round:number;total:number;semifinalLosers?:string[];thirdPlace?:string;runnerUp?:string;ensureSemifinals?:boolean}
export function worldcupMatchCount(state:WorldcupState){
 const size=state.pool.length;
 return state.ensureSemifinals&&(size===5||size===6)?size-4:Math.floor(size/2);
}
export function isThirdPlaceMatch(state:WorldcupState){
 return state.pool.length===2&&state.semifinalLosers?.length===2&&!state.thirdPlace;
}
export function worldcupPair(state:WorldcupState){
 return isThirdPlaceMatch(state)?state.semifinalLosers!:state.pool.slice(state.index,state.index+2);
}
export function shuffled<T>(items:T[],random= Math.random){const result=[...items];for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;}
export function startWorldcup(ids:string[],random=Math.random):WorldcupState{const pool=shuffled([...new Set(ids)],random);if(pool.length<2)throw Error('대결할 니케가 부족해요.');return {pool,next:[],index:0,picks:0,round:1,total:pool.length,ensureSemifinals:true};}
export function chooseNikke(state:WorldcupState,id:string,random=Math.random):WorldcupState{
 const pair=worldcupPair(state);
 if(state.pool.length<2||!pair.includes(id))return state;
 if(isThirdPlaceMatch(state))return {...state,thirdPlace:id};
 const loser=pair.find(entrant=>entrant!==id)!;
 const next=[...state.next,id];const index=state.index+2;const result={...state,next,index,picks:state.picks+1};
 if(state.pool.length===2)result.runnerUp=loser;
 if(index===worldcupMatchCount(state)*2){
  if(state.pool.length===4)result.semifinalLosers=state.pool.filter(entrant=>!next.includes(entrant));
  next.push(...state.pool.slice(index));
  return {...result,pool:shuffled(next,random),next:[],index:0,round:state.round+1,ensureSemifinals:true};
 }
 return result;
}
export function validWorldcup(value:unknown,ids:Set<string>):value is WorldcupState{
 if(!value||typeof value!=='object')return false;const s=value as WorldcupState;
 if(!Array.isArray(s.pool)||!s.pool.length||!Array.isArray(s.next)||![s.index,s.picks,s.round,s.total].every(Number.isInteger))return false;
 if(!s.pool.every(id=>typeof id==='string'&&ids.has(id))||new Set(s.pool).size!==s.pool.length||!s.next.every(id=>s.pool.slice(0,s.index).includes(id))||new Set(s.next).size!==s.next.length)return false;
 const losers=s.semifinalLosers;
 if(losers!==undefined&&(s.pool.length>2||!Array.isArray(losers)||losers.length!==2||new Set(losers).size!==2||!losers.every(id=>ids.has(id)&&!s.pool.includes(id))))return false;
 if(s.thirdPlace!==undefined&&(s.pool.length>2||losers?.length!==2||!losers.includes(s.thirdPlace)))return false;
 if(s.runnerUp!==undefined&&(s.pool.length!==1||!ids.has(s.runnerUp)||s.pool.includes(s.runnerUp)||losers?.includes(s.runnerUp)))return false;
 return (s.ensureSemifinals===undefined||typeof s.ensureSemifinals==='boolean')&&s.total>=s.pool.length&&s.total<=ids.size&&s.index>=0&&s.index%2===0&&s.index<s.pool.length&&s.next.length===s.index/2&&s.picks>=0&&s.picks<s.total&&s.round>=1&&(s.pool.length===1?s.picks===s.total-1:s.index<worldcupMatchCount(s)*2);
}
