// GoVehicle साठी स्वतंत्र Firebase project वापरा. NiMo project/config येथे वापरू नका.
// Firebase Console > Project settings > Your apps > Web app मधील config येथे भरा.
window.GV_FIREBASE_CONFIG = {apiKey:"",authDomain:"",projectId:"",storageBucket:"",messagingSenderId:"",appId:""};
window.GV_FIREBASE_READY = Boolean(window.GV_FIREBASE_CONFIG.apiKey && window.GV_FIREBASE_CONFIG.projectId && window.GV_FIREBASE_CONFIG.appId);