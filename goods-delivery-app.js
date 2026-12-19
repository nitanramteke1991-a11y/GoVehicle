(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const put = (id, value) => { const el = byId(id); if (el) el.textContent = value; };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (!window.firebase || !window.GV_FIREBASE_READY || !window.GoVehicleGoodsDelivery) return;
  let auth, db, currentUser = null, unsubscribe = null, workerApi = null;
  try { if (!firebase.apps.length) firebase.initializeApp(window.GV_FIREBASE_CONFIG); auth = firebase.auth(); db = firebase.firestore(); }
  catch (error) { console.error('Goods delivery Firebase init:', error); return; }
  function getWorkerApi() {
    if (!workerApi && auth && window.GoVehicleWorkerApi) {
      workerApi = window.GoVehicleWorkerApi.createClient({ auth, config: window.GV_WORKER_API_CONFIG });
    }
    return workerApi;
  }
  function workerMode() { const api = getWorkerApi(); return !!(api && api.isEnabled()); }
  function asDocs(rows) { return (Array.isArray(rows) ? rows : []).map(row => ({ id: row.id, data: () => row })); }
  function renderCustomerBookings(docs) {
    const box = byId('customerGoodsDeliveries'); if (!box) return;
    const goods = docs.filter(d => d.data().serviceType === 'goods' && d.data().status === 'started');
    box.innerHTML = goods.length ? goods.map(doc => { const b = doc.data();
      const action = b.deliveryStatus === 'awaiting_customer_confirmation' ? '<p class="notice">चालकाने माल पोहोचल्याची नोंद केली आहे. माल तपासून मिळाल्याची पुष्टी करा.</p><button class="btn" type="button" data-goods-confirm="' + esc(doc.id) + '">माल मिळाला · पुष्टी करा</button>' : b.deliveryStatus === 'confirmed' ? '<p class="status">माल मिळाल्याची पुष्टी झाली.</p>' : '<p class="muted">मालवाहतूक सुरू आहे. चालक डिलिव्हरी नोंदवल्यानंतर पुष्टीचा पर्याय दिसेल.</p>';
      return '<article class="item"><h3>' + esc(b.pickup) + ' → ' + esc(b.drop) + '</h3><p>' + esc(b.goodsDetails && b.goodsDetails.category || 'माल') + ' · ' + esc(b.goodsDetails && (b.goodsDetails.weight || b.goodsDetails.weightKg) || '') + '</p>' + action + '</article>';
    }).join('') : '<p class="muted">सध्या सुरू असलेली मालवाहतूक नाही.</p>';
  }
  function renderDriverBookings(docs) {
    const box = byId('driverGoodsDeliveries'); if (!box) return;
    const goods = docs.filter(d => d.data().serviceType === 'goods' && d.data().status === 'started');
    box.innerHTML = goods.length ? goods.map(doc => { const b = doc.data();
      const action = b.deliveryStatus === 'awaiting_customer_confirmation' ? '<p class="notice">ग्राहकाची माल मिळाल्याची पुष्टी प्रलंबित.</p>' : b.deliveryStatus === 'confirmed' ? '<p class="status">ग्राहकाने डिलिव्हरीची पुष्टी केली.</p>' : '<button class="btn" type="button" data-goods-delivered="' + esc(doc.id) + '">माल पोहोचला · ग्राहकाकडे पुष्टी मागा</button>';
      return '<article class="item"><h3>' + esc(b.pickup) + ' → ' + esc(b.drop) + '</h3><p>' + esc(b.customerEmail || 'ग्राहक') + ' · ' + esc(b.goodsDetails && b.goodsDetails.category || 'माल') + ' · ' + esc(b.goodsDetails && (b.goodsDetails.weight || b.goodsDetails.weightKg) || '') + '</p>' + action + '</article>';
    }).join('') : '<p class="muted">सध्या सुरू असलेली मालवाहतूक नाही.</p>';
  }
  async function refreshWorkerLists() {
    const api = getWorkerApi();
    if (byId('customerGoodsDeliveries')) {
      const result = await api.getMyBookings();
      renderCustomerBookings(asDocs(result.bookings));
      put('customerGoodsDeliveryStatus', 'D1 मधील मालवाहतूक माहिती अपडेट झाली.');
    }
    if (byId('driverGoodsDeliveries')) {
      const result = await api.getAssignedBookings();
      renderDriverBookings(asDocs(result.bookings));
      put('driverGoodsDeliveryStatus', 'D1 मधील मालवाहतूक माहिती अपडेट झाली.');
    }
  }
  async function markDelivered(id) {
    if (workerMode()) {
      await getWorkerApi().markDeliveryArrived(id);
      put('driverGoodsDeliveryStatus', 'डिलिव्हरीची नोंद झाली. आता ग्राहकाने माल मिळाल्याची पुष्टी करणे आवश्यक आहे.');
      await refreshWorkerLists();
      return;
    }
    const ref = db.collection('bookings').doc(id);
    await db.runTransaction(async tx => { const snap = await tx.get(ref); if (!snap.exists) throw new Error('बुकिंग सापडली नाही.');
      const update = window.GoVehicleGoodsDelivery.buildDriverDeliveryUpdate(snap.data(), currentUser.uid);
      tx.update(ref, { ...update, deliveryMarkedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    put('driverGoodsDeliveryStatus', 'डिलिव्हरीची नोंद झाली. आता ग्राहकाने माल मिळाल्याची पुष्टी करणे आवश्यक आहे.');
  }
  async function confirmDelivered(id) {
    if (workerMode()) {
      await getWorkerApi().confirmDelivery(id);
      put('customerGoodsDeliveryStatus', 'धन्यवाद! माल मिळाल्याची पुष्टी झाली आणि बुकिंग पूर्ण झाली.');
      await refreshWorkerLists();
      return;
    }
    const ref = db.collection('bookings').doc(id);
    await db.runTransaction(async tx => { const snap = await tx.get(ref); if (!snap.exists) throw new Error('बुकिंग सापडली नाही.');
      const update = window.GoVehicleGoodsDelivery.buildCustomerDeliveryConfirmation(snap.data(), currentUser.uid);
      tx.update(ref, { ...update, deliveryConfirmedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    put('customerGoodsDeliveryStatus', 'धन्यवाद! माल मिळाल्याची पुष्टी झाली आणि बुकिंग पूर्ण झाली.');
  }
  async function loadAdminReport() {
    if (!byId('adminGoodsReport') || !currentUser) return;
    const token = await currentUser.getIdTokenResult(true); if (token.claims.admin !== true) return;
    try {
      let goods;
      if (workerMode()) {
        const result = await getWorkerApi().getAdminBookings();
        goods = window.GoVehicleGoodsDelivery.getGoodsBookings(result.bookings || []);
        put('adminGoodsReportStatus', 'Worker API · D1 मधील मालवाहतूक अहवाल.');
      } else {
        const snap = await db.collection('bookings').get();
        goods = window.GoVehicleGoodsDelivery.getGoodsBookings(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }
      const r = window.GoVehicleGoodsDelivery.buildGoodsReport(goods);
      put('adminGoodsTotal', r.total); put('adminGoodsConfirmed', r.confirmed); put('adminGoodsPending', r.awaitingConfirmation);
      put('adminGoodsWeight', r.totalWeightKg.toLocaleString('en-IN') + ' kg'); put('adminGoodsValue', '₹' + r.estimatedBookingValue.toLocaleString('en-IN'));
      byId('adminGoodsReportList').innerHTML = window.GoVehicleGoodsDelivery.renderGoodsReportMarkup(goods);
    } catch (error) { put('adminGoodsReportStatus', 'रिपोर्ट लोड झाला नाही: ' + error.message); }
  }
  document.addEventListener('click', async event => { const delivered = event.target.closest('[data-goods-delivered]'); const confirm = event.target.closest('[data-goods-confirm]'); if (!delivered && !confirm) return;
    const button = delivered || confirm; button.disabled = true;
    try { if (delivered) await markDelivered(delivered.dataset.goodsDelivered); else await confirmDelivered(confirm.dataset.goodsConfirm); }
    catch (error) { put(delivered ? 'driverGoodsDeliveryStatus' : 'customerGoodsDeliveryStatus', 'अपडेट झाले नाही: ' + error.message); }
    finally { button.disabled = false; }
  });
  auth.onAuthStateChanged(async user => {
    currentUser = user;
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    if (!user) return;
    if (workerMode()) {
      try { await refreshWorkerLists(); }
      catch (error) { put(byId('customerGoodsDeliveries') ? 'customerGoodsDeliveryStatus' : 'driverGoodsDeliveryStatus', 'बुकिंग लोड झाली नाही: ' + error.message); }
      await loadAdminReport();
      return;
    }
    if (byId('customerGoodsDeliveries')) unsubscribe = db.collection('bookings').where('customerId', '==', user.uid).onSnapshot(s => renderCustomerBookings(s.docs), e => put('customerGoodsDeliveryStatus', 'बुकिंग लोड झाली नाही: ' + e.message));
    else if (byId('driverGoodsDeliveries')) unsubscribe = db.collection('bookings').where('assignedDriverId', '==', user.uid).onSnapshot(s => renderDriverBookings(s.docs), e => put('driverGoodsDeliveryStatus', 'बुकिंग लोड झाली नाही: ' + e.message));
    await loadAdminReport();
  });
})();
