(function () {
  "use strict";
  const api = window.GoVehicleShareRide;
  if (!api || !window.firebase || !firebase.apps.length) return;
  const auth = firebase.auth(), db = firebase.firestore();
  const $ = id => document.getElementById(id);
  const text = (id, value) => { if ($(id)) $(id).textContent = value; };
  const val = id => $(id) ? $(id).value.trim() : "";
  const esc = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let currentUser = null, currentProfile = null;
  let workerApi=null;
  function getWorkerApi(){if(!workerApi&&window.GoVehicleWorkerApi)workerApi=window.GoVehicleWorkerApi.createClient({auth,config:window.GV_WORKER_API_CONFIG});return workerApi;}
  function workerMode(){const client=getWorkerApi();return !!(client&&client.isEnabled());}

  function routeContainsSegment(route, pickup, drop) {
    const a = route.findIndex(x => String(x).toLowerCase() === pickup.toLowerCase());
    const b = route.findIndex(x => String(x).toLowerCase() === drop.toLowerCase());
    return a >= 0 && b > a;
  }
  async function initDriver(user) {
    if (!$("publishRideOffer")) return;
    const profile = workerMode() ? (await getWorkerApi().getProfile()).profile || {} : (()=>null)();
    const driverProfile = workerMode() ? profile : ((snap)=>snap.exists?snap.data():{})(await db.collection("users").doc(user.uid).get());
    currentProfile = driverProfile;
    if (driverProfile.role !== "driver" || driverProfile.driverApproved !== true) {
      text("rideOfferStatus", "प्रवास प्रकाशित करण्यासाठी Admin मंजूर Driver खाते आवश्यक आहे.");
      return;
    }
    const today = new Date();
    $("offerDate").min = today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0")+"-"+String(today.getDate()).padStart(2,"0");
    await loadDriverOffers(user.uid);
    $("publishRideOffer").onclick = async () => {
      const button = $("publishRideOffer"); button.disabled = true;
      try {
        const freshProfile = workerMode() ? (await getWorkerApi().getProfile()).profile || {} : ((freshSnap)=>freshSnap.exists?freshSnap.data():{})(await db.collection("users").doc(user.uid).get());
        if (freshProfile.role !== "driver" || freshProfile.driverApproved !== true) throw new Error("Admin मंजूर Driver खाते आवश्यक आहे.");
        if (freshProfile.isOnline !== true) throw new Error("प्रवास प्रकाशित करण्यापूर्वी Driver App मध्ये Online व्हा.");
        const offer = api.buildOffer({origin:val("offerOrigin"),destination:val("offerDestination"),stops:val("offerStops"),
          date:val("offerDate"),time:val("offerTime"),totalSeats:val("offerSeats"),farePerSeat:val("offerFare")}, {...freshProfile,uid:user.uid});
        if(workerMode()){
          const created=await getWorkerApi().createRideOffer({origin:offer.origin,destination:offer.destination,stops:offer.stops,date:offer.date,time:offer.time,totalSeats:offer.totalSeats,farePerSeat:offer.farePerSeat});
          text("rideOfferStatus","प्रवास प्रकाशित झाला. Ref: "+created.offer.id);
        }else{
          offer.createdAt = firebase.firestore.FieldValue.serverTimestamp();
          offer.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
          const ref = await db.collection("rideOffers").add(offer);
          text("rideOfferStatus", "प्रवास प्रकाशित झाला. Ref: " + ref.id);
        }
        await loadDriverOffers(user.uid);
      } catch (e) { text("rideOfferStatus", e.message); }
      finally { button.disabled = false; }
    };
    if(workerMode()){
      await loadWorkerDriverSeatBookings();
      return;
    }
    $("driverSeatBookings").textContent = "सीट बुकिंग लोड होत आहे…";
    db.collection("seatBookings").where("driverId","==",user.uid).onSnapshot(snap => {
      $("driverSeatBookings").innerHTML = snap.empty ? "अजून सीट बुकिंग नाही." : snap.docs.map(d => {
        const b=d.data(); return '<div class="item"><h3>'+esc(b.pickup)+' → '+esc(b.drop)+'</h3><p>'+esc(b.customerName||"ग्राहक")+' · '+b.seatCount+' सीट्स · ₹'+b.totalFare+'</p><span class="tag">'+esc(b.status)+'</span>'+(b.status==="pending"?'<button class="btn" data-accept-seat="'+esc(d.id)+'">बुकिंग स्वीकारा</button>':"")+'</div>';
      }).join("");
      $("driverSeatBookings").querySelectorAll("[data-accept-seat]").forEach(button => button.onclick=async()=>{
        button.disabled=true;
        try { await db.collection("seatBookings").doc(button.dataset.acceptSeat).update({status:"accepted",acceptedAt:firebase.firestore.FieldValue.serverTimestamp()}); }
        catch(e) { button.disabled=false; text("rideOfferStatus","बुकिंग स्वीकारता आली नाही: "+e.message); }
      });
    }, e => text("driverSeatBookings","बुकिंग वाचता आली नाही: "+e.message));
  }
  async function loadWorkerDriverSeatBookings(){
    const host=$("driverSeatBookings");if(!host)return;
    const result=await getWorkerApi().getDriverSeatBookings(),bookings=result.bookings||[];
    host.innerHTML=bookings.length?bookings.map(b=>'<div class="item"><h3>'+esc(b.pickup)+' → '+esc(b.drop)+'</h3><p>'+esc(b.customerName||"ग्राहक")+' · '+esc(b.seatCount)+' सीट्स · ₹'+esc(b.totalFare)+'</p><span class="tag">'+esc(b.status)+'</span>'+(b.status==="pending"?'<button class="btn" data-accept-seat="'+esc(b.id)+'">बुकिंग स्वीकारा</button>':"")+'</div>').join(""):"अजून सीट बुकिंग नाही.";
    host.querySelectorAll("[data-accept-seat]").forEach(button=>button.onclick=async()=>{
      button.disabled=true;
      try{await getWorkerApi().acceptSeatBooking(button.dataset.acceptSeat);text("rideOfferStatus","सीट बुकिंग स्वीकारली.");await loadWorkerDriverSeatBookings();}
      catch(e){button.disabled=false;text("rideOfferStatus","बुकिंग स्वीकारता आली नाही: "+e.message);}
    });
  }
  async function loadDriverOffers(uid) {
    if(workerMode()){
      const result=await getWorkerApi().getDriverRideOffers(),offers=result.offers||[];
      $("myRideOffers").innerHTML=offers.length?offers.map(x=>'<div class="item"><h3>'+esc(x.origin)+' → '+esc(x.destination)+'</h3><p>'+esc((x.stops||[]).join(" → "))+'</p><p>'+esc(x.date)+' · '+esc(x.time)+' · '+esc(x.vehicleType)+' · '+esc(x.registration)+'</p><p>सीट्स: '+esc(x.availableSeats)+' / '+esc(x.totalSeats)+' · प्रति सीट ₹'+esc(x.farePerSeat)+'</p><span class="tag">'+esc(x.status)+'</span></div>').join(""):"अजून प्रवास प्रकाशित केलेला नाही.";
      return;
    }
    const snap = await db.collection("rideOffers").where("driverId","==",uid).get();
    $("myRideOffers").innerHTML = snap.empty ? "अजून प्रवास प्रकाशित केलेला नाही." : snap.docs.map(d => {
      const x=d.data(); return '<div class="item"><h3>'+esc(x.origin)+' → '+esc(x.destination)+'</h3><p>'+esc((x.stops||[]).join(" → "))+'</p><p>'+esc(x.date)+' · '+esc(x.time)+' · '+esc(x.vehicleType)+' · '+esc(x.registration)+'</p><p>सीट्स: '+esc(x.availableSeats)+' / '+esc(x.totalSeats)+' · प्रति सीट ₹'+esc(x.farePerSeat)+'</p><span class="tag">'+esc(x.status)+'</span></div>';
    }).join("");
  }
  async function searchOffers(user) {
    const pickup=val("sharePickup"), drop=val("shareDrop"), seats=Number(val("shareSeats"));
    if (!pickup || !drop) { text("shareRideStatus","Pickup आणि Destination भरा."); return; }
    text("shareRideStatus","उपलब्ध गाड्या शोधत आहे…"); $("shareRideResults").innerHTML="";
    if(workerMode()){
      try{
        const result=await getWorkerApi().getRideOffers({pickup,drop,seats:String(seats)}),offers=result.offers||[];
        if(!offers.length){text("shareRideStatus","या मार्गावर सध्या "+seats+" सीट्सची गाडी उपलब्ध नाही. दुसरा मार्ग किंवा कमी सीट्स तपासा.");return;}
        text("shareRideStatus",offers.length+" गाड्या उपलब्ध.");
        $("shareRideResults").innerHTML=offers.map(o=>'<div class="item"><h3>'+esc(o.origin)+' → '+esc(o.destination)+'</h3><p>चालक: '+esc(o.driverName)+' · '+esc(o.vehicleType)+' · '+esc(o.registration)+'</p><p>मार्ग: '+esc((o.route||[]).join(" → "))+'</p><p>'+esc(o.date)+' · '+esc(o.time)+' · उपलब्ध '+esc(o.availableSeats)+' सीट्स</p><p><strong>एकूण भाडे: ₹'+(Number(o.farePerSeat)*seats)+'</strong> ('+seats+' × ₹'+esc(o.farePerSeat)+')</p><button class="btn" data-share-offer="'+esc(o.id)+'">ही गाडी निवडा व सीट बुक करा</button></div>').join("");
        $("shareRideResults").querySelectorAll("[data-share-offer]").forEach(button=>button.onclick=()=>reserve(button.dataset.shareOffer,user));
      }catch(e){text("shareRideStatus","गाड्या शोधता आल्या नाहीत: "+e.message);}
      return;
    }
    try {
      const snap=await db.collection("rideOffers").where("status","==","open").get();
      const matches=snap.docs.filter(d => { const o=d.data(), route=o.route||[o.origin,...(o.stops||[]),o.destination]; return Number(o.availableSeats)>=seats && routeContainsSegment(route,pickup,drop) && new Date(o.date+"T"+o.time+":00").getTime()>Date.now(); });
      if (!matches.length) { text("shareRideStatus","या मार्गावर सध्या "+seats+" सीट्सची गाडी उपलब्ध नाही. दुसरा मार्ग किंवा कमी सीट्स तपासा."); return; }
      text("shareRideStatus",matches.length+" गाड्या उपलब्ध.");
      $("shareRideResults").innerHTML=matches.map(d => {
        const o=d.data(); return '<div class="item"><h3>'+esc(o.origin)+' → '+esc(o.destination)+'</h3><p>चालक: '+esc(o.driverName)+' · '+esc(o.vehicleType)+' · '+esc(o.registration)+'</p><p>मार्ग: '+esc((o.route||[]).join(" → "))+'</p><p>'+esc(o.date)+' · '+esc(o.time)+' · उपलब्ध '+esc(o.availableSeats)+' सीट्स</p><p><strong>एकूण भाडे: ₹'+(Number(o.farePerSeat)*seats)+'</strong> ('+seats+' × ₹'+esc(o.farePerSeat)+')</p><button class="btn" data-share-offer="'+esc(d.id)+'">ही गाडी निवडा व सीट बुक करा</button></div>';
      }).join("");
      $("shareRideResults").querySelectorAll("[data-share-offer]").forEach(button => button.onclick=()=>reserve(button.dataset.shareOffer,user));
    } catch(e) { text("shareRideStatus","गाड्या शोधता आल्या नाहीत: "+e.message); }
  }
  async function reserve(offerId,user) {
    const buttons=$("shareRideResults").querySelectorAll("button"); buttons.forEach(b=>b.disabled=true);
    try {
      if(workerMode()){
        const result=await getWorkerApi().createSeatBooking(offerId,{pickup:val("sharePickup"),drop:val("shareDrop"),seatCount:Number(val("shareSeats"))});
        text("shareRideStatus","सीट बुकिंग विनंती पाठवली. Ref: "+result.booking.id+" · स्थिती Pending.");
        await searchOffers(user);
        return;
      }
      const [offerSnap,profileSnap]=await Promise.all([db.collection("rideOffers").doc(offerId).get(),db.collection("users").doc(user.uid).get()]);
      if (!offerSnap.exists) throw new Error("हा प्रवास उपलब्ध नाही.");
      const profile=profileSnap.exists?profileSnap.data():{};
      const booking=api.buildSeatBooking({offerId,pickup:val("sharePickup"),drop:val("shareDrop"),seatCount:val("shareSeats")},
        {uid:user.uid,name:profile.name||user.displayName||"ग्राहक",email:user.email},offerSnap.data());
      const bookingId=db.collection("seatBookings").doc().id;
      await api.reserveSeats(db,firebase.firestore,offerId,booking,bookingId);
      text("shareRideStatus","सीट बुकिंग विनंती पाठवली! बुक केलेल्या सीट्स तात्पुरत्या राखीव झाल्या आहेत.");
      await searchOffers(user);
    } catch(e) { text("shareRideStatus",e.message); buttons.forEach(b=>b.disabled=false); }
  }
  async function initAdmin(user) {
    if (!$("adminRideOffers")) return;
    if(workerMode()){
      const result=await getWorkerApi().getAdminRideShare(),offers=result.offers||[],bookings=result.bookings||[];
      $("adminRideOffers").innerHTML=offers.length?offers.map(x=>'<div class="item"><h3>'+esc(x.origin)+' → '+esc(x.destination)+'</h3><p>'+esc(x.driverName)+' · '+esc(x.registration)+' · '+esc(x.date)+' '+esc(x.time)+'</p><p>सीट्स '+esc(x.availableSeats)+' / '+esc(x.totalSeats)+' · प्रति सीट ₹'+esc(x.farePerSeat)+'</p><span class="tag">'+esc(x.status)+'</span></div>').join(""):"प्रकाशित प्रवास नाही.";
      $("adminSeatBookings").innerHTML=bookings.length?bookings.map(x=>'<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>ग्राहक: '+esc(x.customerName)+' · चालक ID: '+esc(x.driverUid)+'</p><p>'+esc(x.seatCount)+' सीट्स · ₹'+esc(x.totalFare)+'</p><span class="tag">'+esc(x.status)+'</span></div>').join(""):"सीट बुकिंग नाही.";
      return;
    }
    const token=await user.getIdTokenResult(true);
    if (token.claims.admin !== true) return;
    const [offers,bookings]=await Promise.all([db.collection("rideOffers").get(),db.collection("seatBookings").get()]);
    $("adminRideOffers").innerHTML=offers.empty?"प्रकाशित प्रवास नाही.":offers.docs.map(d=>{
      const x=d.data(); return '<div class="item"><h3>'+esc(x.origin)+' → '+esc(x.destination)+'</h3><p>'+esc(x.driverName)+' · '+esc(x.registration)+' · '+esc(x.date)+' '+esc(x.time)+'</p><p>सीट्स '+esc(x.availableSeats)+' / '+esc(x.totalSeats)+' · प्रति सीट ₹'+esc(x.farePerSeat)+'</p><span class="tag">'+esc(x.status)+'</span></div>';
    }).join("");
    $("adminSeatBookings").innerHTML=bookings.empty?"सीट बुकिंग नाही.":bookings.docs.map(d=>{
      const x=d.data(); return '<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>ग्राहक: '+esc(x.customerName)+' · चालक ID: '+esc(x.driverId)+'</p><p>'+esc(x.seatCount)+' सीट्स · ₹'+esc(x.totalFare)+'</p><span class="tag">'+esc(x.status)+'</span></div>';
    }).join("");
  }
  function bindCustomer(user) {
    if (!$("customerBookingKind")) return;
    $("customerBookingKind").addEventListener("change", () => {
      const seat=$("customerBookingKind").value==="seat";
      $("fullVehicleBookingCard").hidden=seat; $("shareRideBookingCard").hidden=!seat;
    });
    $("searchShareRides").onclick=()=>searchOffers(user);
  }
  auth.onAuthStateChanged(user => {
    currentUser=user;
    if (!user) return;
    bindCustomer(user);
    if ($("mySeatBookings") && workerMode()) getWorkerApi().getMySeatBookings().then(result=>{
      const bookings=result.bookings||[];
      $("mySeatBookings").innerHTML=bookings.length?bookings.map(b=>'<div class="item"><h3>'+esc(b.pickup)+' → '+esc(b.drop)+'</h3><p>'+esc(b.seatCount)+' सीट्स · ₹'+esc(b.totalFare)+'</p><span class="tag">'+esc(b.status)+'</span></div>').join(""):"अजून सीट बुकिंग नाही.";
    }).catch(e=>text("shareRideStatus","सीट बुकिंग स्थिती वाचता आली नाही: "+e.message));
    else if ($("mySeatBookings")) db.collection("seatBookings").where("customerId","==",user.uid).onSnapshot(snap=>{
      $("mySeatBookings").innerHTML=snap.empty?"अजून सीट बुकिंग नाही.":snap.docs.map(d=>{
        const b=d.data(); return '<div class="item"><h3>'+esc(b.pickup)+' → '+esc(b.drop)+'</h3><p>'+esc(b.seatCount)+' सीट्स · ₹'+esc(b.totalFare)+'</p><span class="tag">'+esc(b.status)+'</span></div>';
      }).join("");
    },e=>text("shareRideStatus","सीट बुकिंग स्थिती वाचता आली नाही: "+e.message));
    initDriver(user).catch(e=>text("rideOfferStatus",e.message));
    initAdmin(user).catch(e=>console.error("Admin Share Ride:",e));
  });
})();