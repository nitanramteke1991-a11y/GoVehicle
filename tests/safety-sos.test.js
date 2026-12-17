'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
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
 assert.match(safety,/आपत्कालीन संपर्काला आपोआप SMS|Emergency Contact ला आपोआप SMS/i);
 assert.match(safety,/आपत्कालीन सेवेला आपोआप संपर्क|112 वर आपोआप कॉल/i);
 assert.match(safety,/SOS अलर्ट Admin कडे नोंदवला/);
 assert.match(safety,/लोकेशन उपलब्ध नसले तरी|GPS उपलब्ध नसले तरी/);
});

test('SOS location is best-effort and Admin map link is restricted to valid coordinates',()=>{
 const safety=fs.readFileSync(path.join(root,'safety-sos.js'),'utf8');
 assert.match(safety,/const location=await coords\(\)/);
 assert.match(safety,/location:location/);
 assert.match(safety,/validCoordinates/);
 assert.match(safety,/GPS लोकेशन उपलब्ध नाही/);
});
