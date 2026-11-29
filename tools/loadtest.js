// usage: node loadtest.js PORT PW N DURATION_SEC
const [port,pw,N,DUR]=[process.argv[2],process.argv[3],+process.argv[4],+process.argv[5]];
const URL='ws://localhost:'+port+'/ws';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let connected=0, finals=0, fail=0; const lat=[]; let meCount=0; const cheaters=[]; const results=[];
function player(i,cheat){
  return new Promise(res=>{
    const ws=new WebSocket(URL); let phase='lobby', timer=null, rate=3+Math.random()*7, id=null;
    ws.onopen=()=>{connected++; ws.send(JSON.stringify({t:'hello',role:'player',name:(cheat?'CHEAT':'P')+i}));res(ws);};
    ws.onerror=()=>{fail++;res(null);};
    ws.onmessage=e=>{const m=JSON.parse(e.data);
      if(m.t==='phase'){phase=m.phase; if(phase==='racing'&&!timer){let acc=0;timer=setInterval(()=>{ if(ws.readyState!==1)return; acc+=rate*0.1; let n=Math.floor(acc); acc-=n; if(cheat)n=200; if(n>0)ws.send(JSON.stringify({t:'tap',n}));},100);} if(phase!=='racing'&&timer){clearInterval(timer);timer=null;}}
      else if(m.t==='me'){meCount++; lat.push(Date.now()-m.now);}
      else if(m.t==='final'){finals++; results.push({cheat,k:m.k,r:m.r});}
    };
  });
}
(async()=>{
  const host=new WebSocket(URL); await new Promise(r=>host.onopen=r);
  host.send(JSON.stringify({t:'hello',role:'host',pw}));
  const cmd=o=>host.send(JSON.stringify({t:'cmd',...o}));
  cmd({a:'newgame'}); await sleep(200); cmd({a:'config',config:{durationSec:DUR,tapsPerLap:25,maxCps:14}}); await sleep(200);
  const t0=Date.now(); const socks=[];
  for(let i=0;i<N;i++){socks.push(await player(i,i<5)); if(i%50===49)await sleep(50);}
  console.log('connected',connected,'/',N,'fail',fail,'in',Date.now()-t0,'ms');
  await sleep(1000);
  cmd({a:'start'});
  await sleep(6000+DUR*1000+2500);
  lat.sort((a,b)=>a-b); const q=p=>lat[Math.floor(lat.length*p)];
  console.log('finals received',finals,'/',N,' me-msgs',meCount);
  console.log('me latency ms p50',q(.5),'p95',q(.95),'p99',q(.99),'max',lat[lat.length-1]);
  const honest=results.filter(r=>!r.cheat).map(r=>r.k), ch=results.filter(r=>r.cheat).map(r=>r.k);
  console.log('honest taps min/avg/max',Math.min(...honest),Math.round(honest.reduce((a,b)=>a+b,0)/honest.length),Math.max(...honest));
  console.log('cheater taps (cap 14/s x',DUR,'s =',14*DUR+14,'max):',ch.join(','));
  const ranks=results.map(r=>r.r).sort((a,b)=>a-b); console.log('ranks unique',new Set(ranks).size,'min',ranks[0],'max',ranks[ranks.length-1]);
  process.exit(0);
})();
