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
