(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root)root.GoVehicleAdminBookingDetails=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  function text(value,fallback="—"){return value===undefined||value===null||String(value).trim()===""?fallback:String(value);}
  function escapeHtml(value){return text(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function validLocation(location){if(!location||typeof location!=="object")return null;const lat=Number(location.lat),lng=Number(location.lng);if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat > 90||lng < -180||lng > 180)return null;return {lat,lng,accuracy:Number.isFinite(Number(location.accuracy))?Number(location.accuracy):null};}
  function buildDetailsModel({bookingId,booking={},customerProfile={},driverProfile={}}={}){
    const location=validLocation(booking.driverLocation);
    const decisionLabels={pending:"ग्राहकाचे उत्तर प्रलंबित",confirmed:"ग्राहकाने मंजुरी दिली",declined:"ग्राहकाने नाकारले"};
    const tripStart={requestAt:text(booking.startRequestAtLabel,"विनंती नाही"),decision:decisionLabels[booking.customerStartDecision]||"विनंती नाही",respondedAt:text(booking.customerStartRespondedAtLabel,"अद्याप उत्तर नाही"),startedAt:text(booking.startedAtLabel,"ट्रिप अद्याप सुरू नाही")};
    return {bookingId:text(bookingId),status:text(booking.status),pickup:text(booking.pickup),drop:text(booking.drop),service:text(booking.serviceType||booking.service),vehicle:text(booking.vehicle),createdAt:text(booking.createdAtLabel||booking.createdAt),fare:booking.estimatedFare!==undefined&&booking.estimatedFare!==null&&booking.estimatedFare!==""?"₹"+text(booking.estimatedFare):"उपलब्ध नाही",distance:booking.distanceKm!==undefined&&booking.distanceKm!==null&&booking.distanceKm!==""?text(booking.distanceKm)+" km":"उपलब्ध नाही",tripStart,customer:{name:text(customerProfile.name||booking.customerName,"नाव उपलब्ध नाही"),phone:text(customerProfile.phone||booking.customerPhone,"मोबाईल उपलब्ध नाही"),email:text(customerProfile.email||booking.customerEmail)},driver:{name:text(driverProfile.name,"नाव उपलब्ध नाही"),phone:text(driverProfile.phone,"मोबाईल उपलब्ध नाही"),email:text(driverProfile.email||booking.driverEmail)},gps:location?{...location,updatedAt:text(booking.driverLocationUpdatedAtLabel||booking.driverLocationUpdatedAt)}:null};
  }
  function renderDetailsMarkup(model){
    const row=(label,value)=>'<div class="gv-detail-row"><span>'+escapeHtml(label)+'</span><strong>'+escapeHtml(value)+'</strong></div>';
    const person=(heading,p)=>'<section class="gv-detail-section"><h3>'+escapeHtml(heading)+'</h3>'+row("नाव",p.name)+row("मोबाईल",p.phone)+row("Gmail",p.email)+'</section>';
    const gps=model.gps?'<section class="gv-detail-section"><h3>Live GPS</h3>'+row("Latitude",model.gps.lat)+row("Longitude",model.gps.lng)+row("Accuracy",model.gps.accuracy===null?"उपलब्ध नाही":model.gps.accuracy+" m")+row("शेवटचे अपडेट",model.gps.updatedAt)+'<div id="adminBookingGpsMap" class="map" aria-label="Driver GPS map"></div></section>':'<section class="gv-detail-section"><h3>Live GPS</h3><p>GPS Location उपलब्ध नाही.</p></section>';
    const tripStart='<section class="gv-detail-section"><h3>Trip Start मंजुरी</h3>'+row("Start Request वेळ",model.tripStart.requestAt)+row("ग्राहकाचा निर्णय",model.tripStart.decision)+row("उत्तर दिल्याची वेळ",model.tripStart.respondedAt)+row("Trip सुरू झाल्याची वेळ",model.tripStart.startedAt)+'</section>';
    return '<div class="gv-detail-grid">'+row("Booking ID",model.bookingId)+row("Status",model.status)+row("Pickup",model.pickup)+row("Drop",model.drop)+row("सेवा",model.service)+row("वाहन",model.vehicle)+row("बुकिंग वेळ",model.createdAt)+row("अंदाजे भाडे",model.fare)+row("अंतर (km)",model.distance)+'</div>'+tripStart+person("ग्राहक माहिती",model.customer)+person("वाहनमालक / Driver माहिती",model.driver)+gps;
  }
  return {buildDetailsModel,renderDetailsMarkup,validLocation};
});
