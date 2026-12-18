'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const delivery = require('../goods-delivery.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'goods-delivery-app.js'), 'utf8');

function bootPortal(portalId, bookings) {
  const elements = new Map();
  for (const id of ['customerGoodsDeliveries','driverGoodsDeliveries','adminGoodsReport','adminGoodsReportList',
    'customerGoodsDeliveryStatus','driverGoodsDeliveryStatus','adminGoodsReportStatus',
    'adminGoodsTotal','adminGoodsConfirmed','adminGoodsPending','adminGoodsWeight','adminGoodsValue']) {
    if (id === portalId || id.startsWith('adminGoods') || id.endsWith('DeliveryStatus')) {
      elements.set(id, { id, innerHTML:'', textContent:'', disabled:false });
    }
  }
  const calls = [];
  let clickHandler = null;
  let authCallbackPromise = Promise.resolve();
  const user = {
    uid:'user-1', displayName:'Test User', email:'test@example.com',
    getIdToken:async()=> 'firebase-token',
    getIdTokenResult:async()=>({claims:{admin:true}})
  };
  const auth = { currentUser:user, onAuthStateChanged(callback){ authCallbackPromise=Promise.resolve(callback(user)); } };
  const fakeDb = new Proxy({}, {get(){ throw new Error('Firestore must not be used in Worker mode'); }});
  const firebase = { apps:[{}], auth:()=>auth, firestore:()=>fakeDb };
  const fetch = async (url, init={}) => {
    const path = new URL(url).pathname;
    calls.push({path,method:init.method||'GET'});
    let payload={};
    if (path === '/api/bookings/mine' || path === '/api/bookings/assigned' || path === '/api/admin/bookings') payload={bookings};
    else if (path.endsWith('/delivery/arrived') || path.endsWith('/delivery/confirm')) payload={ok:true};
    return {ok:true,status:200,json:async()=>payload};
  };
  const document = {
    getElementById:id=>elements.get(id)||null,
    addEventListener:(name,handler)=>{if(name==='click')clickHandler=handler;}
  };
  const context = {
    window:null, document, firebase, fetch, console,
    GV_FIREBASE_READY:true, GV_FIREBASE_CONFIG:{},
    GoVehicleGoodsDelivery:delivery,
    GV_WORKER_API_CONFIG:{enabled:true,baseUrl:'https://govehicle-api.example.workers.dev'},
    GoVehicleWorkerApi:undefined
  };
  context.window=context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','worker-api-client.js'),'utf8'),context);
  vm.runInContext(source,context);
  return {elements,calls,click:async selector=>{
    assert.ok(clickHandler,'click handler registered');
    const button={disabled:false,dataset:selector==='confirm'?{goodsConfirm:'booking-1'}:{goodsDelivered:'booking-1'}};
    const event={target:{closest:value=>value===(selector==='confirm'?'[data-goods-confirm]':'[data-goods-delivered]')?button:null}};
    await clickHandler(event);
  },ready:()=>authCallbackPromise};
}

const booking = {
  id:'booking-1',serviceType:'goods',status:'started',pickup:'Gondpipari',drop:'Chandrapur',
  goodsDetails:{category:'शेतीमाल',weightKg:500},deliveryStatus:'awaiting_customer_confirmation'
};

test('Worker customer goods delivery list and confirmation use D1 APIs without Firestore', async()=>{
  const app=bootPortal('customerGoodsDeliveries',[booking]);
  await app.ready();
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/mine'), JSON.stringify(app.calls));
  assert.match(app.elements.get('customerGoodsDeliveries').innerHTML,/Gondpipari/);
  await app.click('confirm');
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/mine'));
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/booking-1/delivery/confirm'&&x.method==='POST'));
});

test('Worker driver goods delivery list and arrival action use D1 APIs without Firestore', async()=>{
  const app=bootPortal('driverGoodsDeliveries',[booking]);
  await app.ready();
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/assigned'), JSON.stringify(app.calls));
  assert.match(app.elements.get('driverGoodsDeliveries').innerHTML,/Chandrapur/);
  await app.click('delivered');
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/assigned'));
  assert.ok(app.calls.some(x=>x.path==='/api/bookings/booking-1/delivery/arrived'&&x.method==='POST'));
});

test('Worker Admin goods report reads Admin-scoped bookings API without Firestore', async()=>{
  const app=bootPortal('adminGoodsReport',[booking]);
  await app.ready();
  assert.equal(app.elements.get('adminGoodsTotal').textContent,1);
  assert.equal(app.elements.get('adminGoodsPending').textContent,'1');
  assert.ok(app.calls.some(x=>x.path==='/api/admin/bookings'));
});
