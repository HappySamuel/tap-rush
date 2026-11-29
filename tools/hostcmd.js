// usage: node hostcmd.js PORT PW '{"a":"bots","n":40}' ...
const [port,pw,...cmds]=process.argv.slice(2);
const ws=new WebSocket('ws://localhost:'+port+'/ws');
ws.onopen=()=>{ws.send(JSON.stringify({t:'hello',role:'host',pw}));
  let i=0;const next=()=>{ if(i>=cmds.length){setTimeout(()=>process.exit(0),300);return;} ws.send(JSON.stringify({t:'cmd',...JSON.parse(cmds[i++])})); setTimeout(next,200);}; setTimeout(next,200);};
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.t==='ack')console.log('ack',JSON.stringify(m)); if(m.t==='denied')console.log('DENIED');};
