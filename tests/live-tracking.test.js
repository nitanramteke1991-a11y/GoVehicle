'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const live=require('../live-tracking.js');
test('refreshes route initially, after 100m movement, or after 30 seconds',()=>{
 const origin={lat:19.6615,lng:79.72922};
 assert.equal(live.shouldRefreshRoute(null,origin,0,1000),true);
 assert.equal(live.shouldRefreshRoute(origin,{lat:19.6616,lng:79.72922},1000,2000),false);
 assert.equal(live.shouldRefreshRoute(origin,{lat:19.6630,lng:79.72922},1000,2000),true);
 assert.equal(live.shouldRefreshRoute(origin,{lat:19.6616,lng:79.72922},1000,31000),true);
});
test('formats remaining road distance and ETA for customer display',()=>{
 assert.equal(live.formatDistance(12.34),'12.3 km');
 assert.equal(live.formatEta(42),'42 मिनिटे');
 assert.equal(live.formatEta(90),'1 तास 30 मिनिटे');
});
test('customer page loads live route helper and has ETA details area',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','customer.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
 assert.ok(html.indexOf('live-tracking.js')<html.indexOf('app.js?v=20261218-customer-profile-fare-v1'));
 assert.match(html,/id="liveTrackingDetails"/);
 assert.match(app,/router\.project-osrm\.org\/route\/v1\/driving/);
 assert.match(app,/shouldRefreshRoute/);
});
