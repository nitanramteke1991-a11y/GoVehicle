// Safe, testable rendering helpers for the Admin Driver Management panel.
(function(root){
  "use strict";
  function escapeHtml(value){
    return String(value==null?"":value).replace(/[&<>"']/g,char=>({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    })[char]);
  }
  function renderApplications(applications, formatDate){
    const rows=Array.isArray(applications)?applications:[];
    if(!rows.length)return "नवीन प्रलंबित Driver अर्ज नाहीत.";
    return rows.map(application=>{
      const item=application||{};
      const id=escapeHtml(item.id);
      const date=typeof formatDate==="function"?formatDate(item.createdAt):item.createdAt;
      return '<article class="item"><h3>'+escapeHtml(item.name||"नाव उपलब्ध नाही")+' · '+escapeHtml(item.applicantEmail||"")+'</h3>'+
        '<p>'+escapeHtml(item.phone||"")+' · '+escapeHtml(item.registration||"")+' · '+escapeHtml(item.vehicleType||"")+' · '+escapeHtml(item.capacity||"")+'</p>'+
        '<p>अर्ज: '+escapeHtml(date||"")+'</p>'+
        '<div class="toolbar"><button class="btn" type="button" data-worker-review="'+id+'" data-decision="approved">Approve</button>'+
        '<button class="btn secondary" type="button" data-worker-review="'+id+'" data-decision="rejected">Reject</button></div></article>';
    }).join("");
  }
  function renderDrivers(drivers){
    const rows=Array.isArray(drivers)?drivers:[];
    if(!rows.length)return "मंजूर वाहनमालक / Driver उपलब्ध नाहीत.";
    return rows.map(driver=>{
      const item=driver||{};
      return '<article class="item"><h3>'+escapeHtml(item.name||item.email||"Driver")+'</h3>'+
        '<p>'+escapeHtml(item.email||"")+' · '+escapeHtml(item.phone||"")+'</p>'+
        '<p>'+escapeHtml(item.registration||"वाहन तपशील बाकी")+' · '+escapeHtml(item.vehicleType||"")+' · '+escapeHtml(item.capacity||"")+'</p>'+
        '<p><span class="tag">'+(item.driverApproved===true?"मंजूर":"मंजुरी बाकी")+'</span> · '+(item.isOnline===true?"Online":"Offline")+'</p></article>';
    }).join("");
  }
  root.GoVehicleAdminDriverManagement=Object.freeze({renderApplications,renderDrivers});
})(typeof window!=="undefined"?window:globalThis);
