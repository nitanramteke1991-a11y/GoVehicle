// GoVehicle Firebase Web App configuration
// This web API key is a public client identifier, not a password or service-account secret.
// Restrict the key to your deployed domains in Google Cloud Console API credentials.
window.GV_FIREBASE_CONFIG = {
  apiKey: "AIzaSyC2anPZuFPXbpBwxG4x8VesS_wEHfnnGcw",
  authDomain: "govehicle-911c0.firebaseapp.com",
  projectId: "govehicle-911c0",
  storageBucket: "govehicle-911c0.firebasestorage.app",
  messagingSenderId: "88374430246",
  appId: "1:88374430246:web:75365946694cc367e174e7"
};
window.GV_FIREBASE_READY = Boolean(
  window.GV_FIREBASE_CONFIG.apiKey &&
  window.GV_FIREBASE_CONFIG.projectId &&
  window.GV_FIREBASE_CONFIG.appId
);
