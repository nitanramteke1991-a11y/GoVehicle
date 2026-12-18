import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const context={};context.window=context;
vm.runInNewContext(fs.readFileSync(path.join(root,'portal-api-adapter.js'),'utf8'),context);
const api=context.GoVehiclePortalAdapters;
test('booking view model maps legacy and Worker fields without mutating source',()=>{
 const source={bookingId:'b1',customerId:'u1',assignedDriverId:'d1',service:'goods',createdAt:{seconds:1000},estimatedFare:'250'};
 const result=api.normalizeBooking(source);
 assert.equal(result.id,'b1');assert.equal(result.customerUid,'u1');assert.equal(result.ownerUid,'d1');
 assert.equal(result.serviceType,'goods');assert.equal(result.createdAt,new Date(1000000).toISOString());
 assert.equal(source.id,undefined);
});
test('goods weight is normalized to kilograms',()=>{
 assert.equal(api.normalizeGoodsDetails({weight:'1.5',unit:'tonne'}).weightKg,1500);
 assert.equal(api.normalizeGoodsDetails({weightKg:25}).weightKg,25);
 assert.throws(()=>api.normalizeGoodsDetails({weight:0,unit:'kg'}),/वजन/);
});
test('three role-scoped adapters expose only their portal operations',()=>{
 const calls=[];
 const client=new Proxy({isEnabled:()=>false}, {get:(o,k)=>o[k]||((...args)=>{calls.push([k,...args]);return Promise.resolve({bookings:[]});})});
 const portals=api.createPortalAdapters(client);
 assert.equal(portals.isEnabled(),false);
 assert.equal(typeof portals.customer.createBooking,'function');
 assert.equal(typeof portals.driver.updateLocation,'function');
 assert.equal(typeof portals.admin.reviewGoodsVehicle,'function');
 assert.equal(portals.customer.reviewGoodsVehicle,undefined);
});
