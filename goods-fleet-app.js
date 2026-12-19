(function () {
  "use strict";
  const byId = id => document.getElementById(id);
  const has = id => !!byId(id);
  const put = (id, message) => { if (has(id)) byId(id).textContent = message; };
  if (!window.firebase || !window.GV_FIREBASE_READY || !window.GoVehicleGoodsFleet) return;

  let auth, db, currentUser = null, ownerUnsubscribe = null, adminUnsubscribe = null;
  let workerApi = null;
  function getWorkerApi() {
    if (!workerApi && auth && window.GoVehicleWorkerApi) workerApi = window.GoVehicleWorkerApi.createClient({ auth, config: window.GV_WORKER_API_CONFIG });
    return workerApi;
  }
  function workerMode() { const api = getWorkerApi(); return !!(api && api.isEnabled()); }

  try {
    if (!firebase.apps.length) firebase.initializeApp(window.GV_FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.firestore();
  } catch (error) {
    console.error("Goods fleet Firebase init:", error);
    return;
  }

  function renderOwner(vehicles) {
    const box = byId("goodsOwnerFleet");
    if (!box) return;
    box.innerHTML = window.GoVehicleGoodsFleet.renderOwnerFleetMarkup(vehicles);
  }

  function watchOwnerFleet(user) {
    if (ownerUnsubscribe) ownerUnsubscribe();
    if (!user || !has("goodsOwnerFleet")) return;
    if (workerMode()) {
      loadOwnerFleetFromWorker(user).catch(error => put("goodsVehicleStatus", "Worker वाहन यादी मिळाली नाही: " + error.message));
      return;
    }
    ownerUnsubscribe = db.collection("goodsVehicles")
      .where("ownerUid", "==", user.uid)
      .onSnapshot(snapshot => {
        const vehicles = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
          .sort((a, b) => (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
        renderOwner(vehicles);
      }, error => put("goodsVehicleStatus", "वाहने वाचता आली नाहीत: " + error.message));
  }

  async function loadOwnerFleetFromWorker(user) {
    const result = await getWorkerApi().getOwnerGoodsVehicles();
    const vehicles = (result.vehicles || []).map(vehicle => ({ ...vehicle, approvalStatus: vehicle.status }));
    renderOwner(vehicles);
  }

  async function submitGoodsVehicle(event) {
    event.preventDefault();
    if (!currentUser) { put("goodsVehicleStatus", "आधी Google Login करा."); return; }
    const button = byId("saveGoodsVehicle");
    button.disabled = true;
    try {
      const payload = window.GoVehicleGoodsFleet.buildGoodsVehiclePayload({
        vehicleType: byId("goodsVehicleType").value,
        capacity: byId("goodsVehicleCapacity").value,
        capacityUnit: byId("goodsVehicleCapacityUnit").value,
        registration: byId("goodsVehicleRegistration").value
      }, currentUser.uid);
      if (workerMode()) {
        await getWorkerApi().registerGoodsVehicle({
          registration: payload.registration, vehicleType: payload.vehicleType,
          capacityKg: payload.capacityKg, makeModel: "", bodyType: ""
        });
        byId("goodsVehicleForm").reset();
        put("goodsVehicleStatus", "मालवाहू वाहन अर्ज Worker API वर Admin कडे पाठवला.");
        await loadOwnerFleetFromWorker(currentUser);
        return;
      }
      const profile = await db.collection("users").doc(currentUser.uid).get();
      const profileData = profile.exists ? profile.data() : {};
      await db.collection("goodsVehicles").add({
        ...payload,
        ownerName: profileData.name || currentUser.displayName || "",
        ownerEmail: currentUser.email || "",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      byId("goodsVehicleForm").reset();
      byId("goodsVehicleCapacityUnit").value = "kg";
      put("goodsVehicleStatus", "वाहन अर्ज Admin कडे पाठवला. मंजुरी होईपर्यंत हे वाहन बुकिंगमध्ये दिसणार नाही.");
    } catch (error) {
      put("goodsVehicleStatus", "नोंदणी झाली नाही: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function changeAvailability(button) {
    if (!currentUser) return;
    const id = button.dataset.goodsAvailability;
    const next = button.dataset.nextAvailability;
    if (!id || !["online", "offline"].includes(next)) return;
    button.disabled = true;
    try {
      if (workerMode()) {
        await getWorkerApi().setGoodsVehicleAvailability(id, next);
        put("goodsVehicleStatus", next === "online" ? "मालवाहू वाहन Online झाले." : "मालवाहू वाहन Offline झाले.");
        await loadOwnerFleetFromWorker(currentUser);
        return;
      }
      await db.collection("goodsVehicles").doc(id).update({
        availability: next,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      put("goodsVehicleStatus", next === "online" ? "मालवाहू वाहन Online झाले." : "मालवाहू वाहन Offline झाले.");
    } catch (error) {
      put("goodsVehicleStatus", "उपलब्धता बदलता आली नाही: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  function renderAdmin(vehicles) {
    const box = byId("adminGoodsVehicles");
    if (!box) return;
    box.innerHTML = window.GoVehicleGoodsFleet.renderAdminFleetMarkup(vehicles);
  }

  async function watchAdminFleet(user) {
    if (adminUnsubscribe) adminUnsubscribe();
    if (!user || !has("adminGoodsVehicles")) return;
    const token = await user.getIdTokenResult(true);
    if (!token.claims || token.claims.admin !== true) {
      put("adminGoodsFleetStatus", "Admin परवानगी नसलेल्या खात्यास प्रवेश नाही.");
      return;
    }
    if (workerMode()) {
      loadAdminFleetFromWorker().catch(error => put("adminGoodsFleetStatus", "Worker वाहन यादी मिळाली नाही: " + error.message));
      return;
    }
    adminUnsubscribe = db.collection("goodsVehicles").onSnapshot(async snapshot => {
      const vehicles = await Promise.all(snapshot.docs.map(async document => {
        const vehicle = { id: document.id, ...document.data() };
        if (!vehicle.ownerName && vehicle.ownerUid) {
          try {
            const profile = await db.collection("users").doc(vehicle.ownerUid).get();
            if (profile.exists) vehicle.ownerName = (profile.data() || {}).name || "";
          } catch (_) {}
        }
        return vehicle;
      }));
      vehicles.sort((a, b) => {
        const pending = (b.approvalStatus === "pending") - (a.approvalStatus === "pending");
        return pending || ((b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
      });
      renderAdmin(vehicles);
      const pendingCount = vehicles.filter(vehicle => vehicle.approvalStatus === "pending").length;
      put("adminGoodsFleetStatus", "एकूण मालवाहू वाहने: " + vehicles.length + " · मंजुरी प्रलंबित: " + pendingCount);
    }, error => put("adminGoodsFleetStatus", "वाहन यादी वाचता आली नाही: " + error.message));
  }

  async function loadAdminFleetFromWorker() {
    const result = await getWorkerApi().getAdminGoodsVehicles("all");
    const vehicles = (result.vehicles || []).map(vehicle => ({ ...vehicle, approvalStatus: vehicle.status }));
    renderAdmin(vehicles);
    put("adminGoodsFleetStatus", "एकूण मालवाहू वाहने: " + vehicles.length + " · मंजुरी प्रलंबित: " + vehicles.filter(v => v.status === "pending").length);
  }

  async function reviewGoodsVehicle(button) {
    if (!currentUser) return;
    const id = button.dataset.vehicleId;
    const action = button.dataset.goodsReview;
    let reason = "";
    if (action === "reject") {
      reason = window.prompt("वाहन अर्ज नाकारण्याचे कारण लिहा:");
      if (reason === null) return;
      if (!reason.trim()) { put("adminGoodsFleetStatus", "Reject करण्यासाठी कारण आवश्यक आहे."); return; }
    }
    button.disabled = true;
    try {
      if (workerMode()) {
        await getWorkerApi().reviewGoodsVehicle(id, { decision: action === "approve" ? "approved" : "rejected", reason });
        put("adminGoodsFleetStatus", action === "approve" ? "वाहन मंजूर केले." : "वाहन अर्ज नाकारला.");
        await loadAdminFleetFromWorker();
        return;
      }
      const update = window.GoVehicleGoodsFleet.buildGoodsVehicleReviewUpdate(action, currentUser.uid, reason);
      update.reviewedAt = firebase.firestore.FieldValue.serverTimestamp();
      await db.collection("goodsVehicles").doc(id).update(update);
      put("adminGoodsFleetStatus", action === "approve" ? "वाहन मंजूर केले." : "वाहन अर्ज नाकारला.");
    } catch (error) {
      put("adminGoodsFleetStatus", "मंजुरी अपडेट झाली नाही: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  if (has("goodsVehicleForm")) byId("goodsVehicleForm").addEventListener("submit", submitGoodsVehicle);
  if (has("goodsOwnerFleet")) byId("goodsOwnerFleet").addEventListener("click", event => {
    const button = event.target.closest("[data-goods-availability]");
    if (button) changeAvailability(button);
  });
  if (has("adminGoodsVehicles")) byId("adminGoodsVehicles").addEventListener("click", event => {
    const button = event.target.closest("[data-goods-review]");
    if (button) reviewGoodsVehicle(button);
  });

  auth.onAuthStateChanged(async user => {
    currentUser = user;
    if (has("goodsVehicleForm")) {
      if (user) watchOwnerFleet(user);
      else {
        if (ownerUnsubscribe) ownerUnsubscribe();
        ownerUnsubscribe = null;
        renderOwner([]);
        put("goodsVehicleStatus", "मालवाहू वाहन नोंदणीसाठी Google Login करा.");
      }
    }
    if (has("adminGoodsVehicles")) {
      if (user) await watchAdminFleet(user);
      else {
        if (adminUnsubscribe) adminUnsubscribe();
        adminUnsubscribe = null;
        renderAdmin([]);
        put("adminGoodsFleetStatus", "Admin Login करा.");
      }
    }
  });
})();
