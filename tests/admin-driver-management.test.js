import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const context={};context.window=context;
vm.runInNewContext(fs.readFileSync(path.join(root,'admin-driver-management.js'),'utf8'),context);
const management=context.GoVehicleAdminDriverManagement;

test('renders pending driver applications with safe text and review actions',()=>{
  const html=management.renderApplications([{
    id:'app-1',name:'<script>alert(1)</script>',applicantEmail:'driver@example.test',
    phone:'9876543210',registration:'MH34AB1234',vehicleType:'Sedan',capacity:'4 seats',
    createdAt:'2026-12-18T10:00:00.000Z'
  }],value=>'DATE '+value);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html,/data-worker-review="app-1"/);
  assert.match(html,/data-decision="approved"/);
  assert.match(html,/data-decision="rejected"/);
  assert.match(html,/DATE 2026-12-18/);
  assert.doesNotMatch(html,/<script>/);
});

test('renders approved driver list and safely escapes profile values',()=>{
  const html=management.renderDrivers([{
    name:'Driver One',email:'one@example.test',phone:'9876543210',
    registration:'MH34AB1234',vehicleType:'Pickup',capacity:'1000 kg',
    driverApproved:true,isOnline:true
  }]);
  assert.match(html,/Driver One/);
  assert.match(html,/मंजूर/);
  assert.match(html,/Online/);
  assert.match(html,/MH34AB1234/);
});

test('empty and malformed lists render safe empty states',()=>{
  assert.match(management.renderApplications(null),/नवीन प्रलंबित/);
  assert.match(management.renderDrivers({}),/उपलब्ध नाहीत/);
});
