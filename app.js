(function(){
 const byId=id=>document.getElementById(id), has=id=>!!byId(id), put=(id,v)=>{if(has(id))byId(id).textContent=v}, val=id=>has(id)?byId(id).value.trim():"";
 let auth=null,db=null,user=null,map=null,marker=null,routeLine=null,trackingMap=null,trackingMarker=null,trackingRouteLine=null,trackingDestinationMarker=null,trackingRouteOrigin=null,trackingRouteUpdatedAt=0,trackingRouteRequest=0,customerUnsub=null,driverPendingUnsub=null,driverTripsUnsub=null,driverWatchId=null,driverProfileCache={},routeInfo=null,adminMode=false,goodsFleetCache=[],selectedGoodsVehicleId="",lastAdminReportSummary=null,lastAdminReportRange=null;
 const testMode=window.GV_ENVIRONMENT==="test";
 const ready=window.GV_FIREBASE_READY&&window.firebase;
 const envBanner=byId("environmentBanner");
 if(envBanner&&testMode){envBanner.hidden=false;envBanner.textContent="🧪 TEST MODE — स्वतंत्र चाचणी प्रोजेक्ट. येथे केलेली बुकिंग Live GoVehicle मध्ये जाणार नाही.";}
 if(testMode&&!ready&&has("authStatus"))status("authStatus","Test Firebase कॉन्फिगरेशन तयार नाही. test-firebase-config.js मध्ये स्वतंत्र Test Project ची Web App माहिती भरा.");
 if(ready){try{if(!firebase.apps.length)firebase.initializeApp(window.GV_FIREBASE_CONFIG);auth=firebase.auth();db=firebase.firestore();}catch(e){console.error(e);}}
 let workerApi=null;
 function getWorkerApi(){if(!workerApi&&auth&&window.GoVehicleWorkerApi)workerApi=window.GoVehicleWorkerApi.createClient({auth,config:window.GV_WORKER_API_CONFIG});return workerApi;}
 function workerMode(){const api=getWorkerApi();return !!(api&&api.isEnabled());}
 function status(id,msg){put(id,msg)}
 function languageText(key){try{const api=window.GoVehicleLanguage;if(!api)return key;return api.translate(key,api.getPreferredLanguage([navigator.language],window.localStorage));}catch(_){return key;}}
 function esc(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
 function fmt(t){if(!t)return "";try{return t.toDate?t.toDate().toLocaleString("mr-IN"):new Date(t).toLocaleString("mr-IN")}catch(e){return "";}}
 function need(){if(!ready||!auth||!db){status("authStatus","Firebase जोडलेले नाही. firebase-config.js मध्ये GoVehicle Firebase Web App config भरा.");return false;}return true;}
 const pageRole=has("saveVehicle")?"driver":has("book")?"customer":"admin";
 let currentShareContext=null;
 function openShareEditor(eventType,booking={},recipientRole="",channel="",location=null){
  const helper=window.GoVehicleMessageSharing,dialog=byId("gvShareDialog");
  if(!helper||!dialog){status("gvShareStatus","संदेश शेअर मॉड्यूल उपलब्ध नाही.");return;}
  const languageApi=window.GoVehicleLanguage;
  let language="mr";
  try{if(languageApi)language=languageApi.getPreferredLanguage([navigator.language],window.localStorage)||"mr";}catch(_){}
  currentShareContext={eventType,booking:booking||{},recipientRole,location};
  const phone=byId("gvSharePhone");
  const defaultPhone=recipientRole==="Emergency Contact"?booking.contactPhone:recipientRole==="ग्राहक"?booking.customerPhone:"";
  if(phone)phone.value=defaultPhone||"";
  const locationOption=byId("gvShareLocationOption"),includeLocation=byId("gvShareIncludeLocation");
  if(locationOption)locationOption.hidden=eventType!=="sos"||!helper.isValidLocation(location);
  if(includeLocation)includeLocation.checked=false;
  const message=helper.buildShareMessage({eventType,language,booking,recipientRole,location,includeLocation:false});
  if(byId("gvShareMessage"))byId("gvShareMessage").value=message;
  put("gvShareStatus",channel==="sms"?"SMS संदेश तपासा; उघडल्यानंतर SMS ॲपमध्ये Send दाबा.":channel==="whatsapp"?"WhatsApp संदेश तपासा; उघडल्यानंतर WhatsApp मध्ये Send दाबा.":"संदेश तपासून संबंधित ॲपमधून Send करा.");
  if(dialog.open&&typeof dialog.close==="function")dialog.close();if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","open");
  if(byId("gvShareMessage"))byId("gvShareMessage").focus();
 }
 window.GoVehicleOpenShareEditor=openShareEditor;
 function renderShareButton(bookingId,eventType,label){
  return '<button class="btn secondary" type="button" data-share-event="'+esc(eventType)+'" data-share-booking-id="'+esc(bookingId)+'">'+esc(languageText(label))+'</button>';
 }
 if(has("gvShareIncludeLocation"))byId("gvShareIncludeLocation").onchange=()=>{
  if(!currentShareContext||currentShareContext.eventType!=="sos")return;
  const helper=window.GoVehicleMessageSharing,area=byId("gvShareMessage"),checked=byId("gvShareIncludeLocation").checked;
  if(!helper||!area)return;
  const url=helper.buildLocationUrl(currentShareContext.location);
  const lines=area.value.split("\n").filter(line=>!line.startsWith("लोकेशन: ")&&!line.startsWith("Location: "));
  if(checked&&url)lines.push("लोकेशन: "+url);
  area.value=lines.join("\n");
 };
 if(has("gvShareSms"))byId("gvShareSms").onclick=()=>{
  try{const helper=window.GoVehicleMessageSharing,url=helper.buildSmsIntent(val("gvSharePhone"),val("gvShareMessage"));put("gvShareStatus","SMS composer उघडत आहे. SMS ॲपमध्ये संदेश तपासून Send दाबा.");window.location.href=url;}
  catch(e){put("gvShareStatus","SMS उघडता आले नाही: "+e.message+" संदेश Copy करून वापरा.");}
 };
 if(has("gvShareWhatsApp"))byId("gvShareWhatsApp").onclick=()=>{
  try{const helper=window.GoVehicleMessageSharing,url=helper.buildWhatsAppIntent(val("gvSharePhone"),val("gvShareMessage"));const opened=window.open(url,"_blank");if(!opened)put("gvShareStatus","WhatsApp विंडो उघडली नाही. संदेश Copy करून WhatsApp मध्ये पेस्ट करा.");else{opened.opener=null;put("gvShareStatus","WhatsApp उघडत आहे. संदेश तपासून WhatsApp मध्ये Send दाबा.");}}
  catch(e){put("gvShareStatus","WhatsApp उघडता आले नाही: "+e.message+" संदेश Copy करून वापरा.");}
 };
 if(has("gvShareCopy"))byId("gvShareCopy").onclick=async()=>{
  const area=byId("gvShareMessage");if(!area)return;
  try{if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(area.value);put("gvShareStatus","संदेश Copy झाला. संबंधित ॲपमध्ये पेस्ट करून Send करा.");}
   else{area.focus();area.select();put("gvShareStatus","संदेश निवडला आहे. Copy करून संबंधित ॲपमध्ये पेस्ट करा.");}}
  catch(_){area.focus();area.select();put("gvShareStatus","संदेश निवडला आहे. Copy करून संबंधित ॲपमध्ये पेस्ट करा.");}
 };
 if(has("gvShareClose"))byId("gvShareClose").onclick=()=>{const dialog=byId("gvShareDialog");if(dialog&&typeof dialog.close==="function")dialog.close();else if(dialog)dialog.removeAttribute("open");};

  async function googleLogin(){if(!need())return;try{const provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);const result=await auth.signInWithPopup(provider);if(result&&result.user){user=result.user;}}catch(e){console.error("Google sign-in:",e);status("authStatus","Google Login अयशस्वी ("+(e.code||"unknown")+"): "+e.message);}}
 async function logout(){if(driverWatchId!==null&&navigator.geolocation){navigator.geolocation.clearWatch(driverWatchId);driverWatchId=null;}if(customerUnsub){customerUnsub();customerUnsub=null;}if(driverPendingUnsub){driverPendingUnsub();driverPendingUnsub=null;}if(driverTripsUnsub){driverTripsUnsub();driverTripsUnsub=null;}if(auth)try{await auth.signOut()}catch(e){}}
 if(has("googleLogin"))byId("googleLogin").onclick=googleLogin;if(has("logout"))byId("logout").onclick=logout;
 if(auth)auth.onAuthStateChanged(async u=>{user=u;if(!u){status("authStatus","Google खात्याने लॉगिन करा.");if(has("adminPanel"))byId("adminPanel").classList.add("hidden");return;}if(pageRole==="driver"&&workerMode()){try{status("authStatus","Google Login यशस्वी: "+(u.email||u.uid));await loadDriver();return;}catch(error){status("authStatus","Worker Driver प्रोफाइल मिळाले नाही: "+error.message);return;}}if(pageRole==="customer"&&workerMode()){try{const result=await getWorkerApi().getProfile(),profile=result.profile||{};if(profile.role!=="customer"){status("authStatus","या Gmail प्रोफाइलला Customer पोर्टलचा प्रवेश नाही.");return;}if(has("customerName"))byId("customerName").value=profile.name||u.displayName||"";if(has("customerPhone"))byId("customerPhone").value=profile.phone||"";status("authStatus","Google Login यशस्वी: "+(u.email||u.uid));if(has("customerProfile"))put("customerProfile",(profile.name||u.displayName||"ग्राहक")+" · "+(u.email||"")+" · खाते सक्रिय");if(has("myBookings"))loadCustomer();if(has("goodsVehicleChoices")&&val("service")==="goods")loadGoodsVehicles();return;}catch(error){status("authStatus","Worker Customer प्रोफाइल मिळाले नाही: "+error.message);return;}}try{if(pageRole!=="admin"){const ref=db.collection("users").doc(u.uid);let profile=await ref.get();if(!profile.exists){await ref.set({uid:u.uid,email:u.email,role:"customer",name:u.displayName||"",phone:"",createdAt:firebase.firestore.FieldValue.serverTimestamp()});profile=await ref.get();}const profileData=profile.data()||{};const decision=window.GoVehicleDriverApplication.getPortalProfileDecision(profileData,pageRole);if(!decision.allowed){status("authStatus",decision.reason==="legacy-unapproved"?"हे जुने Driver खाते Admin पडताळणीपर्यंत बंद आहे.":"या Gmail प्रोफाइलला या पोर्टलचा प्रवेश नाही.");return;}if(pageRole==="customer"){if(has("customerName"))byId("customerName").value=profileData.name||u.displayName||"";if(has("customerPhone"))byId("customerPhone").value=profileData.phone||"";}}status("authStatus","Google Login यशस्वी: "+(u.email||u.uid));if(has("customerProfile"))put("customerProfile",(u.displayName||"ग्राहक")+" · "+(u.email||"")+" · खाते सक्रिय");if(has("driverProfile"))put("driverProfile",(u.displayName||"वाहनमालक")+" · "+(u.email||"")+" · Partner खाते");if(has("myBookings"))loadCustomer();if(has("availableBookings"))loadDriver();if(has("goodsVehicleChoices")&&val("service")==="goods")loadGoodsVehicles();if(has("adminPanel"))checkAdmin();}catch(e){status("authStatus","प्रोफाइल तयार/वाचता आले नाही: "+e.message);}});
 // Customer app
 if(has("map")&&window.L){map=L.map("map").setView([20.0,79.0],6);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);map.on("click",e=>setPickup(e.latlng.lat,e.latlng.lng));setTimeout(()=>map.invalidateSize(),250);}
 function setPickup(lat,lon){if(marker)map.removeLayer(marker);marker=L.marker([lat,lon]).addTo(map);map.setView([lat,lon],14);byId("pickup").value=lat.toFixed(5)+", "+lon.toFixed(5);routeInfo=null;if(has("routeSummary"))put("routeSummary","Pickup बदलला. मार्ग पुन्हा तपासा.");}

 async function geocodePlace(q){
    const raw=String(q||"").trim(),parts=raw.split(",").map(Number);
    if(parts.length===2&&Number.isFinite(parts[0])&&Number.isFinite(parts[1])&&Math.abs(parts[0])<=90&&Math.abs(parts[1])<=180)return {lat:parts[0],lon:parts[1]};
    const norm=raw.toLocaleLowerCase("en-IN").replace(/[,.]/g," ").replace(/\\s+/g," ").trim();
    const village=["bhangaram talodhi","bhangram talodhi","talodhi bhangaram","भंगाराम तळोधी","भंगाराम तलोधी","भंग्राम तळोधी"].includes(norm);
    const queries=[raw];
    if(village)queries.push("Bhangaram Talodhi, Gondpipri, Chandrapur, Maharashtra, India","Bhangram Talodhi, Gondpipri, Chandrapur, Maharashtra, India","Talodhi Bhangaram, Gondpipri, Chandrapur, Maharashtra, India");
    else if(!/maharashtra|india/i.test(raw))queries.push(raw+", Chandrapur, Maharashtra, India",raw+", Maharashtra, India");
    for(const query of [...new Set(queries)]){
      try{
        const response=await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q="+encodeURIComponent(query));
        if(!response.ok)continue;
        const results=await response.json();
        if(results&&results.length){const lat=Number(results[0].lat),lon=Number(results[0].lon);if(Number.isFinite(lat)&&Number.isFinite(lon))return {lat,lon};}
      }catch(_){}
    }
    if(village)return {lat:19.66226,lon:79.73087,source:"village-center-fallback"};
    throw new Error("ठिकाण नकाशावर सापडले नाही: "+raw+". गावाचे नाव + तालुका + जिल्हा वापरून पुन्हा प्रयत्न करा.");
  }
 if(has("pickup"))byId("pickup").addEventListener("input",()=>{routeInfo=null;if(has("routeSummary"))put("routeSummary","Pickup बदलला. मार्ग पुन्हा तपासा.");});if(has("drop"))byId("drop").addEventListener("input",()=>{routeInfo=null;if(has("routeSummary"))put("routeSummary","Destination बदलले. मार्ग पुन्हा तपासा.");});
 if(has("estimateRoute"))byId("estimateRoute").onclick=async()=>{const b=byId("estimateRoute");if(!val("pickup")||!val("drop")){status("bookingStatus","Pickup आणि Destination आधी भरा.");return;}try{window.GoVehicleBookingModel.buildBookingPayload(currentBookingInput());}catch(e){status("bookingStatus",e.message);return;}b.disabled=true;b.textContent="मार्ग शोधत आहे…";try{const places=await Promise.all([val("pickup"),...currentBookingInput().stops.filter(Boolean),val("drop")].map(geocodePlace));const p=places[0],d=places[places.length-1];const routePath=places.map(point=>point.lon+","+point.lat).join(";");const r=await fetch("https://router.project-osrm.org/route/v1/driving/"+routePath+"?overview=full&geometries=geojson");if(!r.ok)throw new Error("मार्ग सेवा सध्या उपलब्ध नाही.");const data=await r.json();if(!data.routes?.length)throw new Error("या ठिकाणांदरम्यान मार्ग सापडला नाही.");const km=data.routes[0].distance/1000,mins=Math.round(data.routes[0].duration/60);let fareSettings;if(workerMode()){const result=await getWorkerApi().getFareSettings();fareSettings=result.settings;if(!fareSettings)throw new Error("Worker API वर भाडे दर उपलब्ध नाहीत.");}else{const pricingDoc=db&&user?await db.collection("fareSettings").doc("default").get():null;fareSettings=pricingDoc&&pricingDoc.exists?pricingDoc.data():window.GoVehicleFarePricing.createDefaultFareSettings();}
if(val("service")==="goods"){const fields=window.GoVehicleGoodsCustomer.buildCustomerGoodsBookingFields(goodsFleetCache,selectedGoodsVehicleId,{category:val("goodsCategory"),weight:val("goodsWeight"),unit:val("goodsWeightUnit")||"kg",dimensions:val("goodsDimensions"),loadingHelp:has("loadingHelp")&&byId("loadingHelp").checked,unloadingHelp:has("unloadingHelp")&&byId("unloadingHelp").checked});const selected=goodsFleetCache.find(v=>v.id===fields.goodsVehicleId);if(selected)byId("vehicle").value=selected.vehicleType;}const quote=window.GoVehicleFarePricing.calculateFare({serviceType:val("service"),vehicle:val("vehicle"),distanceKm:km,tripType:val("tripType"),tripPlan:val("tripPlan"),bookingMode:val("bookingMode"),goodsDetails:{loadingHelp:has("loadingHelp")&&byId("loadingHelp").checked,unloadingHelp:has("unloadingHelp")&&byId("unloadingHelp").checked}},fareSettings);
routeInfo={pickupCoords:{lat:p.lat,lon:p.lon},dropCoords:{lat:d.lat,lon:d.lon},distanceKm:Number(km.toFixed(1)),durationMin:mins,estimatedFare:quote.totalFare,fareQuote:quote};
put("routeSummary","अंतर: "+km.toFixed(1)+" km · अंदाजे वेळ: "+mins+" मिनिटे · अंदाजे भाडे: ₹"+quote.totalFare+" (दर आवृत्ती "+quote.settingsVersion+")");if(map&&window.L){if(routeLine)map.removeLayer(routeLine);routeLine=L.geoJSON(data.routes[0].geometry,{style:{color:"#2457d6",weight:5}}).addTo(map);map.fitBounds(routeLine.getBounds(),{padding:[20,20]});}}catch(e){routeInfo=null;put("routeSummary","मार्ग/भाडे मिळाले नाही: "+e.message);}finally{b.disabled=false;b.textContent="मार्ग व अंतर तपासा";}};

 if(has("gps"))byId("gps").onclick=()=>{if(!navigator.geolocation){status("bookingStatus","GPS उपलब्ध नाही.");return;}navigator.geolocation.getCurrentPosition(p=>setPickup(p.coords.latitude,p.coords.longitude),()=>status("bookingStatus","GPS permission द्या किंवा नकाशावर ठिकाण निवडा."),{enableHighAccuracy:true,timeout:15000});};
 if(has("service")&&has("vehicle")){
  const serviceSelect=byId("service"),vehicleSelect=byId("vehicle");
  const vehicleChoices={ride:["Auto","Hatchback","Sedan","SUV","Premium"],goods:["Pickup","Mini Truck","Truck"]};
  function updateVehicleChoices(){const previous=vehicleSelect.value;const choices=vehicleChoices[serviceSelect.value]||vehicleChoices.ride;vehicleSelect.innerHTML=choices.map(v=>'<option>'+v+'</option>').join("");if(choices.includes(previous))vehicleSelect.value=previous;}
  function toggleBookingFields(){const goods=serviceSelect.value==="goods",outstation=val("tripType")==="outstation",scheduled=val("bookingMode")==="scheduled";if(!outstation&&byId("tripPlan").value!=="one_way")byId("tripPlan").value="one_way";const plan=val("tripPlan");byId("goodsFields").hidden=!goods;if(has("goodsVehicleSelection"))byId("goodsVehicleSelection").hidden=!goods;byId("quantityField").hidden=goods;byId("tripPlanField").hidden=!outstation;byId("returnDateField").hidden=!(outstation&&plan==="round_trip");byId("stopsField").hidden=!(outstation&&plan==="multi_city");byId("travelDateFields").hidden=!(scheduled||(outstation&&plan==="round_trip"));byId("date").required=scheduled;byId("time").required=scheduled;byId("returnDate").required=outstation&&plan==="round_trip";}
  serviceSelect.addEventListener("change",()=>{updateVehicleChoices();toggleBookingFields();if(serviceSelect.value==="goods")loadGoodsVehicles();else{selectedGoodsVehicleId="";routeInfo=null;}});["tripType","bookingMode","tripPlan"].forEach(id=>byId(id).addEventListener("change",toggleBookingFields));if(has("goodsWeight"))byId("goodsWeight").addEventListener("input",()=>{routeInfo=null;refreshGoodsVehicleChoices();});if(has("goodsWeightUnit"))byId("goodsWeightUnit").addEventListener("change",()=>{routeInfo=null;refreshGoodsVehicleChoices();});
  const today=new Date(),todayLocal=today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0")+"-"+String(today.getDate()).padStart(2,"0");byId("date").min=todayLocal;byId("returnDate").min=todayLocal;updateVehicleChoices();toggleBookingFields();
 }
 function currentBookingInput(){return {service:val("service"),tripType:val("tripType"),bookingMode:val("bookingMode"),tripPlan:val("tripPlan"),pickup:val("pickup"),drop:val("drop"),date:val("date"),time:val("time"),returnDate:val("returnDate"),stops:val("stops").split(/\r?\n/),vehicle:val("vehicle"),quantity:val("service")==="goods"?val("goodsWeight"):val("quantity"),goodsDetails:{category:val("goodsCategory"),weight:val("goodsWeight"),unit:val("goodsWeightUnit")||"kg",dimensions:val("goodsDimensions"),loadingHelp:has("loadingHelp")&&byId("loadingHelp").checked,unloadingHelp:has("unloadingHelp")&&byId("unloadingHelp").checked}};}
  async function loadGoodsVehicles(){if(!db||!user||!has("goodsVehicleChoices"))return;put("goodsVehicleStatus","मंजूर आणि Online मालवाहू वाहने शोधत आहोत…");try{if(workerMode()){const result=await getWorkerApi().getAvailableGoodsVehicles();goodsFleetCache=(result.vehicles||[]).map(v=>({...v,approvalStatus:"approved",availability:"online"}));refreshGoodsVehicleChoices();return;}const snap=await db.collection("goodsVehicles").where("approvalStatus","==","approved").where("availability","==","online").get();goodsFleetCache=snap.docs.map(d=>({id:d.id,...d.data()}));refreshGoodsVehicleChoices();}catch(e){goodsFleetCache=[];put("goodsVehicleStatus","वाहने मिळाली नाहीत: "+e.message);}}
  function refreshGoodsVehicleChoices(){if(!has("goodsVehicleChoices"))return;const weight=val("goodsWeight"),unit=val("goodsWeightUnit")||"kg";if(!weight){byId("goodsVehicleChoices").innerHTML="";put("goodsVehicleStatus","मालाचे वजन भरा; त्यानुसार क्षमता असलेली वाहने दिसतील.");return;}try{const weightKg=window.GoVehicleGoodsVehicleModel.normalizeCargoWeightKg(weight,unit),eligible=window.GoVehicleGoodsCustomer.getGoodsVehicleChoices(goodsFleetCache,weightKg);if(!eligible.some(v=>String(v.id)===selectedGoodsVehicleId))selectedGoodsVehicleId="";byId("goodsVehicleChoices").innerHTML=window.GoVehicleGoodsCustomer.renderGoodsVehicleChoices(goodsFleetCache,weightKg,selectedGoodsVehicleId);put("goodsVehicleStatus",eligible.length?eligible.length+" योग्य वाहने उपलब्ध. वाहन निवडा.":"या वजनासाठी मंजूर Online वाहन उपलब्ध नाही.");byId("goodsVehicleChoices").querySelectorAll("[data-goods-vehicle-id]").forEach(button=>button.onclick=()=>{selectedGoodsVehicleId=button.dataset.goodsVehicleId;const vehicle=goodsFleetCache.find(v=>String(v.id)===selectedGoodsVehicleId);if(vehicle){byId("vehicle").value=vehicle.vehicleType;routeInfo=null;put("routeSummary","वाहन निवडले. आता मार्ग व अंदाजे भाडे तपासा.");}refreshGoodsVehicleChoices();});}catch(e){byId("goodsVehicleChoices").innerHTML="";put("goodsVehicleStatus",e.message);}}

 if(has("book"))byId("book").onclick=async()=>{
  const button=byId("book");if(button.disabled)return;
  if(!need()||!user){status("bookingStatus","बुकिंगसाठी आधी ग्राहक खाते Login करा.");return;}
  let booking;try{booking=window.GoVehicleBookingModel.buildBookingPayload(currentBookingInput());if(booking.serviceType==="goods")Object.assign(booking,window.GoVehicleGoodsCustomer.buildCustomerGoodsBookingFields(goodsFleetCache,selectedGoodsVehicleId,{category:val("goodsCategory"),weight:val("goodsWeight"),unit:val("goodsWeightUnit")||"kg",dimensions:val("goodsDimensions"),loadingHelp:has("loadingHelp")&&byId("loadingHelp").checked,unloadingHelp:has("unloadingHelp")&&byId("unloadingHelp").checked}));}catch(e){status("bookingStatus",e.message);return;}
  if(!routeInfo||!Number.isFinite(routeInfo.estimatedFare)){status("bookingStatus","बुकिंगपूर्वी मार्ग व अंदाजे भाडे तपासा.");return;}
  if(!workerMode()){status("bookingStatus","सुरक्षित Server Route Verification आणि Worker Checkout अद्याप सक्रिय नाही. कृपया नंतर प्रयत्न करा; या टप्प्यावर पेमेंट घेतले जाणार नाही.");return;}
  button.disabled=true;button.textContent="बुकिंग तपासत आहे…";
  if(workerMode()){
   try{
    const api=getWorkerApi(),profileResult=await api.getProfile();let profile=profileResult.profile||{};
    const profilePatch={};
    const customerName=profile.name||user.displayName||"";
    const customerPhone=profile.phone||"";
    if(customerName&&customerName!==profile.name)profilePatch.name=customerName;
    if(customerPhone&&customerPhone!==profile.phone)profilePatch.phone=customerPhone;
    if(Object.keys(profilePatch).length){const updated=await api.updateProfile(profilePatch);profile=updated.profile||profile;}
    const workerBooking={...booking,returnAt:booking.returnAt?booking.returnAt.toISOString():null};
    if(workerBooking.serviceType==="goods"){
      workerBooking.goodsVehicleId=booking.goodsVehicleId||selectedGoodsVehicleId;
      workerBooking.goodsDetails={...booking.goodsDetails,weightKg:Number(booking.goodsDetails.weightKg)};
    }
    const prepared=await window.GoVehicleWorkerCheckout.prepareWorkerCheckout({api,booking:workerBooking,routeInfo});
    status("bookingStatus","सर्व्हरने मार्ग "+prepared.route.distanceKm+" km पडताळला. अचूक भाडे ₹"+(prepared.order.amount/100)+" · सुरक्षित पेमेंट विंडो उघडत आहे…");
    loadCustomer();
    if(typeof window.Razorpay!=="function")throw new Error("पेमेंट Checkout script उपलब्ध नाही. पेज पुन्हा उघडा.");
    const checkout=new window.Razorpay({
      key:prepared.order.keyId,amount:prepared.order.amount,currency:prepared.order.currency,
      name:"GoVehicle",description:"Verified booking payment",order_id:prepared.order.orderId,
      prefill:{name:profile.name||user.displayName||"",email:profile.email||user.email||"",contact:profile.phone||""},
      theme:{color:"#101c3a"},
      handler:async payment=>{
       try{
        const verified=await api.verifyPayment({bookingId:prepared.bookingId,razorpay_order_id:payment.razorpay_order_id,razorpay_payment_id:payment.razorpay_payment_id,razorpay_signature:payment.razorpay_signature});
        if(!verified.verified)throw new Error("पेमेंट पडताळणी पूर्ण झाली नाही.");
        status("bookingStatus","पेमेंट यशस्वी व सर्व्हरकडून पडताळले गेले! बुकिंग क्रमांक: "+prepared.bookingId);
        loadCustomer();
       }catch(error){status("bookingStatus","पेमेंट झाले असू शकते; पडताळणी पूर्ण झाली नाही. पुन्हा पेमेंट करू नका. Admin शी संपर्क करा. "+error.message);}
      }
    });
    checkout.on("payment.failed",failure=>status("bookingStatus","पेमेंट पूर्ण झाले नाही. बुकिंग प्रलंबित आहे. "+(failure.error?.description||"पुन्हा प्रयत्न करा.")));
    checkout.open();
   }catch(error){status("bookingStatus","सुरक्षित Checkout सुरू झाले नाही. पेमेंट ऑर्डर तयार करण्यापूर्वी मार्ग पडताळणी आवश्यक आहे. "+error.message);}
   finally{button.disabled=false;button.textContent="बुकिंग विनंती पाठवा";}
   return;
  }
  try{
   const existing=await db.collection("bookings").where("customerId","==",user.uid).where("status","==","pending").get();
   const duplicate=existing.docs.some(d=>{const x=d.data(),sameSchedule=booking.scheduleAt?!!x.scheduleAt&&((x.scheduleAt.toDate?x.scheduleAt.toDate():new Date(x.scheduleAt)).getTime()===booking.scheduleAt.getTime()):!x.scheduleAt,sameReturn=booking.returnAt?!!x.returnAt&&((x.returnAt.toDate?x.returnAt.toDate():new Date(x.returnAt)).toDateString()===booking.returnAt.toDateString()):!x.returnAt;return x.pickup===booking.pickup&&x.drop===booking.drop&&x.service===booking.service&&x.date===booking.date&&x.time===booking.time&&x.vehicle===booking.vehicle&&(x.tripType||"local")===booking.tripType&&(x.bookingMode||"now")===booking.bookingMode&&(x.tripPlan||"one_way")===booking.tripPlan&&sameSchedule&&sameReturn&&JSON.stringify(x.stops||[])===JSON.stringify(booking.stops||[])&&JSON.stringify(x.goodsDetails||null)===JSON.stringify(booking.goodsDetails||null)&&(x.goodsVehicleId||null)===(booking.goodsVehicleId||null);});
   if(duplicate){status("bookingStatus","याच तपशीलांची प्रलंबित बुकिंग आधीच आहे. पुन्हा बुकिंग पाठवलेली नाही.");return;}
   button.textContent="बुकिंग पाठवत आहे…";
   const customerProfileSnap=await db.collection("users").doc(user.uid).get();const customerProfileData=customerProfileSnap.exists?customerProfileSnap.data():{};const saveData={...booking,customerId:user.uid,customerEmail:user.email,customerName:customerProfileData.name||user.displayName||"",customerPhone:customerProfileData.phone||"",pickupCoords:routeInfo?.pickupCoords||null,dropCoords:routeInfo?.dropCoords||null,distanceKm:routeInfo?.distanceKm||null,estimatedDurationMin:routeInfo?.durationMin||null,estimatedFare:routeInfo?.estimatedFare??null,fareQuote:routeInfo?.fareQuote||null,fareSettingsVersion:routeInfo?.fareQuote?.settingsVersion||null,paymentRequired:true,paymentStatus:"unpaid",status:"pending",assignedDriverId:null,createdAt:firebase.firestore.FieldValue.serverTimestamp()};
   saveData.scheduleAt=booking.scheduleAt?firebase.firestore.Timestamp.fromDate(booking.scheduleAt):null;
   saveData.returnAt=booking.returnAt?firebase.firestore.Timestamp.fromDate(booking.returnAt):null;
   const bookingRef=await db.collection("bookings").add(saveData);
   status("bookingStatus","बुकिंग सेव्ह झाली. सुरक्षित पेमेंट विंडो उघडत आहे…");loadCustomer();
   try{
    if(typeof window.Razorpay!=="function")throw new Error("पेमेंट Checkout script उपलब्ध नाही. पेज पुन्हा उघडा.");
    const idToken=await user.getIdToken();
    const orderResponse=await fetch("/api/payments/create-order",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+idToken},body:JSON.stringify({bookingId:bookingRef.id})});
    const orderData=await orderResponse.json();
    if(!orderResponse.ok)throw new Error(orderData.error||"पेमेंट ऑर्डर तयार झाली नाही.");
    const checkout=new window.Razorpay({key:orderData.keyId,amount:orderData.amount,currency:orderData.currency,name:"GoVehicle",description:"Booking payment",order_id:orderData.orderId,prefill:{name:orderData.customerName,email:orderData.customerEmail,contact:orderData.customerPhone},theme:{color:"#101c3a"},handler:async payment=>{
     try{
      const verifyResponse=await fetch("/api/payments/verify-payment",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+await user.getIdToken()},body:JSON.stringify({bookingId:bookingRef.id,razorpay_order_id:payment.razorpay_order_id,razorpay_payment_id:payment.razorpay_payment_id,razorpay_signature:payment.razorpay_signature})});
      const verifyData=await verifyResponse.json();
      if(!verifyResponse.ok||!verifyData.verified)throw new Error(verifyData.error||"पेमेंट पडताळणी अयशस्वी.");
      status("bookingStatus","पेमेंट यशस्वी व पडताळले गेले! तुमची बुकिंग वाहनमालकांना पाठवली आहे.");loadCustomer();
     }catch(error){status("bookingStatus","पेमेंट झाले असू शकते; मात्र पडताळणी पूर्ण झाली नाही. पुन्हा पेमेंट करू नका. Admin शी संपर्क करा. "+error.message);}
    }});
    checkout.on("payment.failed",failure=>{status("bookingStatus","पेमेंट पूर्ण झाले नाही. बुकिंग प्रलंबित आहे. "+(failure.error?.description||"पुन्हा प्रयत्न करा."));});
    checkout.open();
   }catch(paymentError){status("bookingStatus","बुकिंग सेव्ह झाली; पेमेंट सुरू झाले नाही. या बुकिंगसाठी Driver स्वीकार करू शकणार नाही. "+paymentError.message);}

  }catch(e){status("bookingStatus","बुकिंग सेव्ह झाली नाही: "+e.message);}
  finally{button.disabled=false;button.textContent="बुकिंग विनंती पाठवा";}
 };
   function renderCustomerStartRequest(bookingId,booking){
   const helper=window.GoVehicleTripStartConfirmation;
   if(booking.status==="started")return '<p class="status" aria-live="polite">प्रवास सुरू झाला आहे.</p>';
   if(!helper)return "";
   const state=helper.getTripStartViewState(booking,user.uid,"customer");
   if(state==="customer-pending")return '<section class="notice" aria-live="polite"><strong>Driver ने Trip Start करण्याची विनंती केली आहे.</strong><p>तुम्ही मंजुरी दिल्यानंतरच Driver Trip सुरू करू शकेल.</p><div class="toolbar"><button class="btn" data-start-decision="confirmed" data-booking-id="'+esc(bookingId)+'" data-request-id="'+esc(booking.startRequestId)+'">Trip Start ला मंजुरी द्या</button><button class="btn secondary" data-start-decision="declined" data-booking-id="'+esc(bookingId)+'" data-request-id="'+esc(booking.startRequestId)+'">आत्ता नको</button></div></section>';
   if(state==="driver-waiting"&&booking.customerStartDecision==="confirmed")return '<p class="status" aria-live="polite">तुम्ही मंजुरी दिली आहे. Driver ने Start Trip दाबल्यानंतरच प्रवास सुरू होईल.</p>';
   if(state==="declined")return '<p class="status" aria-live="polite">तुम्ही Trip Start विनंती नाकारली आहे.</p>';
   return "";
  }
