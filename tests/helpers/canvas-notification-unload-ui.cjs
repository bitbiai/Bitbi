// Real notification observer and API wrapper; only transport replies are synthetic.
module.exports=async({page,expect,info})=>{
 await page.goto('/plain-video');
 await page.evaluate(async()=>{
  const {createCanvasNotifications}=await import('/js/pages/canvas/notifications.js');
  const s=window.notificationUnloadProbe={reads:[],phase:'initial',pending:false,fail:false};const nativeFetch=window.fetch;
  window.fetch=(url,init)=>{
   const endpoint=new URL(typeof url==='string'?url:url.url,location.href).pathname;
   if(endpoint==='/api/account/canvas/notifications/client')return new Promise(resolve=>{const body=JSON.parse(init.body);s.pending=true;s.release=()=>resolve(new Response(JSON.stringify({ok:true,data:{viewerId:'fixture-owner',item:{id:'saved-item',code:body.code,createdAt:new Date().toISOString(),readAt:null}}}),{headers:{'Content-Type':'application/json'}}));});
   if(endpoint==='/api/account/canvas/notifications'){s.reads.push(s.phase);if(s.fail)return Promise.resolve(new Response(JSON.stringify({ok:false,code:'fixture_unavailable'}),{status:503,headers:{'Content-Type':'application/json'}}));return Promise.resolve(new Response(JSON.stringify({ok:true,data:{viewerId:'fixture-owner',items:[],unreadCount:0,totalCount:0,inboxRevision:0}}),{headers:{'Content-Type':'application/json'}}));}
   return nativeFetch(url,init);
  };
  const button=document.createElement('button'),panel=document.createElement('div');document.body.append(button,panel);
  s.center=createCanvasNotifications({button,panel,german:false});s.center.start();
 });
 await expect.poll(()=>page.evaluate(()=>notificationUnloadProbe.reads.length)).toBe(1);
 await page.evaluate(()=>notificationUnloadProbe.center.publish({text:'synthetic persisted notice',code:'canvas_client_notice'}));
 await expect.poll(()=>page.evaluate(()=>notificationUnloadProbe.pending)).toBe(true);
 let result;
 try {
  const cancelled=await page.evaluate(()=>{
   const s=notificationUnloadProbe;s.center.refresh();s.phase='before-pagehide';
   window.addEventListener('beforeunload',e=>e.preventDefault(),{once:true});
   const cancelled=!window.dispatchEvent(new Event('beforeunload',{cancelable:true}));s.release();return cancelled;
  });
  // The saved row is painted only after the held delivery and observer settle.
  // One timer turn does not prove Response.json() completion in every engine.
  await expect(page.locator('[data-notification-id="saved-item"]')).toHaveCount(1);
  const before=await page.evaluate(()=>{const s=notificationUnloadProbe,before=s.reads.slice();s.phase='cancelled-recovery';s.center.refresh();return before;});
  expect(cancelled).toBe(true);expect(before).not.toContain('before-pagehide');
  await expect.poll(()=>page.evaluate(()=>notificationUnloadProbe.reads.includes('cancelled-recovery'))).toBe(true);
  await page.evaluate(()=>{const s=notificationUnloadProbe;s.phase='real-error';s.fail=true;s.center.refresh();});
  await expect(page.locator('[role=status]')).toContainText('Connection interrupted');
  result={cancelled,before,after:await page.evaluate(()=>notificationUnloadProbe.reads.slice()),offline:true};
 } finally {
  await info.attach('lifecycle',{body:JSON.stringify(result||await page.evaluate(()=>({reads:notificationUnloadProbe.reads,text:document.body.textContent}))),contentType:'application/json'});
  await page.evaluate(()=>notificationUnloadProbe.center.stop());
 }
};
