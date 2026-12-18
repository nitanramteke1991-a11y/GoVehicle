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
   let workerApi=null;
   function getWorkerApi(){if(!workerApi&&window.GoVehicleWorkerApi)workerApi=window.GoVehicleWorkerApi.createClient({auth,config:window.GV_WORKER_API_CONFIG});return workerApi;}
   function workerMode(){const api=getWorkerApi();return !!(api&&api.isEnabled());}
   const contactStatusId=byId('driverSosButton')?'driverSosContactStatus':'customerSosStatus';
   auth.onAuthStateChanged(async user=>{
     current=user||null;
     if(!user)return;
     try{
       const profileData=workerMode()?(await getWorkerApi().getProfile()).profile||{}:(await db.collection('users').doc(user.uid).get()).data()||{};
       contact={name:profileData.emergencyContactName||'',phone:profileData.emergencyContactPhone||''};
       if(byId('sosEmergencyName'))byId('sosEmergencyName').value=contact.name;
       if(byId('sosEmergencyPhone'))byId('sosEmergencyPhone').value=contact.phone;
       set(contactStatusId,'Emergency Contact तपशील तपासा आणि सेव्ह करा.');
     }catch(e){set(contactStatusId,'Emergency Contact वाचता आले नाही: '+e.message);}
     if(byId('adminSosAlerts')){if(workerMode())loadAdminAlertsWorker();else loadAdminAlerts(db,user);}
   });
   const save=byId('saveSosContact');
   if(save)save.onclick=async()=>{
     if(!current)return set(contactStatusId,'आधी Google Login करा.');
     const name=byId('sosEmergencyName').value.trim(),phone=byId('sosEmergencyPhone').value.trim();
     if(name.length<2||!phoneOk(phone))return set(contactStatusId,'नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा.');
     save.disabled=true;
     try{
       if(workerMode())await getWorkerApi().updateProfile({emergencyContactName:name,emergencyContactPhone:phone});
       else await db.collection('users').doc(current.uid).update({emergencyContactName:name,emergencyContactPhone:phone,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
       contact={name,phone};set(contactStatusId,'Emergency Contact सेव्ह झाला.');
     }catch(e){set(contactStatusId,'सेव्ह करता आले नाही: '+e.message);}
     finally{save.disabled=false;}
   };
   async function sendSos(role,button,statusId){
     if(!current)return set(statusId,'आधी Google Login करा.');
     const emergencyName=byId('sosEmergencyName')?.value.trim()||contact.name;
     const emergencyPhone=byId('sosEmergencyPhone')?.value.trim()||contact.phone;
     if(!emergencyName||!phoneOk(emergencyPhone))return set(statusId,'आधी Emergency Contact नाव व 10 अंकी नंबर सेव्ह करा.');
     const confirmed=window.confirm('तुमचा SOS अलर्ट GoVehicle Admin कडे नोंदवला जाईल. तुमचे उपलब्ध लोकेशन आणि Emergency Contact तपशील Admin ला दिसतील. Emergency Contact ला SMS/WhatsApp आपोआप जाणार नाही आणि 112 वर कॉल आपोआप होणार नाही. पुढे जायचे आहे का?');
     if(!confirmed)return;
     button.disabled=true;set(statusId,'लोकेशन आणि SOS अलर्ट पाठवत आहे…');
     try{
       const location=await coords();
       if(workerMode())await getWorkerApi().createSosAlert(location);
       else {
         const profile=await db.collection('users').doc(current.uid).get();
         const data=profile.exists?profile.data():{};
         await db.collection('sosAlerts').add({
           ownerUid:current.uid,userRole:role,accountName:current.displayName||data.name||'',
           accountEmail:current.email||'',contactName:emergencyName,contactPhone:emergencyPhone,
           location:location,status:'open',createdAt:firebase.firestore.FieldValue.serverTimestamp()
         });
       }
       set(statusId,'SOS अलर्ट GoVehicle Admin कडे नोंदवला. Emergency Contact ला SMS/WhatsApp पाठवलेले नाहीत आणि 112 वर कॉल केलेला नाही. तातडीच्या मदतीसाठी 112 वर कॉल करा.');
     }catch(e){set(statusId,'SOS पाठवता आला नाही: '+e.message+' — आवश्यक असल्यास 112 वर कॉल करा.');}
     finally{button.disabled=false;}
   }
   const customer=byId('customerSosButton');if(customer)customer.onclick=()=>sendSos('customer',customer,'customerSosStatus');
   const driver=byId('driverSosButton');if(driver)driver.onclick=()=>sendSos('driver',driver,'driverSosStatus');
   let workerSosSeen=null;
   async function loadAdminAlertsWorker(){
     const host=byId('adminSosAlerts');if(!host)return;
     try{
       const result=await getWorkerApi().getAdminSosAlerts(),alerts=result.alerts||[];
       setupAdminNotifications();
       const ids=new Set(alerts.map(x=>x.id));
       if(workerSosSeen!==null)alerts.filter(x=>!workerSosSeen.has(x.id)).forEach(x=>notifyNewSos({id:x.id,data:()=>x}));
       workerSosSeen=ids;
       if(!byId('adminSosRefresh')){const refresh=document.createElement('button');refresh.id='adminSosRefresh';refresh.type='button';refresh.className='btn secondary';refresh.textContent='SOS अलर्ट Refresh';host.parentNode.insertBefore(refresh,host);refresh.onclick=()=>loadAdminAlertsWorker();}
       if(!alerts.length){host.textContent='सध्या SOS अलर्ट नाहीत.';return;}
       host.innerHTML=alerts.map(x=>{
         const mapLink=validCoordinates(x.location)?'https://maps.google.com/?q='+encodeURIComponent(Number(x.location.lat)+','+Number(x.location.lng)):'';
         const contact=x.contactPhone?'<a href="tel:'+String(x.contactPhone).replace(/[^0-9+]/g,'')+'">कॉल करा: '+escapeHtml(x.contactPhone)+'</a>':'Emergency Contact नंबर उपलब्ध नाही';
         const map=mapLink?'<a target="_blank" rel="noopener" href="'+mapLink+'">लोकेशन नकाशावर पहा</a>':'GPS लोकेशन उपलब्ध नाही';
         const createdAt=x.createdAt?new Date(x.createdAt).toLocaleString('mr-IN'):'वेळ उपलब्ध नाही';
         const statusLabel=x.status==='acknowledged'?'In Progress':x.status==='resolved'?'Resolved':'Open';
         return '<article class="item"><h3>🆘 '+escapeHtml(x.userRole==='driver'?'Driver SOS':'Customer SOS')+' · '+escapeHtml(x.accountName||x.accountEmail||'GoVehicle User')+'</h3><p>'+escapeHtml(x.accountEmail||'')+'</p><p>'+contact+'</p><p>'+map+'</p><p>अलर्ट वेळ: '+escapeHtml(createdAt)+'</p><p>स्थिती: '+escapeHtml(statusLabel)+'</p><button class="btn secondary" data-sos-ack="'+escapeHtml(x.id)+'">In Progress</button> <button class="btn" data-sos-resolve="'+escapeHtml(x.id)+'">Resolved</button></article>';
       }).join('');
       host.querySelectorAll('[data-sos-ack],[data-sos-resolve]').forEach(button=>button.onclick=async()=>{
         const status=button.hasAttribute('data-sos-ack')?'acknowledged':'resolved';button.disabled=true;
         try{await getWorkerApi().updateSosAlertStatus(button.dataset.sosAck||button.dataset.sosResolve,status);await loadAdminAlertsWorker();}
         catch(e){button.disabled=false;set('adminSosAlerts','SOS अलर्ट अपडेट झाला नाही: '+e.message);}
       });
     }catch(e){set('adminSosAlerts','SOS अलर्ट मिळाले नाहीत: '+e.message);}
   }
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
 function validCoordinates(location){
   if(!location||typeof location!=='object')return false;
   const lat=Number(location.lat),lng=Number(location.lng);
   return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180;
 }
 function notifyNewSos(doc){
   if(!('Notification' in window)||Notification.permission!=='granted')return;
   const x=doc.data();
   const role=x.userRole==='driver'?'Driver SOS':'Customer SOS';
   const notification=new Notification('GoVehicle · नवीन SOS अलर्ट',{
     body:role+' प्राप्त झाला. Admin Panel मध्ये तपासा.',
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
         const mapLink=validCoordinates(loc)?'https://maps.google.com/?q='+encodeURIComponent(Number(loc.lat)+','+Number(loc.lng)):'';
         const contact=x.contactPhone?'<a href="tel:'+String(x.contactPhone).replace(/[^0-9+]/g,'')+'">कॉल करा: '+escapeHtml(x.contactPhone)+'</a>':'Emergency Contact नंबर उपलब्ध नाही';
         const map=mapLink?'<a target="_blank" rel="noopener" href="'+mapLink+'">लोकेशन नकाशावर पहा</a>':'GPS लोकेशन उपलब्ध नाही';
         const createdAt=x.createdAt&&x.createdAt.toDate?x.createdAt.toDate().toLocaleString('mr-IN'):'वेळ उपलब्ध नाही';
         const statusLabel=x.status==='acknowledged'?'In Progress':x.status==='resolved'?'Resolved':'Open';
         return '<article class="item"><h3>🆘 '+escapeHtml(x.userRole==='driver'?'Driver SOS':'Customer SOS')+' · '+escapeHtml(x.accountName||x.accountEmail||'GoVehicle User')+'</h3><p>'+escapeHtml(x.accountEmail||'')+'</p><p>'+contact+'</p><p>'+map+'</p><p>अलर्ट वेळ: '+escapeHtml(createdAt)+'</p><p>स्थिती: '+escapeHtml(statusLabel)+'</p><div class="toolbar"><button class="btn secondary" data-sos-share="sms" data-sos-id="'+doc.id+'">SMS</button><button class="btn secondary" data-sos-share="whatsapp" data-sos-id="'+doc.id+'">WhatsApp</button></div><button class="btn secondary" data-sos-ack="'+doc.id+'">In Progress</button> <button class="btn" data-sos-resolve="'+doc.id+'">Resolved</button></article>';
       }).join('');
       host.querySelectorAll('[data-sos-share]').forEach(button=>button.onclick=()=>{
         const record=snap.docs.find(item=>item.id===button.dataset.sosId);
         if(!record)return;
         if(typeof window.GoVehicleOpenShareEditor!=='function'){set('adminSosAlerts','संदेश शेअर सुविधा उपलब्ध नाही.');return;}
         window.GoVehicleOpenShareEditor('sos',record.data(),'Emergency Contact',button.dataset.sosShare,record.data().location||null);
       });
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