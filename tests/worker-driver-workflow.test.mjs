import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePortalRequest } from '../worker/portal.mjs';

const now = new Date('2026-12-18T03:00:00.000Z');
const customer = { sub: 'customer-1', email: 'customer@example.test', name: 'Customer' };
const driver = { sub: 'driver-1', email: 'driver@example.test', name: 'Driver' };
const applicationInput = { name: 'Driver One', phone: '9876543210', registration: 'MH34AB1234', vehicleType: 'Sedan', capacity: '4 seats' };

function dbFixture({ profiles = [], applications = [], bookings = [], goodsVehicles = [] } = {}) {
  const users = new Map(profiles.map(p => [p.uid, structuredClone(p)]));
  const apps = new Map(applications.map(a => [a.id, structuredClone(a)]));
  const vehicles = new Map(goodsVehicles.map(v => [v.id, structuredClone(v)]));
  const locations = new Map();
  const rows = new Map(bookings.map(b => [b.id, { ...structuredClone(b), booking_json: JSON.stringify(b.booking || {}) }]));
  const result = changes => ({ meta: { changes } });
  const db = {
    users, apps, rows, vehicles, locations, availabilityWrites: [],
    prepare(sql) {
      const st = { sql, values: [], bind(...v) { this.values = v; return this; } };
      st.first = async () => {
        const v = st.values;
        if (sql.includes('FROM users WHERE uid')) {
          const p = users.get(v[0]); return p ? { profile_json: JSON.stringify(p) } : null;
        }
        if (sql.includes('FROM goods_vehicles gv JOIN users u') && sql.includes('vehicle_id = ?1')) {
          const g=vehicles.get(v[0]), p=g&&users.get(g.ownerUid);
          return g&&g.status==='approved'&&p?.role==='driver'&&p.driverApproved&&p.isOnline
            ? {vehicle_id:g.id,owner_uid:g.ownerUid,registration:g.registration,vehicle_type:g.vehicleType,capacity_kg:g.capacityKg,vehicle_json:JSON.stringify(g.details||{})} : null;
        }
        if (sql.includes('FROM booking_locations l JOIN bookings b')) {
          const b=rows.get(v[0]), l=locations.get(v[0]);
          return b&&l&&b.customer_uid===v[1]&&b.status==='started'
            ? {booking_id:l.bookingId,latitude:l.latitude,longitude:l.longitude,accuracy_m:l.accuracyM,updated_at:l.updatedAt} : null;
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
        if (sql.includes('FROM goods_vehicles gv JOIN users u')) {
          const list=[...vehicles.values()].filter(g=>g.status==='approved'&&g.vehicleType===(v[0]||g.vehicleType)&&g.capacityKg>=v[1]&&users.get(g.ownerUid)?.isOnline===true);
          return {results:list.slice(0,v[2]).map(g=>({vehicle_id:g.id,owner_uid:g.ownerUid,registration:g.registration,vehicle_type:g.vehicleType,capacity_kg:g.capacityKg,vehicle_json:JSON.stringify(g.details||{})}))};
        }
        if (sql.includes('FROM goods_vehicles WHERE owner_uid')) {
          const list=[...vehicles.values()].filter(g=>g.ownerUid===v[0]);
          return {results:list.slice(0,v[1]).map(g=>({vehicle_id:g.id,owner_uid:g.ownerUid,registration:g.registration,vehicle_type:g.vehicleType,capacity_kg:g.capacityKg,status:g.status,vehicle_json:JSON.stringify(g.details||{}),created_at:g.createdAt||now.toISOString(),updated_at:g.updatedAt||now.toISOString(),reviewed_at:g.reviewedAt||null,rejection_reason:g.rejectionReason||null}))};
        }
        if (sql.includes('FROM goods_vehicles WHERE (?1 IS NULL OR status = ?1)')) {
          const list=[...vehicles.values()].filter(g=>v[0]==null||g.status===v[0]);
          return {results:list.slice(0,v[1]).map(g=>({vehicle_id:g.id,owner_uid:g.ownerUid,registration:g.registration,vehicle_type:g.vehicleType,capacity_kg:g.capacityKg,status:g.status,vehicle_json:JSON.stringify(g.details||{}),created_at:g.createdAt||now.toISOString(),updated_at:g.updatedAt||now.toISOString(),reviewed_by:g.reviewedBy||null,reviewed_at:g.reviewedAt||null,rejection_reason:g.rejectionReason||null}))};
        }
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
          if(sql.includes('FROM bookings WHERE owner_uid = ?1')) list=list.filter(b=>b.owner_uid===v[0]);
          if(sql.includes("status = 'pending'")) list=list.filter(b=>b.status==='pending'&&b.owner_uid==null&&b.payment_status==='paid');
          return {results:list.slice(0,v[v.length-1]).map(b=>({...b, booking_json: JSON.stringify(b.booking || {})}))};
        }
        return {results:[]};
      };
      st.run = async () => {
        const v=st.values;
        if(sql.includes('INSERT INTO goods_vehicles')) {
          if(vehicles.has(v[0])||[...vehicles.values()].some(g=>g.registration===v[2])||users.get(v[1])?.driverApproved!==true)return result(0);
          vehicles.set(v[0],{id:v[0],ownerUid:v[1],registration:v[2],vehicleType:v[3],capacityKg:v[4],status:'pending',details:JSON.parse(v[5]),createdAt:v[6]});return result(1);
        }
        if(sql.includes('UPDATE goods_vehicles SET status')) {
          const g=vehicles.get(v[4]);if(!g||g.status!=='pending'||users.get(g.ownerUid)?.driverApproved!==true)return result(0);
          g.status=v[0];g.reviewedBy=v[1];g.reviewedAt=v[2];g.rejectionReason=v[3];return result(1);
        }
        if(sql.includes('UPDATE goods_vehicles SET registration')) {
          const g=vehicles.get(v[5]);if(!g||g.ownerUid!==v[6]||!['pending','rejected'].includes(g.status))return result(0);
          g.registration=v[0];g.vehicleType=v[1];g.capacityKg=v[2];g.details=JSON.parse(v[3]);g.status='pending';g.updatedAt=v[4];return result(1);
        }
        if(sql.includes('INSERT INTO booking_locations')) {
          const b=rows.get(v[0]);if(!b||b.owner_uid!==v[1]||b.status!=='started'||locations.has(v[0])&&locations.get(v[0]).driverUid!==v[1])return result(0);
          locations.set(v[0],{bookingId:v[0],driverUid:v[1],latitude:v[2],longitude:v[3],accuracyM:v[4],updatedAt:v[5]});return result(1);
        }
        if(sql.includes("UPDATE bookings SET booking_json = json_set(booking_json") && sql.includes("'$.deliveryStatus'")) {
          const b=rows.get(v[1]);if(!b||b.owner_uid!==v[2]||b.status!=='started'||b.booking.serviceType!=='goods')return result(0);
          b.booking={...b.booking,deliveryStatus:'awaiting_customer_confirmation',deliveryArrivedAt:v[0]};b.booking_json=JSON.stringify(b.booking);return result(1);
        }
        if(sql.includes("UPDATE bookings SET status = 'completed'") && sql.includes("'$.deliveryStatus', 'received'")) {
          const b=rows.get(v[1]);if(!b||b.customer_uid!==v[2]||b.status!=='started'||b.booking.serviceType!=='goods'||b.booking.deliveryStatus!=='awaiting_customer_confirmation')return result(0);
          b.status='completed';b.booking={...b.booking,status:'completed',deliveryStatus:'received',receiptConfirmedAt:v[0]};b.booking_json=JSON.stringify(b.booking);return result(1);
        }
        if(sql.includes('INSERT INTO bookings')) {
          rows.set(v[0],{id:v[0],customer_uid:v[1],owner_uid:null,status:'pending',payment_status:'unpaid',booking_json:v[2],booking:JSON.parse(v[2]),created_at:v[3],updated_at:v[3]});return result(1);
        }
        if(sql.includes('INSERT INTO driver_applications')) {
          if(apps.has(v[0])) return result(0);
          apps.set(v[0],{id:v[0],ownerUid:v[1],status:'pending',data:JSON.parse(v[2]),createdAt:v[3]});
          return result(1);
        }
        if(sql.includes('UPDATE users SET is_online')) {
          const p=users.get(v[3]);
          if(!p||p.role!=='driver'||p.driverApproved!==true) return result(0);
          db.availabilityWrites.push([...v]); p.isOnline=v[0]===1; return result(1);
        }
        if(sql.includes("UPDATE bookings SET owner_uid =")) {
          const b=rows.get(v[3]), p=users.get(v[0]);
          if(!b||!p||p.role!=='driver'||p.driverApproved!==true||p.isOnline!==true||
             b.status!=='pending'||b.owner_uid!=null||b.payment_status!=='paid'||!(b.booking.serviceType==='ride'||(b.booking.serviceType==='goods'&&vehicles.get(b.booking.goodsVehicleId)?.ownerUid===v[0]&&vehicles.get(b.booking.goodsVehicleId)?.status==='approved'))) return result(0);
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
            p.role='driver';p.driverApproved=true;p.isOnline=false;
            Object.assign(p,apps.get(v[1]).data);
            p.role='driver';p.driverApproved=true;p.isOnline=false;
            results.push(result(1));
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
  const row={id:'b1',customer_uid:customer.sub,owner_uid:null,status:'pending',payment_status:'paid',
    booking:{serviceType:'ride',status:'pending'},created_at:now.toISOString(),updated_at:now.toISOString(),...overrides};
  row.booking_json=JSON.stringify(row.booking);return row;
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
  assert.equal(db.users.get(customer.sub).registration,applicationInput.registration);
  assert.equal(db.users.get(customer.sub).vehicleType,applicationInput.vehicleType);
  assert.equal(db.users.get(customer.sub).capacity,applicationInput.capacity);
  assert.equal(db.users.get(customer.sub).name,applicationInput.name);
  assert.equal(db.users.get(customer.sub).phone,applicationInput.phone);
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
  assert.deepEqual(db.availabilityWrites[0].slice(0,2),[1,'true']);
  assert.equal(db.users.get(driver.sub).isOnline,true);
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

test('goods vehicle registration is owner-linked and requires approved Driver; Admin review controls availability',async()=>{
  const db=dbFixture({profiles:[profile(driver.sub,'driver',false,true)]});
  await assert.rejects(call(db,'/api/driver/goods-vehicles','POST',{registration:'MH34AB1234',vehicleType:'Pickup',capacityKg:1000},driver),{status:403});
  db.users.get(driver.sub).driverApproved=true;
  const registered=await call(db,'/api/driver/goods-vehicles','POST',{registration:'MH34AB1234',vehicleType:'Pickup',capacityKg:1000,makeModel:'Tata Ace'},driver);
  assert.equal(registered.vehicle.ownerUid,driver.sub);
  assert.equal(registered.vehicle.status,'pending');
  assert.equal((await call(db,'/api/goods-vehicles/available','GET',null,customer)).vehicles.length,0);
  await assert.rejects(call(db,'/api/admin/goods-vehicles/v-1/review','POST',{decision:'approved'},customer),{status:403});
  await call(db,`/api/admin/goods-vehicles/${registered.vehicle.id}/review`,'POST',{decision:'approved'},{...customer,admin:true});
  const available=await call(db,'/api/goods-vehicles/available','GET',null,customer);
  assert.equal(available.vehicles.length,1);
  assert.equal(available.vehicles[0].ownerUid,driver.sub);
});

test('goods booking uses an approved online vehicle owner and enforces cargo capacity',async()=>{
  const vehicle={id:'gv-1',ownerUid:driver.sub,registration:'MH34AB1234',vehicleType:'Pickup',capacityKg:900,status:'approved',details:{}};
  const db=dbFixture({profiles:[profile(customer.sub),profile(driver.sub,'driver',true,true)],goodsVehicles:[vehicle]});
  const input={serviceType:'goods',tripType:'local',bookingMode:'now',tripPlan:'one_way',
    pickup:'Gondpipari',drop:'Chandrapur',vehicle:'Pickup',goodsVehicleId:'gv-1',
    date:'2026-12-19',time:'10:00',distanceKm:35,pickupCoords:{lat:19.7,lon:79.7},dropCoords:{lat:19.95,lon:79.3},
    goodsDetails:{category:'Furniture',weightKg:800,dimensions:'6x4',loadingHelp:true,unloadingHelp:false}};
  const created=await call(db,'/api/bookings','POST',input,customer);
  const stored=JSON.parse(db.rows.get(created.bookingId).booking_json);
  assert.equal(stored.goodsVehicleId,'gv-1');
  assert.equal(stored.goodsVehicleOwnerUid,driver.sub);
  assert.equal(stored.routeDistanceVerified,false);
  await assert.rejects(call(db,'/api/bookings','POST',{...input,goodsDetails:{...input.goodsDetails,weightKg:901}},customer),{status:400});
});

test('Goods booking can only be accepted by the approved owner of its selected fleet vehicle',async()=>{
  const vehicle={id:'gv-1',ownerUid:driver.sub,registration:'MH34AB1234',vehicleType:'Pickup',capacityKg:900,status:'approved',details:{}};
  const other={sub:'driver-2',email:'other@example.test'};
  const db=dbFixture({profiles:[profile(driver.sub,'driver',true,true),profile(other.sub,'driver',true,true)],goodsVehicles:[vehicle],bookings:[booking({
    payment_status:'paid',booking:{serviceType:'goods',goodsVehicleId:'gv-1',goodsVehicleOwnerUid:driver.sub,status:'pending'}
  })]});
  await assert.rejects(call(db,'/api/bookings/b1/accept','POST',{},other),{status:409});
  const accepted=await call(db,'/api/bookings/b1/accept','POST',{},driver);
  assert.equal(accepted.booking.status,'accepted');
  assert.equal(db.rows.get('b1').owner_uid,driver.sub);
});

test('Goods delivery requires driver arrival then customer receipt confirmation; GPS is limited to assigned started trip',async()=>{
  const vehicle={id:'gv-1',ownerUid:driver.sub,registration:'MH34AB1234',vehicleType:'Pickup',capacityKg:900,status:'approved',details:{}};
  const db=dbFixture({profiles:[profile(driver.sub,'driver',true,true)],goodsVehicles:[vehicle],bookings:[booking({
    owner_uid:driver.sub,status:'started',booking:{serviceType:'goods',goodsVehicleId:'gv-1',status:'started',assignedDriverId:driver.sub}
  })]});
  const location=await call(db,'/api/driver/location','POST',{bookingId:'b1',latitude:19.7,longitude:79.7,accuracyM:12},driver);
  assert.equal(location.latitude,19.7);
  const customerLocation=await call(db,'/api/bookings/b1/location','GET',null,customer);
  assert.equal(customerLocation.location.longitude,79.7);
  await assert.rejects(call(db,'/api/bookings/b1/location','GET',null,driver),{status:404});
  const arrived=await call(db,'/api/bookings/b1/delivery/arrived','POST',{},driver);
  assert.equal(arrived.booking.booking.deliveryStatus,'awaiting_customer_confirmation');
  await assert.rejects(call(db,'/api/bookings/b1/delivery/confirm','POST',{},driver),{status:409});
  const completed=await call(db,'/api/bookings/b1/delivery/confirm','POST',{},customer);
  assert.equal(completed.booking.status,'completed');
  assert.equal(completed.booking.booking.deliveryStatus,'received');
});
