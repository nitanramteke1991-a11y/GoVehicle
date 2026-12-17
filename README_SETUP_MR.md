# GoVehicle – Firebase जोडणी (मराठी)
ही repository आता तीन स्वतंत्र वेब पोर्टल देते:
- Customer: /customer.html
- Driver / Vehicle Owner: /driver.html
- Admin: /admin.html

## आवश्यक Firebase सेटअप
हा प्रकल्प NiMo Firebase पासून स्वतंत्र ठेवायचा आहे. स्वतंत्र Firebase project "GoVehicle" वापरा.

1. https://console.firebase.google.com/ उघडा आणि GoVehicle project निवडा/तयार करा.
2. Authentication > Sign-in method > Google provider Enable करा.
3. Firestore Database तयार करा (Production mode).
4. Project settings > Your apps > Web app मध्ये Web App नोंदवा.
5. Firebase Web App config repository मधील firebase-config.js मध्ये आधीच जोडलेला आहे; Project settings मधील config शी तो जुळतो याची खात्री करा. Firebase web apiKey हा client config आहे; Service Account private key किंवा Razorpay secret कधीही येथे ठेवू नका.
6. Firestore Rules मधील firestore.rules मजकूर Firebase Console > Firestore > Rules मध्ये Publish करा.
7. Authentication > Settings > Authorized domains मध्ये `nitanramteke1991-a11y.github.io` जोडा. Customer आणि Driver पोर्टलवर Google Sign-In वापरून चाचणी करा.

## Admin access (महत्त्वाचे)
Admin account ला browser मधून signup करून admin role देऊ नका. Firebase Admin SDK वापरून trusted server/Cloud Shell मधून Admin custom claim सेट करा:
```js
await getAuth().setCustomUserClaims("ADMIN_USER_UID", { admin: true });
```
त्यानंतर Admin खात्यातून sign out/in करा. ADMIN_USER_UID हा Firebase Authentication मधील त्या खात्याचा UID आहे. Service Account private key browser किंवा GitHub public repository मध्ये ठेवू नका.

## सध्याची मर्यादा
Firebase config रिकामी असेपर्यंत login, shared bookings, driver assignment आणि Admin reports चालणार नाहीत. Firebase जोडल्यावरच सर्व उपकरणांमध्ये डेटा sync होईल. GPS/नकाशा Customer portal मध्ये OpenStreetMap + browser geolocation वापरतो. Payment gateway, live driver tracking, fare calculation, push notifications आणि Play Store APK या पुढील स्वतंत्र कामाच्या गोष्टी आहेत.

## Google Login जोडणी
- Customer, Driver आणि Admin तिन्ही पोर्टलवर Google Sign-In redirect वापरला आहे.
- Firebase Console > Authentication > Settings > Authorized domains मध्ये `nitanramteke1991-a11y.github.io` जोडलेले असावे.
- Google provider Authentication > Sign-in method मध्ये Enabled असावा.
- Customer आणि Driver साठी वेगवेगळे Google accounts वापरा; पहिल्या लॉगिनवेळी संबंधित role profile तयार होतो.
- Admin साठी Google login पुरेसा नाही: trusted Firebase Admin SDK मधून संबंधित UID ला `admin: true` custom claim देणे आवश्यक आहे.
- `firebase-config.js` मध्ये GoVehicle Web App config आहे. Web API key ही browser client config असते; Service Account private key कधीही GitHub मध्ये ठेवू नका.


## TEST Admin Custom Claim (मराठी)
अलग Test Admin claim सेट करण्यासाठी [`docs/test-admin-setup-mr.md`](docs/test-admin-setup-mr.md) मधील Cloud Shell पायऱ्या वापरा. ही प्रक्रिया फक्त `govehicle-test` साठी आहे.
