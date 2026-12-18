import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePortalRequest } from '../worker/portal.mjs';

const now = new Date('2026-12-18T03:00:00.000Z');
const customer = { sub: 'customer-1', email: 'customer@example.test', name: 'Customer' };
const driver = { sub: 'driver-1', email: 'driver@example.test', name: 'Driver' };
const applicationInput = { name: 'Driver One', phone: '9876543210', registration: 'MH34AB1234', vehicleType: 'Sedan', capacity: '4 seats' };

function dbFixture({ profiles = [], applications = [], bookings = [] } = {}) {
  const users = new Map(profiles.map(p => [p.uid, structuredClone(p)]));
  const apps = new Map(applications.map(a => [a.id, structuredClone(a)]));
  const rows = new Map(bookings.map(b => [b.id, { ...structuredClone(b), booking_json: JSON.stringify(b.booking || {}) }]));
  const result = changes => ({ meta: { changes } });
  const db = {
    users, apps, rows,
    prepare(sql) {
      const st = { sql, values: [], bind(...v) { this.values = v; return this; } };
      st.first = async () => {
        const v = st.values;
        if (sql.includes('FROM users WHERE uid')) {
          const p = users.get(v[0]); return p ? { profile_json: JSON.stringify(p) } : null;
        }
        if (sql.includes('FROM driver_applications WHERE owner_uid') && sql.includes("status = 'pending'")) {
          const a = [...apps.values()].find(x => x.ownerUid === v[0] && x.status === 'pending');
          return a ? { application_id: a.id } : null;
        }
        if (sql.includes('FROM driver_applications WHERE owner_uid')) {
          const a = [...apps.values()].filter(x => x.ownerUid === v[0]).sort((x,y) => y.createdAt.localeCompare(x.createdAt))[0];
          return a ? { application_id:a.id, owner_uid:a.ownerUid,status:a.status,application_json:JSON.stringify(a.data),
            created_at:a.createdAt,reviewed_by:a.reviewedBy||null,reviewed_at:a.reviewedAt||null,rejection_reason:a.rejectionReason||null } : null;
        }
        if (sql.includes('FROM bookings WHERE id =')) {
          const b = rows.get(v[0]); return b ? { ...b, booking_json: JSON.stringify(b.booking || {}) } : null;
        }
        return null;
      };
      st.all = async () => {
        const v = st.values;
        if (sql.includes('FROM users WHERE role = \'driver\'')) {
          return {results:[...users.values()].filter(p=>p.role==='driver').slice(0,v[0]).map(p=>({uid:p.uid,email:p.email,role:p.role,driver_approved:p.driverApproved?1:0,is_online:p.isOnline?1:0,profile_json:JSON.stringify(p),created_at:now.toISOString(),updated_at:now.toISOString()}))};
        }
        if (sql.includes('FROM driver_applications')) {
          const list=[...apps.values()].filter(a=>v[0]==null||a.status===v[0]).slice(0,v[1]);
          return {results:list.map(a=>({application_id:a.id,owner_uid:a.ownerUid,status:a.status,
            application_json:JSON.stringify(a.data),created_at:a.createdAt,reviewed_by:a.reviewedBy||null,
            reviewed_at:a.reviewedAt||null,rejection_reason:a.rejectionReason||null}))};
        }
        if (sql.includes('FROM bookings')) {
          let list=[...rows.values()];
          if(sql.includes('owner_uid = ?1')) list=list.filter(b=>b.owner_uid===v[0]);
          if(sql.includes("status = 'pending'")) list=list.filter(b=>b.status==='pending'&&b.owner_uid==null&&b.payment_status==='paid');
          return {results:list.slice(0,v[v.length-1]).map(b=>({...b, booking_json: JSON.stringify(b.booking || {})}))};
        }
        return {results:[]};
      };
      st.run = async () => {
        const v=st.values;
        if(sql.includes('INSERT INTO driver_applications')) {
          if(apps.has(v[0])) return result(0);
          apps.set(v[0],{id:v[0],ownerUid:v[1],status:'pending',data:JSON.parse(v[2]),createdAt:v[3]});
          return result(1);
        }
        if(sql.includes('UPDATE users SET is_online')) {
          const p=users.get(v[2]);
          if(!p||p.role!=='driver'||p.driverApproved!==true) return result(0);
          p.isOnline=v[0]==='true'; return result(1);
        }
        if(sql.includes("UPDATE bookings SET owner_uid =")) {
          const b=rows.get(v[3]), p=users.get(v[0]);
          if(!b||!p||p.role!=='driver'||p.driverApproved!==true||p.isOnline!==true||
             b.status!=='pending'||b.owner_uid!=null||b.payment_status!=='paid'||b.booking.serviceType!=='ride') return result(0);
          b.owner_uid=v[0];b.status='accepted';b.booking={...b.booking,status:'accepted',assignedDriverId:v[0],driverEmail:v[1],acceptedAt:v[2]};
          return result(1);
        }
        if(sql.includes("SET booking_json = json_set") && sql.includes("'$.startRequestId', ?1")) {
          const b=rows.get(v[3]);
          if(!b||b.owner_uid!==v[2]||b.status!=='accepted'||(b.booking.startRequestId&&b.booking.customerStartDecision!=='declined'))return result(0);
          b.booking={...b.booking,startRequestId:v[0],startRequestAt:v[1],startRequestBy:v[2],customerStartDecision:'pending',customerStartRespondedAt:null};return result(1);
        }
        if(sql.includes("SET booking_json = json_set") && sql.includes("$.customerStartDecision")) {
          const b=rows.get(v[2]);
          if(!b||b.customer_uid!==v[3]||b.status!=='accepted'||b.booking.startRequestId!==v[4]||b.booking.customerStartDecision!=='pending')return result(0);
          b.booking={...b.booking,customerStartDecision:v[0],customerStartRespondedAt:v[1]};return result(1);
        }
        if(sql.includes("SET status = 'started'")) {
          const b=rows.get(v[1]);
          if(!b||b.owner_uid!==v[2]||b.status!=='accepted'||b.booking.customerStartDecision!=='confirmed')return result(0);
          b.status='started';b.booking={...b.booking,status:'started',startedAt:v[0]};return result(1);
        }
        if(sql.includes("SET status = 'completed'")) {
          const b=rows.get(v[1]);
          if(!b||b.owner_uid!==v[2]||b.status!=='started'||b.booking.serviceType!=='ride')return result(0);
          b.status='completed';b.booking={...b.booking,status:'completed'};return result(1);
        }
        return result(0);
      };
      return st;
    },
    async batch(statements) {
      const results=[];
      for(const st of statements) {
        const v=st.values, sql=st.sql;
        if(sql.includes('UPDATE driver_applications SET status')) {
          const a=apps.get(v[4]), owner= a && users.get(a.ownerUid);
          if(!a||a.status!=='pending'||!owner)return results.push(result(0)),results;
          a.status=v[0];a.reviewedBy=v[1];a.reviewedAt=v[2];a.rejectionReason=v[3];results.push(result(1));
        } else if(sql.includes("UPDATE users SET role = 'driver'")) {
          const p=users.get(apps.get(v[1])?.ownerUid);
          if(v[3]==='approved'&&p&&apps.get(v[1])?.status==='approved'&&apps.get(v[1])?.reviewedBy===v[2]) {
            p.role='driver';p.driverApproved=true;p.isOnline=false;results.push(result(1));
          } else results.push(result(0));
        }
      }
      return results;
    }
  };
  return db;
}

