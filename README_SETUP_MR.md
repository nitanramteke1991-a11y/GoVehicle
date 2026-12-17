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

## सध्याची स्थिती आणि मर्यादा
- Customer, Driver आणि Admin पोर्टलसाठी स्वतंत्र PWA install manifests तयार आहेत.
- Customer मध्ये Share Ride आणि परतीच्या प्रवासासाठी तारीख/वेळेनुसार उपलब्ध गाड्या शोधता येतात. निवडलेल्या वेळेच्या 2 तास आधी/नंतरच्या गाड्याही शोधात येतात.
- गाडी/सीट उपलब्ध नसेल तर ग्राहक scheduled return-ride booking विनंती पाठवू शकतो. Online आणि Admin-मंजूर चालकांना Driver App मधील उपलब्ध बुकिंग यादीत ती live दिसते.
- GPS live tracking आणि fare estimate चे विद्यमान modules उपलब्ध आहेत.
- Razorpay/payment gateway, SOS, OTP trip verification, driver payouts, push notifications, full KYC/document expiry, आणि Play Store साठी स्वतंत्र Android APK हे पुढील विकास टप्पे आहेत.
- Firebase config, Google Sign-In domains आणि Firestore Rules योग्यरित्या सेट व Publish केले नसतील तर प्रत्यक्ष login/booking चालणार नाही. PWA shell offline उघडू शकतो; live booking, GPS sync आणि Firebase data साठी internet आवश्यक आहे.

## मोबाईलमध्ये PWA Install करण्याच्या पायऱ्या
1. Android मोबाईलवर Chrome उघडा आणि HTTPS GoVehicle GitHub Pages लिंक उघडा.
2. Customer साठी `customer.html`, Driver साठी `driver.html`, Admin साठी `admin.html` उघडा.
3. Browser मध्ये उपलब्ध `GoVehicle Install करा` बटण दाबा; किंवा Chrome ⋮ > Install app / Add to Home screen निवडा.
4. तिन्ही पोर्टल स्वतंत्र PWA म्हणून Install करता येतात. Admin PWA फक्त अधिकृत Admin खात्याने वापरा.

## Google Login जोडणी
- Customer, Driver आणि Admin तिन्ही पोर्टलवर Google Sign-In redirect वापरला आहे.
- Firebase Console > Authentication > Settings > Authorized domains मध्ये `nitanramteke1991-a11y.github.io` जोडलेले असावे.
- Google provider Authentication > Sign-in method मध्ये Enabled असावा.
- Customer आणि Driver साठी वेगवेगळे Google accounts वापरा; पहिल्या लॉगिनवेळी संबंधित role profile तयार होतो.
- Admin साठी Google login पुरेसा नाही: trusted Firebase Admin SDK मधून संबंधित UID ला `admin: true` custom claim देणे आवश्यक आहे.
- `firebase-config.js` मध्ये GoVehicle Web App config आहे. Web API key ही browser client config असते; Service Account private key कधीही GitHub मध्ये ठेवू नका.


## TEST Admin Custom Claim (मराठी)
अलग Test Admin claim सेट करण्यासाठी [`docs/test-admin-setup-mr.md`](docs/test-admin-setup-mr.md) मधील Cloud Shell पायऱ्या वापरा. ही प्रक्रिया फक्त `govehicle-test` साठी आहे.
