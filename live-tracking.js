'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.GoVehicleLiveTracking=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 function distanceMeters(a,b){
  if(!a||!b)return Infinity;
  const rad=v=>v*Math.PI/180,lat1=rad(Number(a.lat)),lat2=rad(Number(b.lat));
  const dLat=lat2-lat1,dLng=rad(Number(b.lng)-Number(a.lng));
  if(![lat1,lat2,dLat,dLng].every(Number.isFinite))return Infinity;
  const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
 }
 function shouldRefreshRoute(previous,current,lastAt,now=Date.now()){
  if(!previous||!Number.isFinite(Number(lastAt))||Number(lastAt)<=0)return true;
  return distanceMeters(previous,current)>=100||now-Number(lastAt)>=30000;
 }
 function formatDistance(km){return Number(km).toFixed(1)+" km";}
 function formatEta(minutes){
  const mins=Math.max(1,Math.round(Number(minutes)||0));
  if(mins<60)return mins+" मिनिटे";
  const hours=Math.floor(mins/60),remaining=mins%60;
  return remaining?hours+" तास "+remaining+" मिनिटे":hours+" तास";
 }
 return {distanceMeters,shouldRefreshRoute,formatDistance,formatEta};
});