function call(db,path,method='GET',body=null,claims=customer) {
  return handlePortalRequest({request:new Request('https://worker.example'+path,{method}),
    url:new URL('https://worker.example'+path),env:{},claims,db,body,now});
}
function profile(uid, role='customer', approved=false, online=false) {
  return {uid,email:uid+'@example.test',role,driverApproved:approved,isOnline:online,name:uid,phone:'9876543210'};
}
function booking(overrides={}) {
  return {id:'b1',customer_uid:customer.sub,owner_uid:null,status:'pending',payment_status:'paid',
    booking:{serviceType:'ride',status:'pending'},created_at:now.toISOString(),updated_at:now.toISOString(),...overrides};
}

test('driver application submission is owner-linked, pending, and does not promote the applicant', async()=>{
  const db=dbFixture({profiles:[profile(customer.sub)]});
  const result=await call(db,'/api/driver/application','POST',applicationInput);
  assert.equal(result.application.ownerUid,customer.sub);
  assert.equal(result.application.status,'pending');
  assert.equal(db.users.get(customer.sub).role,'customer');
  await assert.rejects(call(db,'/api/driver/application','POST',applicationInput),{status:409});
});

test('only Admin can review applications; approval promotes the matching user and forces Offline', async()=>{
  const db=dbFixture({profiles:[profile(customer.sub)]});
  const submitted=await call(db,'/api/driver/application','POST',applicationInput);
  await assert.rejects(call(db,`/api/admin/driver-applications/${submitted.application.id}/review`,'POST',{decision:'approved'}),{status:403});
  const reviewed=await call(db,`/api/admin/driver-applications/${submitted.application.id}/review`,'POST',{decision:'approved'},{...customer,admin:true});
  assert.equal(reviewed.approved,true);
  assert.equal(db.users.get(customer.sub).role,'driver');
  assert.equal(db.users.get(customer.sub).driverApproved,true);
  assert.equal(db.users.get(customer.sub).isOnline,false);
  await assert.rejects(call(db,`/api/admin/driver-applications/${submitted.application.id}/review`,'POST',{decision:'rejected'},{...customer,admin:true}),{status:409});
});

