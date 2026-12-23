// Reference queue model, not a real player, no network/DOM. Pure reducer.
// Mount, dispose, play commands must be serialized by production effect runner.
export const initial = (entries, prefs={}) => ({
  entries: entries.map(x=>({...x})), index:-1, generation:0, state:'idle',
  prefs:{autoNext:true,autoSkip:true,repeat:'off',...prefs},
  failed:[], position:0, confirmed:false, reason:null
});
const result=(s,...commands)=>({state:s,commands});
function select(s,index,{reset=false,requestPlay=false}={}) {
  const gen=s.generation+1;
  if(index<0||index>=s.entries.length) return result({...s,generation:gen,index:-1,state:'queue-ended',confirmed:false}, {type:'dispose',generation:s.generation});
  const item=s.entries[index];
  return result({...s,index,generation:gen,state:'loading',confirmed:false,position:0,reason:null,failed:reset?[]:s.failed,requestPlay},
    {type:'dispose',generation:s.generation},{type:'mount',generation:gen,item});
}
function successor(s,fail=false){
  if(!fail&&s.prefs.repeat==='one')return s.index;
  for(let offset=1;offset<=s.entries.length;offset++){
    let i=s.index+offset;
    if(i>=s.entries.length){if(s.prefs.repeat!=='all')return -1;i%=s.entries.length;}
    if(!fail || !s.failed.includes(s.entries[i].id))return i;
  }
  return -1;
}
export function reduce(s,e){
  if(e.generation!==undefined && e.generation!==s.generation)return result(s);
  switch(e.type){
    case 'select':return select(s,e.index,{reset:true,requestPlay:!!e.requestPlay});
    case 'next':return select(s,successor({...s,prefs:{...s.prefs,repeat:s.prefs.repeat==='all'?'all':'off'}}),{reset:true,requestPlay:!!e.requestPlay});
    case 'previous':return select(s,s.index-1,{reset:true,requestPlay:!!e.requestPlay});
    case 'ready':
      if(s.state!=='loading')return result(s);
      return result({...s,state:'ready',reason:null},...(s.requestPlay?[{type:'play',generation:s.generation}]:[]));
    // Still loading, only later than expected: the player stays mounted and may become ready.
    case 'slow':
      return s.state==='loading'?result({...s,reason:'slow'}):result(s);
    case 'play-request':
      if(s.state==='loading')return result({...s,requestPlay:true});
      if(!['ready','paused','blocked-autoplay'].includes(s.state))return result(s);
      return result({...s,requestPlay:true},{type:'play',generation:s.generation});
    case 'pause-request':
      if(s.state==='loading'||s.state==='ready')return result({...s,requestPlay:false},{type:'pause',generation:s.generation});
      if(!['playing','buffering'].includes(s.state))return result(s);
      return result({...s,requestPlay:false},{type:'pause',generation:s.generation});
    case 'playing':
      if(!['ready','paused','playing','buffering','blocked-autoplay'].includes(s.state))return result(s);
      return result({...s,state:'playing',confirmed:true,reason:null});
    case 'paused':
      if(!['playing','buffering','ready'].includes(s.state))return result(s);
      return result({...s,state:'paused',requestPlay:false});
    case 'buffering':
      if(!['playing','ready','buffering'].includes(s.state))return result(s);
      return result({...s,state:'buffering'});
    case 'position':
      if(!['playing','paused','buffering'].includes(s.state)||!Number.isFinite(e.seconds)||e.seconds<0)return result(s);
      return result({...s,position:e.seconds});
    case 'autoplay-blocked':
      if(!['ready','buffering'].includes(s.state))return result(s);
      return result({...s,state:'blocked-autoplay',reason:'autoplay-blocked',requestPlay:false});
    case 'ended':
      if(!s.confirmed||!['playing','paused','buffering'].includes(s.state))return result(s);
      if(!s.prefs.autoNext)return result({...s,state:'ended',requestPlay:false});
      return select(s,successor(s),{reset:true,requestPlay:true});
    case 'error':{
      if(!['loading','ready','playing','paused','buffering','blocked-autoplay'].includes(s.state))return result(s);
      // Temporary network/offline and permission/consent are distinct; user may retry.
      if(e.reason==='offline'||e.reason==='network'||e.reason==='consent'||e.reason==='permission')
        return result({...s,state:'unavailable',reason:e.reason,requestPlay:false});
      const failed=[...new Set([...s.failed,s.entries[s.index].id])], nextState={...s,failed,state:'unavailable',reason:e.reason,requestPlay:false};
      if(!s.prefs.autoSkip||!['restricted','missing','unsupported','link-only'].includes(e.reason))return result(nextState);
      const n=successor(nextState,true);
      if(n===-1)return result({...nextState,state:'queue-exhausted'},{type:'dispose',generation:s.generation});
      return select(nextState,n,{requestPlay:!!s.requestPlay||s.state==='playing'||s.state==='buffering'});
    }
    case 'retry':
      return ['unavailable','queue-exhausted'].includes(s.state)||(s.state==='loading'&&s.reason==='slow')?select(s,s.index,{reset:true,requestPlay:!!e.requestPlay}):result(s);
    case 'stop':
      return result({...s,generation:s.generation+1,state:'idle',index:-1,confirmed:false,requestPlay:false},{type:'dispose',generation:s.generation});
    default:return result(s);
  }
}
