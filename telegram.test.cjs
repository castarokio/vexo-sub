'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {buildMultipartPhoto,parseTelegramCommand,createTelegramClient,parseRetryAfterSeconds}=require('./telegram.cjs');

test('buildMultipartPhoto preserves LF verbatim without CRLF normalization and keeps binary payload intact',()=>{
  const caption='Line 1\nLine 2\nLine 3';
  const jpeg=Buffer.from([0xFF,0xD8,0xFF,0xDB,0x00,0x01,0x0A,0x0D,0xFF,0xD9]);
  const {body,contentType}=buildMultipartPhoto({chat_id:'12345',caption,caption_entities:'[]'},'photo','banner.jpg',jpeg);
  assert.match(contentType,/^multipart\/form-data; boundary=/);
  const str=body.toString('latin1');
  assert.ok(str.includes('Line 1\nLine 2\nLine 3'),'LF inside caption must not be converted to CRLF');
  assert.ok(!str.includes('Line 1\r\nLine 2'),'Must not introduce CRLF inside caption');
  assert.ok(body.includes(jpeg),'Binary payload bytes must be embedded verbatim');
});

test('parseTelegramCommand handles deep links, @bot suffixes and timed search/verify states',()=>{
  const searchPending=new Map([['u1',Date.now()]]);
  const verifyPending=new Map([['u2',{method:'binance_pay',at:Date.now()}]]);
  const redeemPending=new Map([['u3',Date.now()]]);
  assert.equal(parseTelegramCommand('/start item_abc','u1',{searchPending,verifyPending,redeemPending}),'item:abc');
  assert.equal(parseTelegramCommand('/start wallet','u1',{searchPending,verifyPending,redeemPending}),'wallet');
  assert.equal(parseTelegramCommand('/start shop','u1',{searchPending,verifyPending,redeemPending}),'shop');
  assert.equal(parseTelegramCommand('/start redeem','u1',{searchPending,verifyPending,redeemPending}),'redeem:start');
  assert.equal(parseTelegramCommand('/redeem','u1',{searchPending,verifyPending,redeemPending}),'redeem:start');
  assert.equal(parseTelegramCommand('/shop@vexosubbot','u1',{searchPending,verifyPending,redeemPending}),'shop');
  assert.equal(parseTelegramCommand('chatgpt','u1',{searchPending,verifyPending,redeemPending}),'query:chatgpt');
  assert.equal(parseTelegramCommand('4725681234','u2',{searchPending,verifyPending,redeemPending}),'verifySubmit:binance_pay:4725681234');
  assert.equal(parseTelegramCommand('VEXO-AB12-CD34','u3',{searchPending,verifyPending,redeemPending}),'redeemSubmit:VEXO-AB12-CD34');
  assert.equal(parseRetryAfterSeconds('12'),12);
  assert.equal(parseRetryAfterSeconds('999'),60);
  assert.equal(parseRetryAfterSeconds('invalid'),5);
});

test('createTelegramClient maps 429/403/400 accurately and invalidates cached banner on mtime change',async()=>{
  const tmp=path.join(os.tmpdir(),'vx-banner-'+crypto.randomUUID()+'.jpg');
  fs.writeFileSync(tmp,Buffer.from([0xFF,0xD8,0xFF,0xD9]));
  const calls=[];
  const client=createTelegramClient({
    env:{TELEGRAM_BOT_TOKEN:'TEST_TOKEN'},
    fs,bannerPath:tmp,
    logger:{error(){}},
    fetchImpl:async(url,opts)=>{
      calls.push({url,body:opts.body,ct:opts.headers['Content-Type']});
      if(calls.length===1){
        return {json:async()=>({ok:true,result:{message_id:1,photo:[{file_id:'FID_1'}]}})};
      }
      if(calls.length===2){
        return {json:async()=>({ok:true,result:{message_id:2,photo:[{file_id:'FID_1'}]}})};
      }
      if(calls.length===3){
        return {json:async()=>({ok:false,error_code:429,description:'Too Many Requests',parameters:{retry_after:7}})};
      }
      if(calls.length===4){
        return {json:async()=>({ok:false,error_code:403,description:'Forbidden: bot was blocked by the user'})};
      }
      if(calls.length===5){
        return {json:async()=>({ok:false,error_code:400,description:'Bad Request: message is not modified'})};
      }
      return {json:async()=>({ok:true,result:{message_id:6,photo:[{file_id:'FID_2'}]}})};
    }
  });
  try{
    // Call 1: multipart upload caches FID_1
    await client.tgPhoto('111',{text:'a\nb',entities:[]},{inline_keyboard:[]});
    assert.match(calls[0].ct,/^multipart\/form-data/);
    assert.equal(client.getBannerFileId(),'FID_1');
    // Call 2: reuses FID_1 via JSON
    await client.tgPhoto('111',{text:'a\nb',entities:[]},{inline_keyboard:[]});
    assert.equal(calls[1].ct,'application/json');
    assert.equal(JSON.parse(calls[1].body).photo,'FID_1');
    // Call 3: 429 throws rate_limited with retryAfter (does not block inline)
    await assert.rejects(()=>client.tg('sendMessage',{chat_id:'111',text:'hi'}),err=>err.message==='rate_limited'&&err.code===429&&err.retryAfter===7);
    // Call 4: 403 throws blocked
    await assert.rejects(()=>client.tg('sendMessage',{chat_id:'111',text:'hi'}),err=>err.message==='blocked'&&err.code===403);
    // Call 5: "message is not modified" resolves cleanly
    assert.equal(await client.tg('editMessageCaption',{chat_id:'111'}),undefined);
    // Call 6: touching banner mtime forces fresh multipart upload
    const future=new Date(Date.now()+5000);
    fs.utimesSync(tmp,future,future);
    await client.tgPhoto('111',{text:'new',entities:[]},{inline_keyboard:[]});
    assert.match(calls[5].ct,/^multipart\/form-data/);
    assert.equal(client.getBannerFileId(),'FID_2');
  }finally{
    fs.rmSync(tmp,{force:true});
  }
});
