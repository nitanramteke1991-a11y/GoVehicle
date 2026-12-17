(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const value = id => $ (id) ? $(id).value.trim() : "";
  const setText = (id, message) => { if ($(id)) $(id).textContent = message; };
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  if (!$("returnRideSearch")) return;
  if (!window.firebase || !firebase.apps.length || !window.GoVehicleReturnRide) {
    setText("returnRideStatus", "Return Ride सेवा लोड झाली नाही. पेज Refresh करा.");
    return;
  }
  const auth = firebase.auth();
  const db = firebase.firestore();
  let currentUser = null;
  let matchedOffers = [];

  function todayLocal() {
    const d = new Date();
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  }
  $("returnRideDate").min = todayLocal();

  async function geocodePlace(query) {
    const raw = String(query || "").trim();
    const parts = raw.split(",").map(Number);
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) &&
        Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180) return {lat:parts[0],lon:parts[1]};
    const normalized = raw.toLocaleLowerCase("en-IN").replace(/[,.]/g," ").replace(/\\s+/g," ").trim();
    const village = ["bhangaram talodhi","bhangram talodhi","talodhi bhangaram","भंगाराम तळोधी","भंगाराम तलोधी","भंग्राम तळोधी"].includes(normalized);
    const queries = [raw];
    if (village) queries.push("Bhangaram Talodhi, Gondpipri, Chandrapur, Maharashtra, India","Bhangram Talodhi, Gondpipri, Chandrapur, Maharashtra, India","Talodhi Bhangaram, Gondpipri, Chandrapur, Maharashtra, India");
    else if (!/maharashtra|india/i.test(raw)) queries.push(raw+", Chandrapur, Maharashtra, India",raw+", Maharashtra, India");
    for (const q of [...new Set(queries)]) {
      try {
        const response = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q="+encodeURIComponent(q));
        if (!response.ok) continue;
        const results = await response.json();
        if (results && results.length) {
          const lat = Number(results[0].lat), lon = Number(results[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lon)) return {lat,lon};
        }
      } catch (_) {}
    }
    if (village) return {lat:19.66226,lon:79.73087,source:"village-center-fallback"};
    throw new Error("ठिकाण नकाशावर सापडले नाही. गाव + तालुका + जिल्हा लिहून पुन्हा प्रयत्न करा.");
  }

  function searchCriteria() {
    return {
      origin:value("returnRideOrigin"),
      destination:value("returnRideDestination"),
      date:value("returnRideDate"),
      time:value("returnRideTime"),
      passengers:Number(value("returnRidePassengers")),
      vehicleType:value("returnRideVehicle"),
      timeWindowMinutes:120
    };
  }

  async function searchReturnRides() {
    if (!currentUser) {
      setText("returnRideStatus", "परतीची टॅक्सी शोधण्यासाठी आधी Customer Login करा.");
      return;
    }
    const button = $("returnRideSearch");
    button.disabled = true;
    $("returnRideRequest").hidden = true;
    $("returnRideResults").innerHTML = "";
    matchedOffers = [];
    try {
      const criteria = searchCriteria();
      // Validate route, date, time and passenger count before querying Firestore.
      window.GoVehicleReturnRide.findMatchingReturnOffers([], criteria, new Date());
      setText("returnRideStatus", "तुमच्या मार्गावर उपलब्ध टॅक्सी शोधत आहोत…");
      const snapshot = await db.collection("rideOffers").where("status","==","open").get();
      const offers = snapshot.docs.map(doc => ({id:doc.id,...doc.data()}));
      matchedOffers = window.GoVehicleReturnRide.findMatchingReturnOffers(offers, criteria, new Date());
      if (!matchedOffers.length) {
        setText("returnRideStatus", "या तारीख व वेळेच्या आसपास थेट उपलब्ध टॅक्सी सापडली नाही. चालकांना नवीन विनंती पाठवू शकता.");
        $("returnRideRequest").hidden = false;
        return;
      }
      setText("returnRideStatus", matchedOffers.length+" उपलब्ध टॅक्सी सापडल्या. तुमच्या वेळेच्या जवळच्या गाड्या आधी दाखवल्या आहेत.");
      $("returnRideResults").innerHTML = matchedOffers.map((offer,index) => {
        const fare = Number(offer.farePerSeat || 0) * criteria.passengers;
        return '<article class="item"><h3>'+escapeHtml(offer.origin)+' → '+escapeHtml(offer.destination)+'</h3>'+
          '<p>चालक: '+escapeHtml(offer.driverName || "मंजूर चालक")+' · '+escapeHtml(offer.vehicleType)+' · '+escapeHtml(offer.registration)+'</p>'+
          '<p>तारीख: '+escapeHtml(offer.date)+' · वेळ: '+escapeHtml(offer.time)+'</p>'+
          '<p>उपलब्ध सीट्स: '+escapeHtml(offer.availableSeats)+' · प्रति सीट ₹'+escapeHtml(offer.farePerSeat)+'</p>'+
          '<p><strong>'+criteria.passengers+' सीट्सचे एकूण भाडे: ₹'+escapeHtml(fare)+'</strong></p>'+
          '<button class="btn" type="button" data-return-offer="'+index+'">ही टॅक्सी निवडा</button></article>';
      }).join("");
      $("returnRideResults").querySelectorAll("[data-return-offer]").forEach(button => {
        button.onclick = () => reserveReturnSeats(Number(button.dataset.returnOffer), criteria);
      });
    } catch (error) {
      setText("returnRideStatus", error.message || "टॅक्सी शोधता आली नाही.");
    } finally {
      button.disabled = false;
    }
  }

  async function reserveReturnSeats(index, criteria) {
    if (!currentUser || !matchedOffers[index]) return;
    const buttons = $("returnRideResults").querySelectorAll("button");
    buttons.forEach(button => button.disabled = true);
    try {
      const offer = matchedOffers[index];
      const [offerSnap, profileSnap] = await Promise.all([
        db.collection("rideOffers").doc(offer.id).get(),
        db.collection("users").doc(currentUser.uid).get()
      ]);
      if (!offerSnap.exists) throw new Error("ही टॅक्सी आता उपलब्ध नाही. पुन्हा शोधा.");
      const profile = profileSnap.exists ? profileSnap.data() : {};
      const booking = window.GoVehicleShareRide.buildSeatBooking({
        offerId:offer.id,pickup:criteria.origin,drop:criteria.destination,seatCount:criteria.passengers
      }, {
        uid:currentUser.uid,name:profile.name || currentUser.displayName || "ग्राहक",email:currentUser.email
      }, offerSnap.data());
      const bookingId = db.collection("seatBookings").doc().id;
      await window.GoVehicleShareRide.reserveSeats(db,firebase.firestore,offer.id,booking,bookingId);
      setText("returnRideStatus", "परतीच्या प्रवासासाठी सीट बुकिंग विनंती पाठवली. चालकाने स्वीकारल्यानंतर स्थिती अपडेट होईल.");
      $("returnRideRequest").hidden = true;
      await searchReturnRides();
    } catch (error) {
      setText("returnRideStatus", "सीट बुकिंग झाली नाही: "+error.message);
      buttons.forEach(button => button.disabled = false);
    }
  }

  async function sendDriverRequest() {
    if (!currentUser) {
      setText("returnRideStatus", "विनंती पाठवण्यासाठी आधी Customer Login करा.");
      return;
    }
    const button = $("returnRideRequest");
    button.disabled = true;
    try {
      const criteria = searchCriteria();
      const payload = window.GoVehicleBookingModel.buildBookingPayload({
        serviceType:"ride",tripType:"outstation",bookingMode:"scheduled",tripPlan:"one_way",
        pickup:criteria.origin,drop:criteria.destination,date:criteria.date,time:criteria.time,
        vehicle:criteria.vehicleType,quantity:String(criteria.passengers),stops:[]
      }, new Date());
      setText("returnRideStatus", "मार्ग आणि अंदाजे भाडे मोजत आहोत…");
      const [pickupCoords,dropCoords] = await Promise.all([
        geocodePlace(criteria.origin),geocodePlace(criteria.destination)
      ]);
      const routeUrl = "https://router.project-osrm.org/route/v1/driving/"+
        pickupCoords.lon+","+pickupCoords.lat+";"+dropCoords.lon+","+dropCoords.lat+
        "?overview=false&steps=false";
      const routeResponse = await fetch(routeUrl);
      if (!routeResponse.ok) throw new Error("मार्ग सेवा सध्या उपलब्ध नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.");
      const routeData = await routeResponse.json();
      if (!routeData.routes || !routeData.routes.length) throw new Error("या दोन ठिकाणांदरम्यान रस्ता सापडला नाही.");
      const route = routeData.routes[0];
      const fareDoc = await db.collection("fareSettings").doc("default").get();
      const settings = fareDoc.exists ? fareDoc.data() : window.GoVehicleFarePricing.createDefaultFareSettings();
      const quote = window.GoVehicleFarePricing.calculateFare({
        serviceType:"ride",vehicle:criteria.vehicleType,distanceKm:route.distance/1000,
        tripType:"outstation",tripPlan:"one_way",bookingMode:"scheduled"
      },settings);
      const profileSnap = await db.collection("users").doc(currentUser.uid).get();
      const profile = profileSnap.exists ? profileSnap.data() : {};
      const saveData = {
        ...payload,
        customerId:currentUser.uid,
        customerEmail:currentUser.email,
        customerName:profile.name || currentUser.displayName || "",
        customerPhone:profile.phone || "",
        pickupCoords,dropCoords,
        distanceKm:Number((route.distance/1000).toFixed(1)),
        estimatedDurationMin:Math.round(route.duration/60),
        estimatedFare:quote.totalFare,
        fareQuote:quote,
        fareSettingsVersion:quote.settingsVersion,
        bookingPurpose:"return_ride",
        status:"pending",
        assignedDriverId:null,
        createdAt:firebase.firestore.FieldValue.serverTimestamp()
      };
      saveData.scheduleAt = firebase.firestore.Timestamp.fromDate(payload.scheduleAt);
      saveData.returnAt = null;
      const existing = await db.collection("bookings").where("customerId","==",currentUser.uid).where("status","==","pending").get();
      const duplicate = existing.docs.some(doc => {
        const item = doc.data();
        return item.bookingPurpose === "return_ride" && item.pickup === payload.pickup &&
          item.drop === payload.drop && item.date === payload.date && item.time === payload.time;
      });
      if (duplicate) throw new Error("याच मार्गाची आणि वेळेची विनंती आधीच प्रलंबित आहे.");
      await db.collection("bookings").add(saveData);
      setText("returnRideStatus", "परतीच्या टॅक्सीची विनंती चालकांना पाठवली! Online असलेले मंजूर चालक Driver App मधील उपलब्ध बुकिंगमध्ये ती पाहू शकतील. अंदाजे भाडे ₹"+quote.totalFare+".");
      button.hidden = true;
      button.disabled = false;
    } catch (error) {
      setText("returnRideStatus", "विनंती पाठवता आली नाही: "+error.message);
      button.disabled = false;
    }
  }

  $("returnRideSearch").addEventListener("click",searchReturnRides);
  $("returnRideRequest").addEventListener("click",sendDriverRequest);
  auth.onAuthStateChanged(user => {
    currentUser = user || null;
    if (!user) setText("returnRideStatus","परतीची टॅक्सी शोधण्यासाठी Customer Login करा.");
    else if ($("returnRideStatus").textContent.includes("Login करा")) setText("returnRideStatus","परतीचा मार्ग, तारीख आणि वेळ निवडा.");
  });
})();