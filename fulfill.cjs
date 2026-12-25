'use strict';
// VEXO SUB Live Supplier Fulfillment Engine (strictly opt-in via LIVE_FULFILLMENT_ENABLED=1).
// Uses exact verified API contracts for HMK, ASSM, DigitSpot, Toolverio, StoreBat, Tiger, and Bunny.
// Never logs delivery codes or API keys; caller must atomically debit wallet escrow before invoking.

function extractDeliveryText(source, raw){
  if(!raw||typeof raw!=='object')return '';
  if(source==='hmk'){
    if(typeof raw.content==='string'&&raw.content.trim())return raw.content.trim();
    if(Array.isArray(raw.items)&&raw.items.length)return raw.items.map(String).join('\n').trim();
  }
  if(source==='assm'){
    if(typeof raw.item==='string'&&raw.item.trim())return raw.item.trim();
    if(Array.isArray(raw.orders)&&raw.orders.length){
      const done=raw.orders.map(u=>typeof u?.item==='string'?u.item.trim():'').filter(Boolean);
      if(done.length)return done.join('\n');
    }
  }
  if(source==='ds'){
    if(Array.isArray(raw.items)&&raw.items.length)return raw.items.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n').trim();
    if(typeof raw.delivery==='string'&&raw.delivery.trim())return raw.delivery.trim();
    if(typeof raw.delivered_item==='string'&&raw.delivered_item.trim())return raw.delivered_item.trim();
  }
  if(source==='tvr'){
    const o=raw.order||raw;
    if(typeof o.delivery==='string'&&o.delivery.trim())return o.delivery.trim();
    if(Array.isArray(o.items)&&o.items.length)return o.items.map(x=>typeof x==='string'?x:(x?.value||x?.code||'')).filter(Boolean).join('\n').trim();
  }
  if(source==='bat'){
    if(typeof raw.delivery==='string'&&raw.delivery.trim())return raw.delivery.trim();
    if(typeof raw.code==='string'&&raw.code.trim())return raw.code.trim();
    if(Array.isArray(raw.items)&&raw.items.length)return raw.items.map(String).join('\n').trim();
  }
  if(source==='tiger'){
    if(Array.isArray(raw.delivery)&&raw.delivery.length)return raw.delivery.map(x=>typeof x==='string'?x:String(x??'')).map(s=>s.trim()).filter(Boolean).join('\n');
    if(typeof raw.delivery==='string'&&raw.delivery.trim())return raw.delivery.trim();
  }
  if(source==='bunny'){
    const o=raw.order||raw;
    if(typeof o.delivered_item==='string'&&o.delivered_item.trim())return o.delivered_item.trim();
    if(typeof raw.delivered_item==='string'&&raw.delivered_item.trim())return raw.delivered_item.trim();
  }
  return '';
}

function buildOrderRequest(source, route, idempotencyKey, env){
  if(!route||route.id===undefined||route.id===null)return null;
  if(!/^[a-z0-9._:-]{8,64}$/i.test(String(idempotencyKey||'')))return null;
  if(source==='hmk'&&env.HMK_KEY){
    return {
      url:'https://api.hmk.digital/api/v1/orders',
      headers:{'X-API-Key':env.HMK_KEY,'Content-Type':'application/json'},
      body:{product_id:route.id,quantity:1,idempotency_key:idempotencyKey,customer_input:null}
    };
  }
  if(source==='assm'&&env.ASSM_KEY){
    return {
      url:'https://api.assmofficial.store/v1/orders',
      headers:{Authorization:'Bearer '+env.ASSM_KEY,'Idempotency-Key':idempotencyKey,'Content-Type':'application/json'},
      body:{product_id:route.id,quantity:1}
    };
  }
  if(source==='ds'&&env.DIGITSPOT_KEY){
    return {
      url:'https://bot.digit-spot.com/v1/orders',
      headers:{Authorization:'Bearer '+env.DIGITSPOT_KEY,'Idempotency-Key':idempotencyKey,'Content-Type':'application/json'},
      body:{product_id:route.id,quantity:1}
    };
  }
  if(source==='tvr'&&env.TOOLVERIO_KEY){
    return {
      url:'https://api.toolverio.com/v1/orders',
      headers:{Authorization:'Bearer '+env.TOOLVERIO_KEY,'Idempotency-Key':idempotencyKey,'Content-Type':'application/json'},
      body:{product_id:route.id,quantity:1}
    };
  }
  if(source==='bat'&&env.STOREBAT_KEY){
    return {
      url:'https://storebat.sarl/api/reseller/orders',
      headers:{'X-Reseller-Key':env.STOREBAT_KEY,'Content-Type':'application/json'},
      body:{product_id:route.id,quantity:1,idempotency_key:idempotencyKey}
    };
  }
  if(source==='tiger'&&env.TIGER_KEY){
    return {
      url:'https://bot-production-36e9d811.up.railway.app/api/v1/orders',
      headers:{Authorization:'Bearer '+env.TIGER_KEY,'Idempotency-Key':idempotencyKey,'Content-Type':'application/json'},
      body:{product_id:String(route.id),quantity:1}
    };
  }
  if(source==='bunny'&&env.BUNNY_KEY){
    const pid=Number(route.id);
    if(!Number.isSafeInteger(pid)||pid<1)return null;
    const sellUsd=Number(Math.max((Number(route.cost)||0)/100,0.01).toFixed(2));
    return {
      url:'https://bunnytoolsbot.tech/api/v1/order/create',
      headers:{'X-API-Key':env.BUNNY_KEY,'Content-Type':'application/json'},
      body:{product_id:pid,quantity:1,selling_price:sellUsd}
    };
  }
  return null;
}

