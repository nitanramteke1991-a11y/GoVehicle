// GoVehicle environment selector.
// Add the Firebase Console Web Push certificate public key here before enabling background SOS push.
window.GV_FIREBASE_VAPID_KEY = window.GV_FIREBASE_VAPID_KEY || "BNFxLS5oVnmZiTygAmoE0TOA_fK1p7F-BwPVni9xHNM_enF_fcssN0xHm0hyjT4fzSPd49MqlFYFRR1VNa_2mW4";
// Test mode is opt-in via ?mode=test and NEVER falls back to production.
(function () {
  const params = new URLSearchParams(window.location.search);
  const testMode = params.get("mode") === "test";
  window.GV_ENVIRONMENT = testMode ? "test" : "live";
  window.GV_FIREBASE_CONFIG = testMode
    ? (window.GV_TEST_FIREBASE_CONFIG || null)
    : {"apiKey":"AIzaSyC2anPZuFPXbpBwxG4x8VesS_wEHfnnGcw","authDomain":"govehicle-911c0.firebaseapp.com","projectId":"govehicle-911c0","storageBucket":"govehicle-911c0.firebasestorage.app","messagingSenderId":"88374430246","appId":"1:88374430246:web:75365946694cc367e174e7"};
  window.GV_FIREBASE_READY = Boolean(
    window.GV_FIREBASE_CONFIG &&
    window.GV_FIREBASE_CONFIG.apiKey &&
    window.GV_FIREBASE_CONFIG.projectId &&
    window.GV_FIREBASE_CONFIG.appId &&
    !String(window.GV_FIREBASE_CONFIG.apiKey).includes("PASTE_") &&
    !String(window.GV_FIREBASE_CONFIG.projectId).startsWith("YOUR-") &&
    !String(window.GV_FIREBASE_CONFIG.appId).includes("PASTE_")
  );
})();
