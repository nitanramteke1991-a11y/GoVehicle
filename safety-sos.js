'use strict';
(function(){
 const byId=id=>document.getElementById(id);
 const set=(id,msg)=>{const el=byId(id);if(el)el.textContent=msg;};
 const phoneOk=value=>/^[0-9]{10}$/.test(String(value||'').trim());
 const coords=()=>new Promise(resolve=>{
   if(!navigator.geolocation)return resolve(null);
   navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lng:p.coords.longitude,accuracyMeters:Math.round(p.coords.accuracy)}),()=>resolve(null),{enableHighAccuracy:true,timeout:8000,maximumAge:30000});
 });
 function init(){
   if(!window.GV_FIREBASE_READY||!window.firebase||!firebase.apps.length)return;
   const auth=firebase.auth(),db=firebase.firestore();
   let current=null,contact={name:'',phone:''};
   auth.onAuthStateChanged(async user=>{
     current=user||null;
     if(!user)return;
     try{
       const snap=await db.collection('users').doc(user.uid).get();
       const data=snap.exists?snap.data():{};
       contact={name:data.emergencyContactName||'',phone:data.emergencyContactPhone||''};
       if(byId('sosEmergencyName'))byId('sosEmergencyName').value=contact.name;
       if(byId('sosEmergencyPhone'))byId('sosEmergencyPhone').value=contact.phone;
       set('customerSosStatus','Emergency Contact तपशील तपासा आणि सेव्ह करा.');
     }catch(e){set('customerSosStatus','Emergency Contact वाचता आले नाही: '+e.message);}
     if(byId('adminSosAlerts'))loadAdminAlerts(db,user);
   });
   const save=byId('saveSosContact');
   if(save)save.onclick=async()=>{
     if(!current)return set('customerSosStatus','आधी Google Login करा.');
     const name=byId('sosEmergencyName').value.trim(),phone=byId('sosEmergencyPhone').value.trim();
     if(name.length<2||!phoneOk(phone))return set('customerSosStatus','नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा.');
     save.disabled=true;
     try{
       await db.collection('users').doc(current.uid).update({emergencyContactName:name,emergencyContactPhone:phone,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
       contact={name,phone};set('customerSosStatus','Emergency Contact सेव्ह झाला.');
     }catch(e){set('customerSosStatus','सेव्ह करता आले नाही: '+e.message);}
     finally{save.disabled=false;}
   };
   async function sendSos(role,button,statusId){
     if(!current)return set(statusId,'आधी Google Login करा.');
     const emergencyName=byId('sosEmergencyName')?.value.trim()||contact.name;
     const emergencyPhone=byId('sosEmergencyPhone')?.value.trim()||contact.phone;
     if(role==='customer'&&(!emergencyName||!phoneOk(emergencyPhone)))return set(statusId,'आधी Emergency Contact नाव व 10 अंकी नंबर सेव्ह करा.');
     if(!emergencyName||!phoneOk(emergencyPhone))return set(statusId,'आधी Emergency Contact नाव व 10 अंकी नंबर सेव्ह करा.');
     const confirmed=window.confirm('तुमचा SOS अलर्ट GoVehicle Admin कडे नोंदवायचा आहे का? Emergency Contact ची माहिती Admin ला दिसेल.');
     if(!confirmed)return;
     button.disabled=true;set(statusId,'लोकेशन आणि SOS अलर्ट पाठवत आहे…');
     try{
       const location=await coords();
       const profile=await db.collection('users').doc(current.uid).get();
       const data=profile.exists?profile.data():{};
       const finalName=role==='customer'?emergencyName:(data.emergencyContactName||'नोंद नाही');
       const finalPhone=role==='customer'?emergencyPhone:(data.emergencyContactPhone||'');
       await db.collection('sosAlerts').add({
         ownerUid:current.uid,userRole:role,accountName:current.displayName||data.name||'',
         accountEmail:current.email||'',contactName:finalName,contactPhone:finalPhone,
         location:location,status:'open',createdAt:firebase.firestore.FieldValue.serverTimestamp()
       });
       set(statusId,'SOS अलर्ट Admin कडे नोंदवला. Emergency Contact ला आत्ता SMS जात नाही. तातडीच्या मदतीसाठी 112 वर कॉल करा.');
     }catch(e){set(statusId,'SOS पाठवता आला नाही: '+e.message+' — आवश्यक असल्यास 112 वर कॉल करा.');}
     finally{button.disabled=false;}
   }
   const customer=byId('customerSosButton');if(customer)customer.onclick=()=>sendSos('customer',customer,'customerSosStatus');
   const driver=byId('driverSosButton');if(driver)driver.onclick=()=>sendSos('driver',driver,'driverSosStatus');
 }
 function setupAdminNotifications(){
   const button=byId('adminEnableNotifications');
   if(!button)return;
   if(!('Notification' in window)){
     button.disabled=true;
     set('adminNotificationStatus','या Browser मध्ये Notification सुविधा उपलब्ध नाही.');
     return;
   }
   const refresh=()=>{
     const permission=Notification.permission;
     set('adminNotificationStatus',permission==='granted'
       ?'Browser Notification सुरू आहे. नवीन SOS आल्यावर सूचना दिसेल.'
       :permission==='denied'
         ?'Notification बंद आहे. Browser Settings मधून GoVehicle साठी परवानगी द्या.'
         :'नवीन SOS अलर्टसाठी Notification परवानगी द्या.');
     button.disabled=permission==='granted';
   };
   refresh();
   button.onclick=async()=>{
     if(!window.isSecureContext){
       set('adminNotificationStatus','Notification साठी सुरक्षित HTTPS पेज आवश्यक आहे.');
       return;
     }
     try{
       const permission=await Notification.requestPermission();
       refresh();
       if(permission!=='granted')set('adminNotificationStatus','Notification परवानगी मिळाली नाही. Browser Settings तपासा.');
     }catch(e){set('adminNotificationStatus','Notification सुरू करता आले नाही: '+e.message);}
   };
 }
 function notifyNewSos(doc){
   if(!('Notification' in window)||Notification.permission!=='granted')return;
   const x=doc.data();
   const role=x.userRole==='driver'?'Driver SOS':'Customer SOS';
   const who=x.accountName||x.accountEmail||'GoVehicle User';
   const notification=new Notification('GoVehicle · नवीन SOS अलर्ट',{
     body:role+' · '+who,
     tag:'govehicle-sos-'+doc.id,
     renotify:false
   });
   notification.onclick=()=>{
     window.focus();
     const safetyTab=document.querySelector('[data-page="adminSafetyPage"]');
     if(safetyTab)safetyTab.click();
     notification.close();
   };
 }
 function loadAdminAlerts(db,user){
   if(!(user&&user.getIdTokenResult))return;
   user.getIdTokenResult().then(token=>{
     if(!token.claims.admin){set('adminSosAlerts','Admin परवानगी आवश्यक.');return;}
     setupAdminNotifications();
     let initialSnapshot=true;
     db.collection('sosAlerts').orderBy('createdAt','desc').limit(50).onSnapshot(snap=>{
       const host=byId('adminSosAlerts');if(!host)return;
       if(!initialSnapshot){
         snap.docChanges().forEach(change=>{
           if(change.type==='added')notifyNewSos(change.doc);
         });
       }
       initialSnapshot=false;
       if(snap.empty){host.textContent='सध्या SOS अलर्ट नाहीत.';return;}
       host.innerHTML=snap.docs.map(doc=>{
         const x=doc.data(),loc=x.location;
         const mapLink=loc&&Number.isFinite(loc.lat)&&Number.isFinite(loc.lng)?'https://maps.google.com/?q='+encodeURIComponent(loc.lat+','+loc.lng):'';
         const contact=x.contactPhone?'<a href="tel:'+String(x.contactPhone).replace(/[^0-9+]/g,'')+'">कॉल करा: '+escapeHtml(x.contactPhone)+'</a>':'Emergency Contact नंबर उपलब्ध नाही';
         const map=mapLink?'<a target="_blank" rel="noopener" href="'+mapLink+'">लोकेशन नकाशावर पहा</a>':'GPS लोकेशन उपलब्ध नाही';
         return '<article class="item"><h3>🆘 '+escapeHtml(x.userRole==='driver'?'Driver SOS':'Customer SOS')+' · '+escapeHtml(x.accountName||x.accountEmail||'GoVehicle User')+'</h3><p>'+contact+'</p><p>'+map+'</p><p>स्थिती: '+escapeHtml(x.status||'open')+'</p><button class="btn secondary" data-sos-ack="'+doc.id+'">Acknowledged</button> <button class="btn" data-sos-resolve="'+doc.id+'">Resolved</button></article>';
       }).join('');
       host.querySelectorAll('[data-sos-ack],[data-sos-resolve]').forEach(button=>button.onclick=async()=>{
         const status=button.hasAttribute('data-sos-ack')?'acknowledged':'resolved';
         const patch={status};if(status==='resolved')patch.resolvedAt=firebase.firestore.FieldValue.serverTimestamp();
         try{await db.collection('sosAlerts').doc(button.dataset.sosAck||button.dataset.sosResolve).update(patch);}catch(e){alert('अलर्ट अपडेट झाला नाही: '+e.message);}
       });
     },e=>set('adminSosAlerts','अलर्ट वाचता आले नाहीत: '+e.message));
   }).catch(()=>set('adminSosAlerts','Admin परवानगी तपासता आली नाही.'));
 }
 function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();