// Role-scoped facade and view-model normalization for the three GoVehicle portals.
// It does not enable Worker mode or change the existing Firestore workflows.
(function(root){
  "use strict";
  function iso(value){
    if(value==null)return null;
    if(typeof value==="string")return value;
    if(typeof value==="number")return new Date(value).toISOString();
    if(typeof value.toDate==="function")return value.toDate().toISOString();
    if(typeof value.seconds==="number")return new Date(value.seconds*1000).toISOString();
    return null;
  }
  function normalizeBooking(raw){
    const b=raw&&typeof raw==="object"?raw:{};
    return {...b,
      id:String(b.id||b.bookingId||""),
      customerUid:b.customerUid||b.customerId||"",
      ownerUid:b.ownerUid||b.assignedDriverId||"",
      serviceType:b.serviceType||b.service||"ride",
      createdAt:iso(b.createdAt),
      scheduledAt:iso(b.scheduledAt||b.bookingDate),
      estimatedFare:Number.isFinite(Number(b.estimatedFare))?Number(b.estimatedFare):null,
      distanceKm:Number.isFinite(Number(b.distanceKm))?Number(b.distanceKm):null
    };
  }
  function normalizeGoodsDetails(details){
    const d=details&&typeof details==="object"?details:{};
    let weightKg=Number(d.weightKg);
    if(!Number.isFinite(weightKg)||weightKg<=0){
      const weight=Number(d.weight);
      if(!Number.isFinite(weight)||weight<=0)throw new Error("मालाचे वजन योग्य भरा.");
      const unit=String(d.unit||d.weightUnit||"kg").toLowerCase();
      weightKg=unit==="tonne"||unit==="tonnes"||unit==="टन" ? weight*1000 : weight;
    }
    return {...d,weightKg:Number(weightKg.toFixed(3))};
  }
  function createPortalAdapters(client){
    if(!client)throw new Error("Worker API client आवश्यक आहे.");
    const customer=Object.freeze({
      getProfile:client.getProfile,updateProfile:client.updateProfile,
      getFareSettings:client.getFareSettings,
      createBooking:body=>client.createBooking({...body,goodsDetails:body&&body.goodsDetails?normalizeGoodsDetails(body.goodsDetails):body&&body.goodsDetails}),
      getBookings:async()=>{const r=await client.getMyBookings();return (r.bookings||[]).map(normalizeBooking);},
      getTripLocation:client.getTripLocation,decideTripStart:client.decideTripStart,
      confirmDelivery:client.confirmDelivery
    });
    const driver=Object.freeze({
      getProfile:client.getProfile,updateProfile:client.updateProfile,
      getApplication:client.getDriverApplication,apply:client.applyAsDriver,
      setAvailability:client.setDriverAvailability,getAvailableBookings:async()=>{const r=await client.getAvailableBookings();return (r.bookings||[]).map(normalizeBooking);},
      getAssignedBookings:async()=>{const r=await client.getAssignedBookings();return (r.bookings||[]).map(normalizeBooking);},
      acceptBooking:client.acceptBooking,requestTripStart:client.requestTripStart,
      startTrip:client.startTrip,completeTrip:client.completeTrip,
      updateLocation:client.updateDriverLocation,getGoodsVehicles:client.getOwnerGoodsVehicles,
      registerGoodsVehicle:client.registerGoodsVehicle,updateGoodsVehicle:client.updateGoodsVehicle,
      markDeliveryArrived:client.markDeliveryArrived
    });
    const admin=Object.freeze({
      getBookings:async()=>{const r=await client.getAdminBookings();return (r.bookings||[]).map(normalizeBooking);},
      getReports:range=>client.getAdminReports(range),
      getBookingDetails:async id=>{const r=await client.getAdminBookingDetails(id);return {...r,booking:normalizeBooking(r.booking)};},
      getDriverApplications:client.getAdminDriverApplications,reviewDriverApplication:client.reviewDriverApplication,
      getDrivers:client.getAdminDrivers,getGoodsVehicles:client.getAdminGoodsVehicles,
      reviewGoodsVehicle:client.reviewGoodsVehicle,getFareSettings:client.getFareSettings,
      saveFareSettings:client.saveFareSettings
    });
    return Object.freeze({customer,driver,admin,isEnabled:client.isEnabled});
  }
  root.GoVehiclePortalAdapters=Object.freeze({createPortalAdapters,normalizeBooking,normalizeGoodsDetails});
})(typeof window!=="undefined"?window:globalThis);