test('rejection does not promote customer profile',async()=>{
  const db=dbFixture({profiles:[profile(customer.sub)]});
  const submitted=await call(db,'/api/driver/application','POST',applicationInput);
  await call(db,`/api/admin/driver-applications/${submitted.application.id}/review`,'POST',{decision:'rejected',reason:'Documents not verified'},{...customer,admin:true});
  assert.equal(db.users.get(customer.sub).role,'customer');
  assert.equal(db.users.get(customer.sub).driverApproved,false);
});

test('unapproved Driver cannot go online or read available bookings',async()=>{
  const db=dbFixture({profiles:[profile(driver.sub,'driver',false,false)]});
  await assert.rejects(call(db,'/api/driver/availability','PATCH',{isOnline:true},driver),{status:403});
  await assert.rejects(call(db,'/api/bookings/available','GET',null,driver),{status:403});
});

test('approved Driver must be Online; booking claim requires a paid pending ride',async()=>{
  const db=dbFixture({profiles:[profile(driver.sub,'driver',true,false)],bookings:[booking()]});
  await assert.rejects(call(db,'/api/bookings/available','GET',null,driver),{status:403});
  await call(db,'/api/driver/availability','PATCH',{isOnline:true},driver);
  const feed=await call(db,'/api/bookings/available','GET',null,driver);
  assert.equal(feed.bookings.length,1);
  const accepted=await call(db,'/api/bookings/b1/accept','POST',{},driver);
  assert.equal(accepted.booking.status,'accepted');
  assert.equal(db.rows.get('b1').owner_uid,driver.sub);
});

test('trip start requires exact customer confirmation and completion requires Started',async()=>{
  const db=dbFixture({profiles:[profile(driver.sub,'driver',true,true)],bookings:[booking({
    owner_uid:driver.sub,status:'accepted',booking:{serviceType:'ride',status:'accepted',assignedDriverId:driver.sub}
  })]});
  await assert.rejects(call(db,'/api/bookings/b1/start','POST',{},driver),{status:409});
  const request=await call(db,'/api/bookings/b1/start-request','POST',{},driver);
  const requestId=request.booking.startRequestId || db.rows.get('b1').booking.startRequestId;
  assert.match(requestId,/^[a-f0-9]{32}$/);
  await assert.rejects(call(db,'/api/bookings/b1/start','POST',{},driver),{status:409});
  await call(db,'/api/bookings/b1/start-decision','POST',{requestId,decision:'confirmed'},customer);
  const started=await call(db,'/api/bookings/b1/start','POST',{},driver);
  assert.equal(started.booking.status,'started');
  const completed=await call(db,'/api/bookings/b1/status','PATCH',{status:'completed'},driver);
  assert.equal(completed.booking.status,'completed');
});

test('Admin driver directory lists approved owner profiles and is not public',async()=>{
  const db=dbFixture({profiles:[profile(driver.sub,'driver',true,true),profile(customer.sub)]});
  await assert.rejects(call(db,'/api/admin/drivers','GET',null,customer),{status:403});
  const result=await call(db,'/api/admin/drivers','GET',null,{...customer,admin:true});
  assert.equal(result.drivers.length,1);
  assert.equal(result.drivers[0].uid,driver.sub);
  assert.equal(result.drivers[0].driverApproved,true);
  assert.equal(result.drivers[0].isOnline,true);
});
