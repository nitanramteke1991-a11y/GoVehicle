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


test('admin portal exposes booking detail with normalized booking fields',async()=>{
 const client=new Proxy({isEnabled:()=>true,getAdminBookingDetails:async id=>({booking:{id,service:'goods',createdAt:{seconds:1000}},customer:{uid:'u1'},driver:null,driverApplication:null})},{});
 const admin=api.createPortalAdapters(client).admin;
 const detail=await admin.getBookingDetails('b1');
 assert.equal(detail.booking.id,'b1');
 assert.equal(detail.booking.serviceType,'goods');
 assert.equal(detail.booking.createdAt,new Date(1000000).toISOString());
 assert.equal(detail.customer.uid,'u1');
});

test('admin portal exposes driver application review without exposing it to other roles',async()=>{
 const calls=[];
 const client=new Proxy({isEnabled:()=>true,reviewDriverApplication:async(id,body)=>{calls.push([id,body]);return {reviewed:true};}},{});
 const portals=api.createPortalAdapters(client);
 const result=await portals.admin.reviewDriverApplication('app-9',{decision:'rejected',reason:'KYC mismatch'});
 assert.equal(result.reviewed,true);
 assert.deepEqual(calls,[['app-9',{decision:'rejected',reason:'KYC mismatch'}]]);
 assert.equal(portals.customer.reviewDriverApplication,undefined);
 assert.equal(portals.driver.reviewDriverApplication,undefined);
});

test('admin portal exposes reports and fare settings while other roles cannot access admin reports',async()=>{
 const calls=[];
 const client=new Proxy({
  isEnabled:()=>true,
  getAdminReports:async()=>{calls.push('reports');return {summary:{totalBookings:12}};},
  getFareSettings:async()=>({settings:{version:3}}),
  saveFareSettings:async settings=>({settings:{...settings,version:4}})
 },{});
 const portals=api.createPortalAdapters(client);
 const report=await portals.admin.getReports();
 const fares=await portals.admin.getFareSettings();
 const saved=await portals.admin.saveFareSettings({currency:'INR'});
 assert.equal(report.summary.totalBookings,12);
 assert.equal(fares.settings.version,3);
 assert.equal(saved.settings.version,4);
 assert.deepEqual(calls,['reports']);
 assert.equal(portals.customer.getReports,undefined);
 assert.equal(portals.driver.getReports,undefined);
});