async function loadCustomer(){
 if(!db||!user)return;
 if(workerMode()){
  try{
   const result=await getWorkerApi().getMyBookings(),rows=Array.isArray(result.bookings)?result.bookings:[];
   const sorted=rows.slice().sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
   const markup=sorted.length?sorted.map(x=>'<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+(x.serviceType==="goods"?"मालवाहतूक":"प्रवासी राईड")+' · '+esc(x.vehicle||"")+'</p><p>'+esc(x.date||"")+' '+esc(x.time||"")+'</p>'+(Number.isFinite(Number(x.estimatedFare))?'<p><strong>अंदाजे भाडे: ₹'+esc(x.estimatedFare)+'</strong></p>':'')+(x.distanceKm?'<p>पडताळलेले अंतर: '+esc(x.distanceKm)+' km</p>':'')+'<span class="tag">'+esc(x.paymentStatus||"unpaid")+' · '+esc(x.status||"pending")+'</span></div>').join(""):"अजून बुकिंग नाही.";
   if(has("myBookings"))byId("myBookings").innerHTML=markup;
   if(has("homeBookings"))byId("homeBookings").innerHTML=sorted.length?sorted.slice(0,2).map(x=>'<div class="item"><b>'+esc(x.pickup)+' → '+esc(x.drop)+'</b><p>'+esc(x.serviceType||x.service)+' · '+esc(x.vehicle)+' · '+esc(x.status)+'</p></div>').join(""):"अजून बुकिंग नाही.";
  }catch(e){status("bookingStatus","Worker बुकिंग वाचता आली नाही: "+e.message);}
  return;
 }
 if(customerUnsub){customerUnsub();customerUnsub=null;}customerUnsub=db.collection("bookings").where("customerId","==",user.uid).onSnapshot(snap=>{const box=byId("myBookings"),recent=snap.docs.slice().sort((a,b)=>(b.data().createdAt?.seconds||0)-(a.data().createdAt?.seconds||0));const markup=snap.empty?"अजून बुकिंग नाही.":recent.map(d=>{const x=d.data(),meta=window.GoVehicleBookingModel.getBookingDisplayDetails(x),serviceLabel=meta.serviceType==="goods"?"मालवाहतूक":"प्रवासी राईड",tripLabel=meta.tripType==="outstation"?"Outstation":"Local",scheduleLabel=meta.bookingMode==="scheduled"?"Scheduled: "+fmt(x.scheduleAt):"Book Now";return '<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+(x.bookingPurpose==="return_ride"?"↩️ परतीचा प्रवास · ":"")+serviceLabel+" · "+tripLabel+" · "+esc(x.vehicle||"")+'</p><p>'+esc(x.date||"")+' '+esc(x.time||"")+' · '+esc(scheduleLabel)+'</p>'+(meta.tripPlan==="round_trip"?"<p>परतीची तारीख: "+esc(fmt(x.returnAt))+"</p>":"")+(meta.stops.length?"<p>मधली ठिकाणे: "+esc(meta.stops.join(" → "))+"</p>":"")+(meta.serviceType==="goods"&&x.goodsDetails?"<p>माल: "+esc(x.goodsDetails.category)+" · "+esc(x.goodsDetails.weight)+"</p>":"")+(Number.isFinite(Number(x.estimatedFare))?'<p><strong>अंदाजे भाडे: ₹'+esc(x.estimatedFare)+'</strong></p>':'')+'<span class="tag">'+esc(x.status)+'</span>'+renderCustomerStartRequest(d.id,x)+renderShareButton(d.id,"booking-confirmation","बुकिंग माहिती शेअर करा")+(x.status==="started"||x.status==="completed"?renderShareButton(d.id,"trip-status","प्रवास स्थिती शेअर करा"):"")+(x.distanceKm?'<p>अंतर '+esc(x.distanceKm)+' km</p>':'')+'</div>'}).join("");if(box){box.innerHTML=markup;box.querySelectorAll("[data-start-decision]").forEach(button=>button.onclick=()=>{button.disabled=true;respondTripStart(button.dataset.bookingId,button.dataset.startDecision,button.dataset.requestId);});box.querySelectorAll("[data-share-event]").forEach(button=>button.onclick=()=>{const item=recent.find(row=>row.id===button.dataset.shareBookingId);if(item)openShareEditor(button.dataset.shareEvent,item.data(),"परिचित");});}if(has("homeBookings"))byId("homeBookings").innerHTML=snap.empty?"अजून बुकिंग नाही.":recent.slice(0,2).map(d=>'<div class="item"><b>'+esc(d.data().pickup)+' → '+esc(d.data().drop)+'</b><p>'+esc(d.data().service)+' · '+esc(d.data().vehicle)+' · '+esc(d.data().status)+'</p></div>').join("");renderCustomerLive(recent);},e=>status("bookingStatus","बुकिंग वाचता आली नाही: "+e.message));}
 function clearCustomerRoute(){trackingRouteRequest++;trackingRouteOrigin=null;trackingRouteUpdatedAt=0;if(trackingMap){if(trackingRouteLine)trackingMap.removeLayer(trackingRouteLine);if(trackingDestinationMarker)trackingMap.removeLayer(trackingDestinationMarker);}trackingRouteLine=null;trackingDestinationMarker=null;put("liveTrackingDetails","");}
 async function refreshCustomerRoute(bookingId,loc,destination){
  if(!window.GoVehicleLiveTracking||!destination||!Number.isFinite(Number(destination.lat))||!Number.isFinite(Number(destination.lon)))return;
  const current={lat:Number(loc.lat),lng:Number(loc.lng)},now=Date.now();
  if(!window.GoVehicleLiveTracking.shouldRefreshRoute(trackingRouteOrigin,current,trackingRouteUpdatedAt,now))return;
  trackingRouteOrigin=current;trackingRouteUpdatedAt=now;const request=++trackingRouteRequest;
  try{
   const url="https://router.project-osrm.org/route/v1/driving/"+current.lng+","+current.lat+";"+Number(destination.lon)+","+Number(destination.lat)+"?overview=full&geometries=geojson&steps=false";
   const response=await fetch(url);if(!response.ok)throw new Error("मार्ग सेवा उपलब्ध नाही.");
   const result=await response.json();if(request!==trackingRouteRequest)return;
   if(!result.routes||!result.routes.length)throw new Error("Destination पर्यंत मार्ग सापडला नाही.");
   const route=result.routes[0],km=route.distance/1000,mins=Math.max(1,Math.round(route.duration/60));
   if(!trackingMap||!window.L)return;
   if(trackingRouteLine)trackingMap.removeLayer(trackingRouteLine);
   trackingRouteLine=L.geoJSON(route.geometry,{style:{color:"#0b67d1",weight:6,opacity:.85}}).addTo(trackingMap);
   if(trackingDestinationMarker)trackingDestinationMarker.setLatLng([Number(destination.lat),Number(destination.lon)]);
   else trackingDestinationMarker=L.marker([Number(destination.lat),Number(destination.lon)]).addTo(trackingMap).bindPopup("Destination");
   trackingMap.fitBounds(trackingRouteLine.getBounds(),{padding:[28,28],maxZoom:15});
   put("liveTrackingDetails","उरलेले अंतर: "+window.GoVehicleLiveTracking.formatDistance(km)+" · अंदाजे वेळ: "+window.GoVehicleLiveTracking.formatEta(mins)+" (वाहतुकीनुसार बदलू शकते)");
  }catch(error){if(request===trackingRouteRequest)put("liveTrackingDetails","मार्ग/ETA सध्या मिळत नाही. GPS Live सुरू आहे; पुन्हा प्रयत्न होईल.");}
 }
 function renderCustomerLive(docs){if(!has("liveTrackingMap"))return;const active=docs.find(d=>d.data().status==="started"&&d.data().driverLocation);if(!active){put("liveTrackingStatus","ड्रायव्हरने Trip सुरू केल्यानंतर GPS Location येथे दिसेल.");put("liveTrackingDetails","");if(trackingMap&&trackingMarker){trackingMap.removeLayer(trackingMarker);trackingMarker=null;}clearCustomerRoute();return;}const data=active.data(),loc=data.driverLocation;if(!Number.isFinite(Number(loc.lat))||!Number.isFinite(Number(loc.lng))){put("liveTrackingStatus","ड्रायव्हरचे GPS Location वैध नाही.");return;}put("liveTrackingStatus","Live · ड्रायव्हरचे लोकेशन अपडेट: "+fmt(data.driverLocationUpdatedAt));if(window.L){if(!trackingMap){trackingMap=L.map("liveTrackingMap").setView([loc.lat,loc.lng],14);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(trackingMap);}if(trackingMarker)trackingMarker.setLatLng([loc.lat,loc.lng]);else trackingMarker=L.marker([loc.lat,loc.lng]).addTo(trackingMap).bindPopup("ड्रायव्हरचे सध्याचे लोकेशन");setTimeout(()=>trackingMap.invalidateSize(),100);if(data.dropCoords)refreshCustomerRoute(active.id,loc,data.dropCoords);else put("liveTrackingDetails","Destination चे नकाशा coordinates उपलब्ध नाहीत; पुढील बुकिंगमध्ये मार्ग व ETA दिसेल.");}}

 // Customer profile: customers may update only their own name and phone fields (Firestore rules enforce this).
 if(has("saveCustomerProfile"))byId("saveCustomerProfile").onclick=async()=>{if(!need()||!user){status("customerProfileStatus","आधी Google Login करा.");return;}const name=val("customerName"),phone=val("customerPhone");if(!name){status("customerProfileStatus","पूर्ण नाव भरा.");return;}if(phone&&!/^[0-9]{10}$/.test(phone)){status("customerProfileStatus","मोबाईल नंबर 10 अंकी असावा.");return;}try{if(workerMode()){const result=await getWorkerApi().updateProfile({name,phone}),profile=result.profile||{};status("customerProfileStatus","Profile Worker API वर यशस्वीरित्या सेव्ह झाले.");put("customerProfile",(profile.name||name)+" · "+(user.email||"")+" · "+(profile.phone||phone||"मोबाईल नंबर जोडलेला नाही"));}else{await db.collection("users").doc(user.uid).update({name,phone,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});status("customerProfileStatus","Profile यशस्वीरित्या सेव्ह झाले.");put("customerProfile",name+" · "+(user.email||"")+" · "+(phone||"मोबाईल नंबर जोडलेला नाही"));}}catch(e){status("customerProfileStatus","Profile सेव्ह झाले नाही: "+e.message);}};
 // Driver / owner app
 if(has("saveVehicle"))byId("saveVehicle").onclick=async()=>{if(!need()||!user){status("vehicleStatus","आधी Google Login करा.");return;}if(workerMode()){try{const api=getWorkerApi(),p=(await api.getProfile()).profile||{},payload={name:val("name"),phone:val("phone"),registration:val("registration").toUpperCase(),vehicleType:val("vehicleType"),capacity:val("capacity")};if(p.driverApproved===true){await api.updateProfile(payload);status("vehicleStatus","वाहन तपशील Worker API वर अपडेट झाले.");}else{const a=await api.getDriverApplication();if(a.application?.status==="pending"){put("driverApplicationStatus","तुमचा Driver अर्ज आधीच प्रलंबित आहे.");status("vehicleStatus","अर्ज Admin तपासणीमध्ये आहे.");return;}await api.applyAsDriver(payload);put("driverApplicationStatus","Driver अर्ज प्राप्त झाला. Admin मंजुरीनंतरच बुकिंग स्वीकारता येतील.");status("vehicleStatus","Driver अर्ज यशस्वीरित्या पाठवला.");}await loadDriver();}catch(error){status("vehicleStatus","Driver अर्ज/वाहन अपडेट झाले नाही: "+error.message);}return;}if(!val("name")||!/^[0-9]{10}$/.test(val("phone"))||!val("registration")){status("vehicleStatus","नाव, 10 अंकी मोबाईल आणि वाहन क्रमांक आवश्यक.");return;}try{const userRef=db.collection("users").doc(user.uid),profile=await userRef.get(),profileData=profile.exists?profile.data():{};const vehicleData={name:val("name").trim(),phone:val("phone"),registration:val("registration").trim().toUpperCase(),vehicleType:val("vehicleType"),capacity:val("capacity").trim(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()};if(profileData.role==="driver"&&profileData.driverApproved===true){await userRef.update(vehicleData);status("vehicleStatus","वाहन तपशील यशस्वीरित्या अपडेट झाले. Driver मंजुरी कायम आहे.");put("driverApplicationStatus","तुमचे Driver खाते मंजूर आहे.");return;}if(!profile.exists||!(profileData.role==="customer"||(profileData.role==="driver"&&profileData.driverApproved!==true)))throw new Error("हे खाते नवीन Driver अर्जासाठी पात्र नाही.");const apps=await db.collection("driverApplications").where("ownerUid","==",user.uid).get();if(apps.docs.some(d=>d.data().status==="pending")){put("driverApplicationStatus","तुमचा अर्ज आधीच तपासणीसाठी प्रलंबित आहे.");status("vehicleStatus","अर्ज आधीच प्रलंबित आहे.");return;}await db.collection("driverApplications").add({ownerUid:user.uid,applicantEmail:user.email,...vehicleData,status:"pending",createdAt:firebase.firestore.FieldValue.serverTimestamp()});put("driverApplicationStatus","तुमचा अर्ज प्राप्त झाला आहे. Admin मंजुरी मिळेपर्यंत बुकिंग स्वीकारता येणार नाही.");status("vehicleStatus","Driver अर्ज यशस्वीरित्या पाठवला.");}catch(e){status("vehicleStatus","वाहन तपशील सेव्ह झाले नाहीत: "+e.message);}};
 async function online(flag){if(!need()||!user){status("authStatus","आधी Google Login करा.");return;}try{if(workerMode()){await getWorkerApi().setDriverAvailability(flag);if(!flag)stopDriverLocation();status("authStatus",flag?"तुम्ही Online आहात.":"तुम्ही Offline आहात.");await loadDriver();return;}const ref=db.collection("users").doc(user.uid),snap=await ref.get();if(!snap.exists||snap.data().role!=="driver"||snap.data().driverApproved!==true)throw new Error("Admin मंजुरी मिळाल्यानंतरच Online होता येईल.");await ref.update({isOnline:flag,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});if(!flag)stopDriverLocation();status("authStatus",flag?"तुम्ही Online आहात. ट्रिप सुरू केल्यावर GPS शेअर होईल.":"तुम्ही Offline आहात.");loadDriver();}catch(e){status("authStatus",e.message);}}
 function stopDriverLocation(message="Live Location बंद."){if(driverWatchId!==null&&navigator.geolocation){navigator.geolocation.clearWatch(driverWatchId);driverWatchId=null;}put("driverLocationStatus",message);}
 function startDriverLocation(){if(workerMode()){if(!navigator.geolocation){put("driverLocationStatus","या डिव्हाइसवर GPS उपलब्ध नाही.");return;}if(driverWatchId!==null)return;put("driverLocationStatus","सुरू असलेल्या ट्रिपसाठी GPS परवानगीची वाट पाहत आहे…");driverWatchId=navigator.geolocation.watchPosition(async p=>{try{const assigned=await getWorkerApi().getAssignedBookings(),active=(assigned.bookings||[]).filter(b=>b.status==="started");if(!active.length){stopDriverLocation("सध्या सुरू असलेली ट्रिप नाही · GPS बंद.");return;}await Promise.all(active.map(b=>getWorkerApi().updateDriverLocation({bookingId:b.id,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyM:Math.round(p.coords.accuracy)})));put("driverLocationStatus","Worker API वर Live Location शेअर होत आहे.");}catch(error){put("driverLocationStatus","GPS अपडेट झाले नाही: "+error.message);}},()=>{driverWatchId=null;put("driverLocationStatus","GPS परवानगी/सिग्नल उपलब्ध नाही.");},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});return;}if(!navigator.geolocation){put("driverLocationStatus","या डिव्हाइसवर GPS उपलब्ध नाही.");return;}if(driverWatchId!==null)return;put("driverLocationStatus","Trip सुरू झाली आहे · GPS परवानगीची वाट पाहत आहे…");driverWatchId=navigator.geolocation.watchPosition(async p=>{const loc={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:Math.round(p.coords.accuracy)};try{const active=await db.collection("bookings").where("assignedDriverId","==",user.uid).get();const started=active.docs.filter(d=>d.data().status==="started");if(!started.length){stopDriverLocation("सध्या सुरू असलेली ट्रिप नाही · GPS बंद.");return;}await Promise.all(started.map(d=>d.ref.update({driverLocation:loc,driverLocationUpdatedAt:firebase.firestore.FieldValue.serverTimestamp()})));put("driverLocationStatus","Live Location शेअर होत आहे · Accuracy "+loc.accuracy+" m");}catch(e){put("driverLocationStatus","लोकेशन सेव्ह झाले नाही: "+e.message);}},e=>{driverWatchId=null;put("driverLocationStatus","GPS Error: "+e.message);},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});}
 if(has("setOnline"))byId("setOnline").onclick=()=>online(true);if(has("setOffline"))byId("setOffline").onclick=()=>online(false);
   function renderDriverTripCard(doc){
   const x=doc.data(),helper=window.GoVehicleTripStartConfirmation;
   let action='<p class="muted">ट्रिप पूर्ण झाली.</p>';
   if(x.status==="accepted"&&helper){
    const state=helper.getTripStartViewState(x,user.uid,"driver");
    if(state==="driver-can-request"||state==="declined")action='<button class="btn secondary" data-request-start="'+esc(doc.id)+'">'+(state==="declined"?"ग्राहकाकडे पुन्हा मंजुरी मागा":"ग्राहकाकडे Trip Start मंजुरी मागा")+'</button>';
    else if(state==="driver-waiting")action='<p class="status" aria-live="polite">ग्राहकाच्या मंजुरीची प्रतीक्षा आहे. ग्राहकाने उत्तर दिल्यावर येथे अपडेट होईल.</p>';
    else if(state==="driver-can-start")action='<button class="btn" data-trip="'+esc(doc.id)+'" data-status="started" data-request-id="'+esc(x.startRequestId)+'">ग्राहकाने मंजुरी दिली · Trip सुरू करा</button>';
    else action='<p class="status" aria-live="polite">Trip Start साठी वैध ग्राहक मंजुरी उपलब्ध नाही.</p>';
   }else if(x.status==="started")action='<button class="btn secondary" data-trip="'+esc(doc.id)+'" data-status="completed">Trip पूर्ण करा</button>';
   return '<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+esc(x.customerEmail||"ग्राहक")+'</p><span class="tag">'+esc(x.status)+'</span>'+action+'<div class="toolbar">'+renderShareButton(doc.id,"driver-details","Driver तपशील शेअर करा")+renderShareButton(doc.id,"trip-status","प्रवास स्थिती शेअर करा")+'</div></div>';
  }
function watchDriverTrips(){
  if(driverTripsUnsub){driverTripsUnsub();driverTripsUnsub=null;}
  if(!db||!user)return;
  driverTripsUnsub=db.collection("bookings").where("assignedDriverId","==",user.uid).onSnapshot(snap=>{
   put("myTripCount",snap.size);
   if(has("myTrips"))byId("myTrips").innerHTML=snap.empty?"अजून ट्रिप नाही.":snap.docs.map(renderDriverTripCard).join("");
   document.querySelectorAll("[data-request-start]").forEach(b=>b.onclick=()=>{b.disabled=true;requestTripStart(b.dataset.requestStart);});
   document.querySelectorAll("[data-trip]").forEach(b=>b.onclick=()=>{b.disabled=true;updateTrip(b.dataset.trip,b.dataset.status,b.dataset.requestId);});document.querySelectorAll("[data-share-event]").forEach(b=>b.onclick=()=>{const item=snap.docs.find(row=>row.id===b.dataset.shareBookingId);if(item)openShareEditor(b.dataset.shareEvent,{...item.data(),driverName:driverProfileCache.name,driverPhone:driverProfileCache.phone,registration:driverProfileCache.registration,vehicle:driverProfileCache.vehicleType||item.data().vehicle},"ग्राहक");});
   if(snap.docs.some(d=>d.data().status==="started"))startDriverLocation();
   else if(driverWatchId!==null)stopDriverLocation("सध्या सुरू असलेली ट्रिप नाही · GPS बंद.");
  },e=>status("authStatus","तुमच्या ट्रिप अपडेट मिळत नाहीत: "+e.message));
}
async function loadDriverFromWorker(){
 const api=getWorkerApi(),pr=await api.getProfile(),p=pr.profile||{},ar=await api.getDriverApplication(),application=ar.application||null;driverProfileCache=p;
 if(has("saveVehicle")){const v=window.GoVehicleDriverApplication.getVehicleFormValues(p,application);["name","phone","registration","capacity"].forEach(id=>{if(byId(id))byId(id).value=v[id];});if(byId("vehicleType")&&v.vehicleType)byId("vehicleType").value=v.vehicleType;}
 if(!(p.driverApproved===true||ar.driverApproved===true)){const state=application?.status||"not_applied";put("driverApplicationStatus",state==="pending"?"Driver अर्ज प्रलंबित आहे. Admin मंजुरीनंतर बुकिंग सुरू होईल.":state==="rejected"?"Driver अर्ज नाकारला आहे. कारण: "+(application.rejectionReason||"Admin शी संपर्क साधा."):"वाहन तपशील भरून Driver अर्ज पाठवा.");["setOnline","setOffline"].forEach(id=>{if(has(id))byId(id).disabled=true;});put("availableCount","0");put("myTripCount","0");put("availableBookings","Admin मंजुरी मिळेपर्यंत बुकिंग उपलब्ध नाही.");put("myTrips","मंजुरीनंतर तुमच्या ट्रिप येथे दिसतील.");return;}
 put("driverApplicationStatus","तुमचे Driver खाते मंजूर आहे.");["setOnline","setOffline"].forEach(id=>{if(has(id))byId(id).disabled=false;});
 const online=p.isOnline===true,[av,mr]=await Promise.all([online?api.getAvailableBookings():Promise.resolve({bookings:[]}),api.getAssignedBookings()]),available=av.bookings||[],mine=mr.bookings||[];
 put("availableCount",available.length);put("myTripCount",mine.length);put("driverSmartSuggestions",online?available.length+" बुकिंग उपलब्ध आहेत.":"बुकिंग पाहण्यासाठी आधी Online व्हा.");
 byId("availableBookings").innerHTML=!online?"बुकिंग पाहण्यासाठी आधी Online व्हा.":available.length?available.map(x=>'<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+esc(x.serviceType||"ride")+' · '+esc(x.vehicle||"")+' · '+esc(x.date||"")+' '+esc(x.time||"")+'</p><button class="btn" data-accept="'+esc(x.id)+'">बुकिंग स्वीकारा</button></div>').join(""):"सध्या नवीन बुकिंग नाही.";
 byId("myTrips").innerHTML=mine.length?mine.map(x=>renderDriverTripCard({id:x.id,data:()=>x})).join(""):"अजून ट्रिप नाही.";
 document.querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>accept(b.dataset.accept));document.querySelectorAll("[data-request-start]").forEach(b=>b.onclick=()=>requestTripStart(b.dataset.requestStart));document.querySelectorAll("[data-trip]").forEach(b=>b.onclick=()=>updateTrip(b.dataset.trip,b.dataset.status,b.dataset.requestId));
 if(mine.some(x=>x.status==="started"))startDriverLocation();else if(driverWatchId!==null)stopDriverLocation("सध्या सुरू असलेली ट्रिप नाही · GPS बंद.");
}
async function loadDriver(){if(!db||!user)return;try{if(workerMode()){await loadDriverFromWorker();return;}const profile=await db.collection("users").doc(user.uid).get(),p=profile.exists?profile.data():{};driverProfileCache=p;const apps=await db.collection("driverApplications").where("ownerUid","==",user.uid).get(),latest=apps.docs.sort((a,b)=>(b.data().createdAt?.seconds||0)-(a.data().createdAt?.seconds||0))[0],access=window.GoVehicleDriverApplication.getDriverAccessState(p,latest?latest.data():null);if(has("saveVehicle")){const vehicle=window.GoVehicleDriverApplication.getVehicleFormValues(p,latest?latest.data():null);["name","phone","registration","capacity"].forEach(id=>{if(byId(id))byId(id).value=vehicle[id];});if(byId("vehicleType")&&vehicle.vehicleType){byId("vehicleType").value=vehicle.vehicleType;}}if(!access.approved){const messages={pending:"Driver अर्ज प्रलंबित आहे. Admin मंजुरीनंतर बुकिंग सुरू होईल.",rejected:"Driver अर्ज नाकारला आहे."+(latest&&latest.data().rejectionReason?" कारण: "+latest.data().rejectionReason:" Admin शी संपर्क साधा."),not_applied:"वाहन तपशील भरून Driver अर्ज पाठवा."};put("driverApplicationStatus",messages[access.status]||"Admin मंजुरी आवश्यक आहे.");["setOnline","setOffline"].forEach(id=>{if(has(id))byId(id).disabled=true;});put("availableCount","0");put("myTripCount","0");if(has("availableBookings"))byId("availableBookings").textContent="Admin मंजुरी मिळेपर्यंत बुकिंग उपलब्ध नाही.";if(has("myTrips"))byId("myTrips").textContent="मंजुरीनंतर तुमच्या ट्रिप येथे दिसतील.";return;}put("driverApplicationStatus","तुमचे Driver खाते मंजूर आहे.");["setOnline","setOffline"].forEach(id=>{if(has(id))byId(id).disabled=false;});const isOnline=p.isOnline===true;const [pending,mine]=await Promise.all([isOnline?db.collection("bookings").where("status","==","pending").get():Promise.resolve({docs:[],size:0,empty:true}),db.collection("bookings").where("assignedDriverId","==",user.uid).get()]);put("availableCount",pending.size);put("myTripCount",mine.size);const smartBox=byId("driverSmartSuggestions");if(smartBox){if(!isOnline)smartBox.textContent=languageText("driverOffline");else if(window.GoVehicleSmartRecommendations){const suggestions=window.GoVehicleSmartRecommendations.rankDriverBookings(pending.docs.map(d=>({id:d.id,...d.data()})),p);smartBox.innerHTML=suggestions.length?suggestions.slice(0,3).map(x=>'<div class="item"><h3>'+esc(x.pickup||"")+' → '+esc(x.drop||"")+'</h3><p>'+esc(x.vehicle||"")+' · '+esc(x.service||"ride")+' · '+esc(x.date||"आत्ताच")+'</p>'+(Number.isFinite(Number(x.estimatedFare))?'<p><strong>अंदाजित भाडे: ₹'+esc(x.estimatedFare)+'</strong></p>':'')+'</div>').join(""):languageText("noMatchingBookings");}}byId("availableBookings").innerHTML=!isOnline?"बुकिंग पाहण्यासाठी आधी Online व्हा.":pending.empty?"सध्या नवीन बुकिंग नाही.":pending.docs.map(d=>{const x=d.data();return '<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+esc(x.service)+' · '+esc(x.vehicle)+' · '+esc(x.date||"")+'</p><button class="btn" data-accept="'+d.id+'">बुकिंग स्वीकारा</button></div>'}).join("");byId("myTrips").innerHTML=mine.empty?"अजून ट्रिप नाही.":mine.docs.map(renderDriverTripCard).join("");watchDriverTrips();if(mine.docs.some(d=>d.data().status==="started"))startDriverLocation();else if(driverWatchId!==null)stopDriverLocation("सध्या सुरू असलेली ट्रिप नाही · GPS बंद.");document.querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>accept(b.dataset.accept));document.querySelectorAll("[data-request-start]").forEach(b=>b.onclick=()=>{b.disabled=true;requestTripStart(b.dataset.requestStart);});document.querySelectorAll("[data-trip]").forEach(b=>b.onclick=()=>{b.disabled=true;updateTrip(b.dataset.trip,b.dataset.status,b.dataset.requestId);});if(isOnline)watchDriverPendingBookings();else stopWatchingDriverPendingBookings();}catch(e){status("authStatus","बुकिंग लोड होत नाही: "+e.message);}}

 function stopWatchingDriverPendingBookings(){if(driverPendingUnsub){driverPendingUnsub();driverPendingUnsub=null;}}
 function watchDriverPendingBookings(){stopWatchingDriverPendingBookings();if(!db||!user)return;driverPendingUnsub=db.collection("bookings").where("status","==","pending").onSnapshot(snap=>{put("availableCount",snap.size);byId("availableBookings").innerHTML=snap.empty?"सध्या नवीन बुकिंग नाही.":snap.docs.map(d=>{const x=d.data(),kind=x.bookingPurpose==="return_ride"?"↩️ परतीच्या प्रवासाची विनंती":"नवीन बुकिंग",when=x.scheduleAt?fmt(x.scheduleAt):(x.date||"")+" "+(x.time||""),fare=Number.isFinite(Number(x.estimatedFare))?" · अंदाजे ₹"+esc(x.estimatedFare):"";return '<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p><strong>'+kind+'</strong> · '+esc(x.service||"ride")+' · '+esc(x.vehicle||"")+'</p><p>'+esc(when)+' · '+esc(x.quantity||"")+' प्रवासी'+fare+'</p><button class="btn" data-accept="'+esc(d.id)+'">बुकिंग स्वीकारा</button></div>'}).join("");document.querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>accept(b.dataset.accept));},e=>status("authStatus","नवीन बुकिंग सूचना मिळत नाहीत: "+e.message));}
 async function accept(id){try{if(workerMode()){await getWorkerApi().acceptBooking(id);status("authStatus","बुकिंग स्वीकारली.");await loadDriver();return;}const ref=db.collection("bookings").doc(id);await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists||snap.data().status!=="pending")throw new Error("ही बुकिंग आधीच स्वीकारली गेली आहे.");tx.update(ref,{status:"accepted",assignedDriverId:user.uid,driverEmail:user.email,acceptedAt:firebase.firestore.FieldValue.serverTimestamp()});});loadDriver();}catch(e){status("authStatus",e.message);}}
 async function requestTripStart(id){
  if(!need()||!user)return;
  try{
   if(workerMode()){await getWorkerApi().requestTripStart(id);status("authStatus","ग्राहकाकडे Trip Start मंजुरीची विनंती पाठवली.");await loadDriver();return;}
   const helper=window.GoVehicleTripStartConfirmation;
   if(!helper)throw new Error("Trip Start सुरक्षा मॉड्यूल लोड झाले नाही.");
   const requestId=helper.createStartRequestId(window.crypto);
   const ref=db.collection("bookings").doc(id);
   await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)throw new Error("बुकिंग सापडली नाही.");
    const booking=snap.data(),view=helper.getTripStartViewState(booking,user.uid,"driver");
    if(view!=="driver-can-request"&&view!=="declined")throw new Error("या ट्रिपसाठी सध्या नवीन Start Request पाठवता येणार नाही.");
    if(booking.status!=="accepted"||booking.assignedDriverId!==user.uid)throw new Error("फक्त नेमलेला Driver ही विनंती पाठवू शकतो.");
    tx.update(ref,{startRequestId:requestId,startRequestAt:firebase.firestore.FieldValue.serverTimestamp(),startRequestBy:user.uid,customerStartDecision:"pending",customerStartRespondedAt:null});
   });
   status("authStatus","ग्राहकाकडे Trip Start मंजुरीची विनंती पाठवली. ग्राहकाच्या उत्तराची प्रतीक्षा करा.");
   loadDriver();
  }catch(e){status("authStatus","Start Request पाठवता आली नाही: "+e.message);}
 }
 async function respondTripStart(id,decision,requestId){
  if(!need()||!user)return;
  if(!["confirmed","declined"].includes(decision))return;
  try{
   if(workerMode()){await getWorkerApi().decideTripStart(id,requestId,decision);status("bookingStatus",decision==="confirmed"?"Trip Start ला मंजुरी दिली.":"Trip Start विनंती नाकारली.");await loadCustomer();return;}
   const ref=db.collection("bookings").doc(id),helper=window.GoVehicleTripStartConfirmation;
   if(!helper)throw new Error("Trip Start सुरक्षा मॉड्यूल लोड झाले नाही.");
   await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)throw new Error("बुकिंग सापडली नाही.");
    if(helper.getTripStartViewState(snap.data(),user.uid,"customer",requestId)!=="customer-pending")throw new Error("ही Trip Start विनंती कालबाह्य झाली आहे.");
    tx.update(ref,{customerStartDecision:decision,customerStartRespondedAt:firebase.firestore.FieldValue.serverTimestamp()});
   });
   status("bookingStatus",decision==="confirmed"?"तुम्ही Trip Start ला मंजुरी दिली. Driver ने Start Trip दाबल्यानंतरच प्रवास सुरू होईल.":"तुम्ही Trip Start विनंती नाकारली.");
   loadCustomer();
  }catch(e){status("bookingStatus","उत्तर सेव्ह झाले नाही: "+e.message);}
 }
 async function updateTrip(id,state,requestId){
  try{
   if(workerMode()){if(state==="started")await getWorkerApi().startTrip(id);else if(state==="completed")await getWorkerApi().completeTrip(id);else throw new Error("ट्रिप स्थिती योग्य नाही.");status("authStatus",state==="started"?"Trip सुरू झाली.":"Trip पूर्ण झाली.");if(state==="started")startDriverLocation();else stopDriverLocation("ट्रिप पूर्ण · Live Location बंद.");await loadDriver();return;}
   const ref=db.collection("bookings").doc(id);
   if(state==="started"){
    const helper=window.GoVehicleTripStartConfirmation;
    if(!helper)throw new Error("Trip Start सुरक्षा मॉड्यूल लोड झाले नाही.");
    await db.runTransaction(async tx=>{
     const snap=await tx.get(ref);
     if(!snap.exists)throw new Error("बुकिंग सापडली नाही.");
     if(helper.getTripStartViewState(snap.data(),user.uid,"driver",requestId)!=="driver-can-start")throw new Error("ग्राहकाची सध्याच्या Trip Start विनंतीला मंजुरी आवश्यक आहे.");
     tx.update(ref,{status:"started",startedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    });
    startDriverLocation();
   }else{
    await ref.update({status:state,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   }
   if(state==="completed"){const active=await db.collection("bookings").where("assignedDriverId","==",user.uid).get();if(!active.docs.some(d=>d.id!==id&&d.data().status==="started"))stopDriverLocation("ट्रिप पूर्ण · Live Location बंद.");}
   loadDriver();
  }catch(e){status("authStatus","ट्रिप अपडेट झाली नाही: "+e.message);}
 }
 // Admin panel: token custom claim required
 async function checkAdmin(){if(!user)return;try{const token=await user.getIdTokenResult(true);adminMode=token.claims.admin===true;if(!adminMode){status("authStatus","या खात्याला Admin अधिकार नाहीत. अधिकृत Admin custom claim आवश्यक.");return;}byId("adminPanel").classList.remove("hidden");status("authStatus","Admin access मंजूर.");loadAdmin();}catch(e){status("authStatus",e.message);}}
 async function reviewDriverApplication(id,decision){if(!adminMode)return;const reason=decision==="rejected"&&window.prompt?window.prompt("अर्ज नाकारण्याचे कारण (ऐच्छिक):")||"":"";try{await db.runTransaction(async tx=>{const appRef=db.collection("driverApplications").doc(id),app=await tx.get(appRef);if(!app.exists||app.data().status!=="pending")throw new Error("हा अर्ज आधीच तपासला आहे.");const userRef=db.collection("users").doc(app.data().ownerUid),profile=await tx.get(userRef);if(!profile.exists)throw new Error("अर्जदाराचे Customer खाते सापडले नाही.");const now=firebase.firestore.FieldValue.serverTimestamp();tx.update(appRef,{status:decision,reviewedBy:user.uid,reviewedAt:now,...(decision==="rejected"&&reason?{rejectionReason:reason}:{})});if(decision==="approved")tx.update(userRef,{role:"driver",driverApproved:true,isOnline:false,name:app.data().name,phone:app.data().phone,registration:app.data().registration,vehicleType:app.data().vehicleType,capacity:app.data().capacity,updatedAt:now});});status("authStatus",decision==="approved"?"Driver अर्ज मंजूर केला.":"Driver अर्ज नाकारला.");loadAdmin();}catch(e){status("authStatus","अर्ज अपडेट झाला नाही: "+e.message);}}
 async function loadFareSettings(){
  if(!adminMode||!has("fareRateEditor"))return;
  try{
   const workerAdmin=getWorkerAdminAdapter();
   let settings,exists=false;
   if(workerAdmin){
    try{const result=await workerAdmin.getFareSettings();settings=result.settings;exists=!!settings;}
    catch(error){if(error.status!==503)throw error;settings=window.GoVehicleFarePricing.createDefaultFareSettings();exists=false;}
   }
   else{const ref=db.collection("fareSettings").doc("default"),snap=await ref.get();settings=snap.exists?snap.data():window.GoVehicleFarePricing.createDefaultFareSettings();exists=snap.exists;}
   const rows=[];
   Object.entries(settings.rates||{}).forEach(([service,vehicles])=>Object.entries(vehicles).forEach(([vehicle,rate])=>{
    rows.push('<div class="item"><h3>'+esc(service==="ride"?"प्रवासी राईड":"मालवाहतूक")+' · '+esc(vehicle)+'</h3><div class="row-fields"><div class="field"><label>Base Fare (₹)</label><input type="number" min="0" step="1" data-fare-service="'+esc(service)+'" data-fare-vehicle="'+esc(vehicle)+'" data-fare-field="baseFare" value="'+esc(rate.baseFare)+'"></div><div class="field"><label>प्रति km (₹)</label><input type="number" min="0" step="0.5" data-fare-service="'+esc(service)+'" data-fare-vehicle="'+esc(vehicle)+'" data-fare-field="perKm" value="'+esc(rate.perKm)+'"></div><div class="field"><label>किमान भाडे (₹)</label><input type="number" min="0" step="1" data-fare-service="'+esc(service)+'" data-fare-vehicle="'+esc(vehicle)+'" data-fare-field="minimumFare" value="'+esc(rate.minimumFare)+'"></div></div></div>');
   }));
   byId("fareRateEditor").innerHTML=rows.join("");
   byId("fareOutstationMultiplier").value=settings.multipliers?.outstation??1.2;byId("fareRoundTripMultiplier").value=settings.multipliers?.roundTrip??2;
   byId("fareScheduledFee").value=settings.fees?.scheduled??0;byId("fareLoadingFee").value=settings.fees?.loading??0;byId("fareUnloadingFee").value=settings.fees?.unloading??0;
   window.GV_CURRENT_FARE_SETTINGS=settings;
   put("fareSettingsStatus",(workerAdmin?"Worker API मधून ":"Firestore मधून ")+(exists?"सध्याचे दर लोड झाले. बदल करून Save करा.":"नमुना दर लोड झाले. आपल्या दरांनुसार बदल करून Save करा."));
  }catch(e){put("fareSettingsStatus","भाडे दर लोड झाले नाहीत: "+e.message);}
 }
 async function saveFareSettings(){
  if(!adminMode)return;
  try{
   const workerAdmin=getWorkerAdminAdapter();
   if(!workerAdmin&&!db)return;
   const current=window.GV_CURRENT_FARE_SETTINGS||window.GoVehicleFarePricing.createDefaultFareSettings(),settings=JSON.parse(JSON.stringify(current));
   document.querySelectorAll("[data-fare-service]").forEach(input=>{const value=Number(input.value),service=input.dataset.fareService,vehicle=input.dataset.fareVehicle,field=input.dataset.fareField;if(!Number.isFinite(value)||value<0)throw new Error("सर्व दर शून्य किंवा त्यापेक्षा जास्त असावेत.");settings.rates[service][vehicle][field]=value;});
   settings.multipliers={outstation:Number(val("fareOutstationMultiplier")),roundTrip:Number(val("fareRoundTripMultiplier"))};
   settings.fees={scheduled:Number(val("fareScheduledFee")),loading:Number(val("fareLoadingFee")),unloading:Number(val("fareUnloadingFee"))};
   if(Object.values(settings.multipliers).some(v=>!Number.isFinite(v)||v<1||v>10)||Object.values(settings.fees).some(v=>!Number.isFinite(v)||v<0||v>500000))throw new Error("गुणक 1 ते 10 आणि शुल्क 0 ते 500000 दरम्यान असावे.");
   if(workerAdmin){const result=await workerAdmin.saveFareSettings(settings);window.GV_CURRENT_FARE_SETTINGS=result.settings;put("fareSettingsStatus","Worker API वर भाडे दर Save झाले. आवृत्ती "+result.settings.version+".");return;}
   settings.version=Number(current.version||0)+1;settings.updatedAt=firebase.firestore.FieldValue.serverTimestamp();settings.updatedBy=user.uid;
   await db.collection("fareSettings").doc("default").set(settings);window.GV_CURRENT_FARE_SETTINGS=settings;
   put("fareSettingsStatus","Firestore वर भाडे दर Save झाले. आवृत्ती "+settings.version+".");
  }catch(e){put("fareSettingsStatus","दर Save झाले नाहीत: "+e.message);}
 }
 if(has("saveFareSettings"))byId("saveFareSettings").onclick=saveFareSettings;
 let adminDetailsMap=null,workerAdminAdapters=null;
 function getWorkerAdminAdapter(){
  const config=window.GV_WORKER_API_CONFIG||{};
  if(config.enabled!==true)return null;
  if(!window.GoVehicleWorkerApi||!window.GoVehiclePortalAdapters)throw new Error("Worker API adapter scripts उपलब्ध नाहीत.");
  if(!workerAdminAdapters){
   const client=window.GoVehicleWorkerApi.createClient({auth,config});
   workerAdminAdapters=window.GoVehiclePortalAdapters.createPortalAdapters(client);
  }
  if(!workerAdminAdapters.isEnabled())throw new Error("Worker API URL योग्यरीत्या कॉन्फिगर केलेला नाही.");
  return workerAdminAdapters.admin;
 }
 function renderAdminBookingCards(bookings){
  if(!has("allBookings"))return;
  byId("allBookings").innerHTML=bookings.length?bookings.map(x=>'<div class="item"><h3>'+esc(x.pickup)+' → '+esc(x.drop)+'</h3><p>'+esc(x.customerEmail||x.customerUid||"ग्राहक")+' · '+esc(x.vehicle)+' · '+esc(x.date||"")+' '+esc(x.time||"")+' · '+esc(fmt(x.createdAt))+'</p><span class="tag">'+esc(x.status)+'</span><div class="toolbar" style="margin-top:10px"><button class="btn secondary" type="button" data-booking-details="'+esc(x.id)+'">View Details</button></div></div>').join(""):"बुकिंग नाही.";
 }
 async function openAdminBookingDetails(bookingId){
  if(!adminMode||!db||!bookingId)return;
  const panel=byId("adminBookingDetails"),content=byId("adminBookingDetailsContent");
  if(!panel||!content)return;
  panel.classList.remove("hidden");content.textContent="बुकिंग तपशील लोड होत आहेत…";
  if(adminDetailsMap){adminDetailsMap.remove();adminDetailsMap=null;}
  try{
   const workerAdmin=getWorkerAdminAdapter();
   let model;
   if(workerAdmin){
    const detail=await workerAdmin.getBookingDetails(bookingId);
    const input=window.GoVehicleAdminBookingDetails.buildWorkerDetailsInput(detail);
    input.booking.createdAtLabel=fmt(input.booking.createdAt);
    input.booking.startRequestAtLabel=fmt(input.booking.startRequestAt);
    input.booking.customerStartRespondedAtLabel=fmt(input.booking.customerStartRespondedAt);
    input.booking.startedAtLabel=fmt(input.booking.startedAt);
    model=window.GoVehicleAdminBookingDetails.buildDetailsModel(input);
   }else{
    const bookingSnap=await db.collection("bookings").doc(bookingId).get();
    if(!bookingSnap.exists)throw new Error("बुकिंग सापडली नाही.");
    const booking=bookingSnap.data();
    const [customerSnap,driverSnap,driverAppsSnap]=await Promise.all([
     booking.customerId?db.collection("users").doc(booking.customerId).get():Promise.resolve(null),
     booking.assignedDriverId?db.collection("users").doc(booking.assignedDriverId).get():Promise.resolve(null),
     booking.assignedDriverId?db.collection("driverApplications").where("ownerUid","==",booking.assignedDriverId).get():Promise.resolve(null)
    ]);
    const customerData=customerSnap&&customerSnap.exists?customerSnap.data():{};
    const driverData=driverSnap&&driverSnap.exists?driverSnap.data():{};
    const driverApplication=driverAppsSnap&&driverAppsSnap.docs.length?driverAppsSnap.docs.map(d=>d.data()).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))[0]:{};
    const customerProfile={...customerData,name:customerData.name||booking.customerName||"",phone:customerData.phone||booking.customerPhone||"",email:customerData.email||booking.customerEmail||""};
    const driverProfile={...driverApplication,...driverData,name:driverData.name||driverApplication.name||"",phone:driverData.phone||driverApplication.phone||"",email:driverData.email||driverApplication.applicantEmail||booking.driverEmail||""};
    booking.createdAtLabel=fmt(booking.createdAt);
    booking.driverLocationUpdatedAtLabel=fmt(booking.driverLocationUpdatedAt);
    booking.startRequestAtLabel=fmt(booking.startRequestAt);
    booking.customerStartRespondedAtLabel=fmt(booking.customerStartRespondedAt);
    booking.startedAtLabel=fmt(booking.startedAt);
    model=window.GoVehicleAdminBookingDetails.buildDetailsModel({bookingId,booking,customerProfile,driverProfile});
   }
   content.innerHTML=window.GoVehicleAdminBookingDetails.renderDetailsMarkup(model);
   if(model.gps&&window.L&&byId("adminBookingGpsMap")){
    adminDetailsMap=L.map("adminBookingGpsMap").setView([model.gps.lat,model.gps.lng],15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(adminDetailsMap);
    L.marker([model.gps.lat,model.gps.lng]).addTo(adminDetailsMap).bindPopup("Driver GPS").openPopup();
    setTimeout(()=>adminDetailsMap&&adminDetailsMap.invalidateSize(),150);
   }
   panel.scrollIntoView({behavior:"smooth",block:"start"});
  }catch(e){content.textContent="तपशील मिळाले नाहीत: "+e.message;}
 }
 if(has("closeAdminBookingDetails"))byId("closeAdminBookingDetails").onclick=()=>{if(adminDetailsMap){adminDetailsMap.remove();adminDetailsMap=null;}byId("adminBookingDetails").classList.add("hidden");};
 if(has("allBookings"))byId("allBookings").addEventListener("click",e=>{const button=e.target.closest("[data-booking-details]");if(button)openAdminBookingDetails(button.dataset.bookingDetails);});
 function getSelectedReportRange(){
  if(!window.GoVehicleAdminReporting)return null;
  const period=val("reportPeriod")||"all_time";
  return window.GoVehicleAdminReporting.getReportRange(period,val("reportDate"),val("reportFrom"),val("reportTo"));
 }
 function renderAdminReports(summary,range){
  const count=value=>Number.isFinite(Number(value))?Number(value):0;
  const money=paise=>"₹"+(count(paise)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
  lastAdminReportSummary=summary||{};lastAdminReportRange=range||null;
  put("reportTotalBookings",count(summary.totalBookings));put("reportCompleted",count(summary.completedBookings));
  put("reportAccepted",count(summary.acceptedBookings)+count(summary.startedBookings));put("reportCancelled",count(summary.cancelledBookings));
  put("reportOnline",count(summary.onlineDrivers));put("totalDrivers",count(summary.approvedDrivers));
  put("reportPaidAmount",money(summary.paidAmountPaise));put("reportCommission",money(summary.commissionPaise));put("reportOwnerPayable",money(summary.ownerPayablePaise));
  put("reportGoodsBookings",count(summary.goodsBookings));put("reportGoodsCompleted",count(summary.goodsCompleted));put("reportGoodsWeight",count(summary.goodsWeightKg).toLocaleString("en-IN")+" kg");
  const period=range?range.from+" ते "+range.to+" (IST)":"सर्वकालीन";
  put("adminReportStatus","Worker API · "+period+" अहवाल. जमा पेमेंट/कमिशन हे या कालावधीत तयार झालेल्या बुकिंगवरील captured/paid व्यवहार आहेत. Online वाहनमालकांची संख्या सध्याची आहे.");
 }
 async function loadAdmin(){
  if(!adminMode)return;
  try{
   const workerAdmin=getWorkerAdminAdapter();
   ["reportPeriod","reportDate","reportFrom","reportTo","refreshAdminReports","downloadAdminReportCsv"].forEach(id=>{if(has(id))byId(id).disabled=!workerAdmin;});
   if(workerAdmin){
    await loadFareSettings();
    const reportRange=getSelectedReportRange();
    const [workerBookings,applicationResult,driverResult,reportResult]=await Promise.all([
     workerAdmin.getBookings(),workerAdmin.getDriverApplications("pending"),workerAdmin.getDrivers(),workerAdmin.getReports(reportRange)
    ]);
    const bookings=Array.isArray(workerBookings)?workerBookings:[];
    const drivers=Array.isArray(driverResult.drivers)?driverResult.drivers:[];
    const applications=Array.isArray(applicationResult.applications)?applicationResult.applications:[];
    const approvedDrivers=drivers.filter(driver=>driver.driverApproved===true);
    put("totalBookings",bookings.length);
    put("pendingBookings",bookings.filter(booking=>booking.status==="pending").length);
    put("activeTrips",bookings.filter(booking=>booking.status==="started"||booking.status==="accepted").length);
    renderAdminBookingCards(bookings);
    byId("driverApplications").innerHTML=window.GoVehicleAdminDriverManagement.renderApplications(applications,fmt);
    byId("allDrivers").innerHTML=window.GoVehicleAdminDriverManagement.renderDrivers(drivers);
    renderAdminReports(reportResult.summary||{},reportRange);
    const insightBox=byId("adminSmartInsights");
    if(insightBox)insightBox.textContent="Worker API अहवाल सक्रिय आहे. मार्गनिहाय विश्लेषण पुढील टप्प्यात जोडले जाईल.";
    return;
   }
   const [bs,ds,as]=await Promise.all([
    db.collection("bookings").get(),
    db.collection("users").where("role","==","driver").get(),
    db.collection("driverApplications").get()
   ]);
   await loadFareSettings();
   const docs=bs.docs,approved=ds.docs.filter(d=>d.data().driverApproved===true);
   put("totalBookings",docs.length);
   put("pendingBookings",docs.filter(d=>d.data().status==="pending").length);
   put("activeTrips",docs.filter(d=>d.data().status==="started"||d.data().status==="accepted").length);
   put("totalDrivers",approved.length);
   put("reportCompleted",docs.filter(d=>d.data().status==="completed").length);
   put("reportAccepted",docs.filter(d=>d.data().status==="accepted"||d.data().status==="started").length);
   put("reportCancelled",docs.filter(d=>d.data().status==="cancelled").length);
   put("reportOnline",approved.filter(d=>d.data().isOnline===true).length);
   put("reportTotalBookings",docs.length);
   put("reportPaidAmount","—");put("reportCommission","—");put("reportOwnerPayable","—");
   put("reportGoodsBookings",docs.filter(d=>(d.data().serviceType||d.data().service)==="goods").length);
   put("reportGoodsCompleted","—");put("reportGoodsWeight","—");
   put("adminReportStatus","Firestore मोड: बुकिंग मोजणी उपलब्ध. प्रत्यक्ष जमा पेमेंट व कमिशनचे एकत्रित आकडे Worker API सुरू झाल्यावर उपलब्ध होतील.");
   const insights=window.GoVehicleSmartRecommendations?window.GoVehicleSmartRecommendations.buildAdminAnalytics(docs.map(d=>d.data()),approved.map(d=>d.data())):null;
   const insightBox=byId("adminSmartInsights");
   if(insightBox&&insights){
    const routes=insights.topRoutes.length?insights.topRoutes.map(x=>'<div class="item"><strong>'+esc(x.route)+'</strong><p>'+esc(x.count)+' '+esc(languageText("bookingCount"))+'</p></div>').join(""):languageText("noRouteData");
    const vehicles=Object.entries(insights.vehicleCounts).map(([name,count])=>esc(name)+": "+esc(count)).join(" · ")||languageText("noInfo");
    const services=Object.entries(insights.serviceCounts).map(([name,count])=>esc(name)+": "+esc(count)).join(" · ")||languageText("noInfo");
    insightBox.innerHTML='<div class="stat-grid"><div class="stat"><strong>'+esc(insights.onlineDrivers)+'</strong><span>'+esc(languageText("onlineDrivers"))+'</span></div><div class="stat"><strong>₹'+esc(insights.estimatedBookingValue.toLocaleString("en-IN"))+'</strong><span>'+esc(languageText("estimatedValue"))+' · '+esc(languageText("notActualRevenue"))+'</span></div></div><h3 style="margin-top:14px">'+esc(languageText("popularRoutes"))+'</h3>'+routes+'<p><strong>'+esc(languageText("vehicleTypes"))+'</strong>: '+vehicles+'</p><p><strong>'+esc(languageText("serviceTypes"))+'</strong>: '+services+'</p>';
   }
   renderAdminBookingCards(docs.map(d=>({...d.data(),id:d.id})));
   byId("allDrivers").innerHTML=approved.length?approved.map(d=>{
    const x=d.data();
    return '<div class="item"><h3>'+esc(x.name||x.email)+'</h3><p>'+esc(x.registration||"वाहन तपशील बाकी")+' · '+esc(x.vehicleType||"")+' · '+(x.isOnline?"Online":"Offline")+'</p></div>';
   }).join(""):"मंजूर वाहनमालक नाहीत.";
   const pendingApps=as.docs.filter(d=>d.data().status==="pending");
   byId("driverApplications").innerHTML=pendingApps.length?pendingApps.map(d=>{
    const x=d.data();
    return '<div class="item"><h3>'+esc(x.name)+' · '+esc(x.applicantEmail)+'</h3><p>'+esc(x.phone)+' · '+esc(x.registration)+' · '+esc(x.vehicleType)+' · '+esc(x.capacity)+'</p><p>अर्ज: '+esc(fmt(x.createdAt))+'</p><div class="toolbar"><button class="btn" data-review="'+esc(d.id)+'" data-decision="approved">Approve</button><button class="btn secondary" data-review="'+esc(d.id)+'" data-decision="rejected">Reject</button></div></div>';
   }).join(""):"नवीन प्रलंबित अर्ज नाही.";
   document.querySelectorAll("[data-review]").forEach(button=>button.onclick=()=>reviewDriverApplication(button.dataset.review,button.dataset.decision));
  }catch(error){status("authStatus","Admin डेटा मिळाला नाही: "+error.message);}
 }
 if(has("driverApplications"))byId("driverApplications").addEventListener("click",async event=>{
  const button=event.target.closest("[data-worker-review]");
  if(!button||!adminMode)return;
  const decision=button.dataset.decision;
  if(!["approved","rejected"].includes(decision))return;
  if(!window.confirm(decision==="approved"?"हा Driver अर्ज मंजूर करायचा आहे का?":"हा Driver अर्ज Reject करायचा आहे का?"))return;
  let reason="";
  if(decision==="rejected"){
   const entered=window.prompt("Reject करण्याचे कारण (ऐच्छिक):");
   if(entered===null)return;
   reason=entered.trim();
   if(reason.length>500){status("authStatus","Reject कारण 500 अक्षरांपेक्षा कमी असावे.");return;}
  }
  button.disabled=true;
  try{
   const workerAdmin=getWorkerAdminAdapter();
   if(!workerAdmin)throw new Error("Worker API सक्रिय नाही.");
   await workerAdmin.reviewDriverApplication(button.dataset.workerReview,{decision,reason});
   status("authStatus",decision==="approved"?"Driver अर्ज मंजूर झाला.":"Driver अर्ज Reject झाला.");
   await loadAdmin();
  }catch(error){
   status("authStatus","Driver अर्जावर निर्णय झाला नाही: "+error.message);
   button.disabled=false;
  }
 });
 function syncReportRangeFields(){
  const period=val("reportPeriod")||"all_time",custom=period==="custom";
  if(has("reportCustomRange")){byId("reportCustomRange").hidden=!custom;byId("reportCustomRange").style.display=custom?"":"none";}
  if(has("reportDateField")){const hide=custom||period==="all_time";byId("reportDateField").hidden=hide;byId("reportDateField").style.display=hide?"none":"";}
 }
 if(has("reportDate")&&!val("reportDate")){
  const d=new Date();byId("reportDate").value=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
 }
 if(has("reportPeriod"))byId("reportPeriod").addEventListener("change",syncReportRangeFields);
 syncReportRangeFields();
 if(has("refreshAdminReports"))byId("refreshAdminReports").onclick=()=>{
  try{getSelectedReportRange();loadAdmin();}
  catch(error){status("adminReportStatus",error.message);}
 };
 if(has("downloadAdminReportCsv"))byId("downloadAdminReportCsv").onclick=()=>{
  if(!lastAdminReportSummary||!window.GoVehicleAdminReporting){status("adminReportStatus","CSV साठी Worker API अहवाल उपलब्ध नाही.");return;}
  try{
   const csv=window.GoVehicleAdminReporting.buildReportCsv(lastAdminReportSummary,lastAdminReportRange);
   const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
   const url=URL.createObjectURL(blob),link=document.createElement("a");
   link.href=url;link.download="govehicle-admin-report-"+(lastAdminReportRange?lastAdminReportRange.from+"-to-"+lastAdminReportRange.to:"all-time")+".csv";
   document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
  }catch(error){status("adminReportStatus","CSV तयार झाला नाही: "+error.message);}
 };
 if(has("refreshAdmin"))byId("refreshAdmin").onclick=loadAdmin;
 if(!ready){["authStatus","vehicleStatus"].forEach(id=>{if(has(id))status(id,"Firebase कॉन्फिगरेशन जोडणे बाकी. Setup guide पहा.");});}
})();