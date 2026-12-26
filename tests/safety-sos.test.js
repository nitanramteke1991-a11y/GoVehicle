'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
test('Customer and Driver portals expose SOS controls and load the safety module',()=>{
 const customer=fs.readFileSync(path.join(root,'customer.html'),'utf8');
 const driver=fs.readFileSync(path.join(root,'driver.html'),'utf8');
 assert.match(customer,/id="customerSosButton"/);
 assert.match(customer,/id="saveSosContact"/);
 assert.match(driver,/id="driverSosButton"/);
 assert.match(customer,/safety-sos\.js/);
 assert.match(driver,/safety-sos\.js/);
});
test('Admin portal provides SOS alert queue and loads safety module',()=>{
 const admin=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 assert.match(admin,/id="adminSosAlerts"/);
 assert.match(admin,/data-page="adminSafetyPage"/);
 assert.match(admin,/safety-sos\.js/);
});
test('Firestore restricts SOS creation to own account and reads to Admin',()=>{
 const rules=fs.readFileSync(path.join(root,'firestore.rules'),'utf8');
 assert.match(rules,/match \/sosAlerts\//);
 assert.match(rules,/request\.resource\.data\.ownerUid == request\.auth\.uid/);
 assert.match(rules,/allow read: if isAdmin\(\)/);
 assert.match(rules,/contactPhone\.matches\("\^\[0-9\]\{10\}\$"\)/);
});

test('Admin can enable browser notifications and only newly arriving SOS alerts notify',()=>{
 const admin=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 const safety=fs.readFileSync(path.join(root,'safety-sos.js'),'utf8');
 assert.match(admin,/id="adminEnableNotifications"/);
 assert.match(admin,/id="adminNotificationStatus"/);
 assert.match(safety,/Notification\.requestPermission/);
 assert.match(safety,/new Notification\(/);
 assert.match(safety,/docChanges\(\)/);
});

test('Customer and Driver both expose their own emergency contact controls',()=>{
 const customer=fs.readFileSync(path.join(root,'customer.html'),'utf8');
 const driver=fs.readFileSync(path.join(root,'driver.html'),'utf8');
 for(const html of [customer,driver]){
  assert.match(html,/id="sosEmergencyName"/);
  assert.match(html,/id="sosEmergencyPhone"/);
  assert.match(html,/id="saveSosContact"/);
 }
});

test('Customer and Driver SOS panels provide a separate Call 112 action',()=>{
 const customer=fs.readFileSync(path.join(root,'customer.html'),'utf8');
 const driver=fs.readFileSync(path.join(root,'driver.html'),'utf8');
 assert.match(customer,/href="tel:112"/);
 assert.match(driver,/href="tel:112"/);
});

test('SOS consent and success copy never claim automatic contact or emergency notification',()=>{
 const safety=fs.readFileSync(path.join(root,'safety-sos.js'),'utf8');
 assert.ok(safety.includes('Emergency Contact ला SMS/WhatsApp आपोआप'));
 assert.ok(safety.includes('112 वर कॉल आपोआप होणार नाही'));
 assert.match(safety,/SOS अलर्ट GoVehicle Admin कडे नोंदवला/);
 assert.ok(safety.includes('if(!navigator.geolocation)return resolve(null)'));
});

test('SOS location is best-effort and Admin map link is restricted to valid coordinates',()=>{
 const safety=fs.readFileSync(path.join(root,'safety-sos.js'),'utf8');
 assert.match(safety,/const location=await coords\(\)/);
 assert.match(safety,/location:location/);
 assert.match(safety,/validCoordinates/);
 assert.match(safety,/GPS लोकेशन उपलब्ध नाही/);
});

test('Admin background push uses FCM service worker and a configured public VAPID key',()=>{
 const admin=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 const config=fs.readFileSync(path.join(root,'firebase-config.js'),'utf8');
 const worker=fs.readFileSync(path.join(root,'firebase-messaging-sw.js'),'utf8');
 const safety=fs.readFileSync(path.join(root,'safety-sos.js'),'utf8');
 assert.match(admin,/firebase-messaging-compat\.js/);
 assert.match(config,/GV_FIREBASE_VAPID_KEY/);
 assert.match(worker,/firebase-messaging-compat\.js/);
 assert.match(worker,/onBackgroundMessage/);
 assert.match(safety,/getToken\(\{vapidKey,serviceWorkerRegistration:registration\}\)/);
 assert.match(safety,/adminNotificationTokens/);
});
test('SOS push sender authenticates the SOS owner and targets Admin tokens only',()=>{
 const api=fs.readFileSync(path.join(root,'api/notifications/send-sos.js'),'utf8');
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 const rules=fs.readFileSync(path.join(root,'firestore.rules'),'utf8');
 assert.match(server,/\/api\/notifications\/send-sos/);
 assert.match(api,/authenticate\(req\)/);
 assert.match(api,/sos\.ownerUid !== requester\.uid/);
 assert.match(api,/collection\('adminNotificationTokens'\)/);
 assert.match(api,/sendEachForMulticast/);
 assert.match(rules,/match \/adminNotificationTokens\/{uid}/);
 assert.match(rules,/allow create, update: if isAdmin\(\)/);
});

test('FCM API handler and background service worker are valid JavaScript',()=>{
 const api=fs.readFileSync(path.join(root,'api/notifications/send-sos.js'),'utf8');
 const worker=fs.readFileSync(path.join(root,'firebase-messaging-sw.js'),'utf8');
 assert.doesNotThrow(()=>new vm.Script(api));
 assert.doesNotThrow(()=>new vm.Script(worker));
});
