# GoVehicle – Firebase जोडणी (मराठी)
ही repository आता तीन स्वतंत्र वेब पोर्टल देते:
- Customer: /customer.html
- Driver / Vehicle Owner: /driver.html
- Admin: /admin.html

## आवश्यक Firebase सेटअप
हा प्रकल्प NiMo Firebase पासून स्वतंत्र ठेवायचा आहे. स्वतंत्र Firebase project "GoVehicle" वापरा.

1. https://console.firebase.google.com/ उघडा आणि GoVehicle project निवडा/तयार करा.
2. Authentication > Sign-in method > Email/Password Enable करा.
3. Firestore Database तयार करा (Production mode).
4. Project settings > Your apps > Web app मध्ये Web App नोंदवा.
5. Firebase config मधील apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId ही सहा मूल्ये repository मधील firebase-config.js मध्ये भरा. Firebase web apiKey हा client config आहे; Service Account private key किंवा Razorpay secret कधीही येथे ठेवू नका.
6. Firestore Rules मधील firestore.rules मजकूर Firebase Console > Firestore > Rules मध्ये Publish करा.
7. GitHub Pages deploy झाल्यावर Customer आणि Driver portal मध्ये Email/Password खाते तयार करून चाचणी करा.

## Admin access (महत्त्वाचे)
Admin account ला browser मधून signup करून admin role देऊ नका. Firebase Admin SDK वापरून trusted server/Cloud Shell मधून Admin custom claim सेट करा:
```js
await getAuth().setCustomUserClaims("ADMIN_USER_UID", { admin: true });
```
त्यानंतर Admin खात्यातून sign out/in करा. ADMIN_USER_UID हा Firebase Authentication मधील त्या खात्याचा UID आहे. Service Account private key browser किंवा GitHub public repository मध्ये ठेवू नका.

## सध्याची मर्यादा
Firebase config रिकामी असेपर्यंत login, shared bookings, driver assignment आणि Admin reports चालणार नाहीत. Firebase जोडल्यावरच सर्व उपकरणांमध्ये डेटा sync होईल. GPS/नकाशा Customer portal मध्ये OpenStreetMap + browser geolocation वापरतो. Payment gateway, live driver tracking, fare calculation, push notifications आणि Play Store APK या पुढील स्वतंत्र कामाच्या गोष्टी आहेत.
