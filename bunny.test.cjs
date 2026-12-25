'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BUNNY_ALLOWED_IDS, normalizeBunny, bunnyQuote, usableBunny } = require('./takila.cjs');
const { buildOrderRequest, classifyOutcome, extractDeliveryText, executeLiveOrder } = require('./fulfill.cjs');

test('bunny normalizeBunny enforces curated allowlist and excludes SMM/proxies', () => {
  const list = [
    { product_id: 62, category: 'General', name: 'Google Mail Accounts – High Quality ', base_price: 1.2, stock_count: 11, description: '<tg-emoji emoji-id="123">X</tg-emoji>Fresh Gmail' },
    { product_id: 220, category: 'SMM Services', name: 'YouTube Shorts Views — 1000', base_price: 1.44, stock_count: 998, description: 'SMM' },
    { product_id: 9999, category: 'General', name: 'Unlisted SKU', base_price: 5.0, stock_count: 5, description: '' },
    { product_id: 2, category: 'General', name: 'Hotmail Good Quality', base_price: 0.04, stock_count: 0, description: 'No warranty' }
  ];
  const out = normalizeBunny(list);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 62);
  assert.equal(out[0].source, 'bunny');
  assert.equal(out[0].price, '1.20');
  assert.equal(out[0].stock, 11);
  assert.equal(out[0].in_stock, true);
  assert.ok(!out[0].description.includes('<tg-emoji'));
  assert.equal(out[1].id, 2);
  assert.equal(out[1].in_stock, false);
  assert.equal(out[1].warranty_days, 0);
  assert.ok(!BUNNY_ALLOWED_IDS.has(220));
});

test('bunnyQuote and usableBunny enforce positive USD stock', () => {
  const ok = { id: 62, name: 'Google Mail', currency: 'USD', price: '1.20', stock: 5, in_stock: true, input_required: false };
  const oos = { ...ok, stock: 0, in_stock: false };
  assert.equal(bunnyQuote(ok, 1), 120);
  assert.equal(usableBunny(ok), true);
  assert.equal(usableBunny(oos), false);
  assert.throws(() => bunnyQuote(oos, 1));
});

test('fulfill buildOrderRequest builds exact Bunny contract', () => {
  const req = buildOrderRequest('bunny', { id: 62, cost: 120 }, 'idem-12345678', { BUNNY_KEY: 'bn_test' });
  assert.equal(req.url, 'https://bunnytoolsbot.tech/api/v1/order/create');
  assert.equal(req.headers['X-API-Key'], 'bn_test');
  assert.deepEqual(req.body, { product_id: 62, quantity: 1, selling_price: 1.2 });
});

test('fulfill classifyOutcome handles Bunny delivered, refund, and Review safely', async () => {
  const deliveredRaw = { success: true, order: { order_id: 'BN-42', delivered_item: 'user:pass' } };
  assert.equal(extractDeliveryText('bunny', deliveredRaw), 'user:pass');
  assert.deepEqual(classifyOutcome('bunny', 200, deliveredRaw), { outcome: 'delivered', supplierOrderId: 'BN-42', code: 'user:pass' });

  const oosRaw = { success: false, message: 'Out of stock' };
  assert.equal(classifyOutcome('bunny', 400, oosRaw).outcome, 'refund');

  const insRaw = { success: false, message: 'Insufficient wallet balance' };
  assert.equal(classifyOutcome('bunny', 402, insRaw).outcome, 'refund');

  const ambRaw = { success: false, message: 'Internal processing glitch' };
  assert.equal(classifyOutcome('bunny', 400, ambRaw).outcome, 'review');

  const net = await executeLiveOrder({
    route: { source: 'bunny', id: 62, cost: 120 },
    idempotencyKey: 'idem-12345678',
    env: { BUNNY_KEY: 'bn_test' },
    liveEnabled: true,
    fetchImpl: async () => { throw new Error('timeout'); }
  });
  assert.equal(net.outcome, 'review');
  assert.equal(net.reason, 'network_uncertain');
});