function classifyOutcome(source, httpStatus, raw){
  if(!raw||typeof raw!=='object')return {outcome:'review',reason:'invalid_response'};
  if(source==='hmk'){
    if(raw.error){
      if(raw.error.code==='delivery_failed')return {outcome:'refund',reason:'delivery_failed'};
      if(raw.error.charged===false)return {outcome:'refund',reason:String(raw.error.code||'rejected')};
      return {outcome:'review',reason:String(raw.error.code||'unknown')};
    }
    const st=String(raw.status||'').toLowerCase();
    if(st==='delivered'){
      const code=extractDeliveryText('hmk',raw);
      return code?{outcome:'delivered',supplierOrderId:String(raw.id||''),code}:{outcome:'review',reason:'missing_content',supplierOrderId:String(raw.id||'')};
    }
    if(st==='pending')return {outcome:'pending',supplierOrderId:String(raw.id||''),waiting:Boolean(raw.waiting_for_stock)};
    if(st==='failed')return {outcome:'refund',reason:'supplier_failed',supplierOrderId:String(raw.id||'')};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:String(raw.id||'')};
  }
  if(source==='assm'){
    if(raw.error){
      const c=String(raw.error.code||'');
      if(['insufficient_balance','out_of_stock','validation_error','bad_request','not_found'].includes(c))return {outcome:'refund',reason:c};
      return {outcome:'review',reason:c||'unknown'};
    }
    const st=String(raw.status||'').toLowerCase();
    const sid=String(raw.order_id||'');
    if(['completed','delivered'].includes(st)){
      const code=extractDeliveryText('assm',raw);
      return code?{outcome:'delivered',supplierOrderId:sid,code}:{outcome:'review',reason:'missing_content',supplierOrderId:sid};
    }
    if(['pending','processing','queued','in_progress'].includes(st))return {outcome:'pending',supplierOrderId:sid};
    if(['failed','cancelled','canceled','refunded'].includes(st))return {outcome:'refund',reason:st,supplierOrderId:sid};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(source==='ds'){
    if(raw.detail){
      const c=String(raw.detail.error||'');
      if(['insufficient_balance','insufficient_stock','invalid_arguments','invalid_quantity','product_not_found'].includes(c))return {outcome:'refund',reason:c};
      return {outcome:'review',reason:c||'unknown'};
    }
    const st=String(raw.fulfillment_status||raw.status||'').toLowerCase();
    const sid=String(raw.order_id||'');
    if(st==='completed'){
      const code=extractDeliveryText('ds',raw);
      return code?{outcome:'delivered',supplierOrderId:sid,code}:{outcome:'review',reason:'missing_content',supplierOrderId:sid};
    }
    if(st==='pending')return {outcome:'pending',supplierOrderId:sid};
    if(['failed','cancelled','canceled','refunded'].includes(st))return {outcome:'refund',reason:st,supplierOrderId:sid};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(source==='tvr'){
    if(raw.ok===false&&raw.error){
      const c=String(raw.error.code||'');
      if(['insufficient_balance','out_of_stock','product_not_found','invalid_request','qty_out_of_range','missing_fields'].includes(c))return {outcome:'refund',reason:c};
      return {outcome:'review',reason:c||'unknown'};
    }
    const o=raw.order||raw;
    const st=String(o.status||'').toLowerCase();
    const sid=String(o.code||'');
    if(st==='delivered'){
      const code=extractDeliveryText('tvr',raw);
      return code?{outcome:'delivered',supplierOrderId:sid,code}:{outcome:'review',reason:'missing_content',supplierOrderId:sid};
    }
    if(st==='processing'||st==='pending')return {outcome:'pending',supplierOrderId:sid};
    if(st==='refunded'||st==='failed')return {outcome:'refund',reason:st,supplierOrderId:sid};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(source==='bat'){
    if(raw.success===false){
      const msg=String(raw.error||raw.message||'rejected').toLowerCase();
      if(/insufficient|stock|unavailable|not found/.test(msg))return {outcome:'refund',reason:'rejected'};
      return {outcome:'review',reason:'rejected'};
    }
    const st=String(raw.status||'').toLowerCase();
    const sid=String(raw.order_id||raw.id||'');
    const code=extractDeliveryText('bat',raw);
    if(code&&(st==='delivered'||st==='completed'||raw.success===true))return {outcome:'delivered',supplierOrderId:sid,code};
    if(st==='pending'||st==='processing')return {outcome:'pending',supplierOrderId:sid};
    if(['failed','refunded','cancelled'].includes(st))return {outcome:'refund',reason:st,supplierOrderId:sid};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(source==='tiger'){
    if(raw.error){
      const c=String(raw.error||'');
      if(['invalid_request','unauthorized','not_found','insufficient_balance','quote_unavailable_or_changed'].includes(c))return {outcome:'refund',reason:c};
      return {outcome:'review',reason:c||'unknown'};
    }
    const st=String(raw.status||'').toLowerCase();
    const sid=String(raw.id||'');
    if(st==='delivered'){
      const code=extractDeliveryText('tiger',raw);
      return code?{outcome:'delivered',supplierOrderId:sid,code}:{outcome:'review',reason:'missing_content',supplierOrderId:sid};
    }
    if(st==='processing'||st==='pending')return {outcome:'pending',supplierOrderId:sid};
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(source==='bunny'){
    const o=raw.order||raw;
    const sid=String(o.order_id||o.id||'');
    if(raw.success===true){
      const code=extractDeliveryText('bunny',raw);
      return code?{outcome:'delivered',supplierOrderId:sid,code}:{outcome:'review',reason:'missing_content',supplierOrderId:sid};
    }
    const msg=String(raw.message||raw.detail||raw.error||'').toLowerCase();
    if(raw.success===false||httpStatus===400||httpStatus===402||httpStatus===404){
      if(/insufficient|balance|out of stock|sold out|unavailable|not found|below wholesale/.test(msg))return {outcome:'refund',reason:'rejected'};
      return {outcome:'review',reason:'rejected'};
    }
    // No idempotency key or order lookup on Bunny: keep uncertain responses in Review.
    return {outcome:'review',reason:'unknown_status',supplierOrderId:sid};
  }
  if(httpStatus>=400&&httpStatus<500)return {outcome:'refund',reason:'http_'+httpStatus};
  return {outcome:'review',reason:'unknown_source'};
}

async function executeLiveOrder({route,idempotencyKey,env=process.env,fetchImpl=globalThis.fetch,liveEnabled=false}){
  if(!liveEnabled)return {outcome:'review',reason:'live_disabled'};
  const source=String(route?.source||'');
  const req=buildOrderRequest(source,route,idempotencyKey,env);
  if(!req)return {outcome:'refund',reason:'supplier_unconfigured'};
  let resp;
  try{
    resp=await fetchImpl(req.url,{
      method:'POST',headers:req.headers,body:JSON.stringify(req.body),
      redirect:'error',signal:AbortSignal.timeout(25000)
    });
  }catch{
    // Network timeout / dropped connection: NEVER auto-refund blindly (supplier may have charged!).
    return {outcome:'review',reason:'network_uncertain'};
  }
  const raw=await resp.json().catch(()=>null);
  if(resp.status===429)return {outcome:'refund',reason:'rate_limited'};
  if(resp.status>=500&&resp.status!==502)return {outcome:'review',reason:'http_'+resp.status};
  return classifyOutcome(source,resp.status,raw);
}

module.exports={buildOrderRequest,classifyOutcome,extractDeliveryText,executeLiveOrder};
