# GoVehicle Driver Android App — प्रारंभिक आवृत्ती

ही स्वतंत्र Kotlin Android App आहे. Customer आणि Admin Web Apps तसेच विद्यमान Firebase collections वापरते.

## Firebase Android जोडणी

1. Firebase Console मध्ये सुरुवातीला फक्त `govehicle-test` प्रकल्प उघडा.
2. Android app जोडा: package name `in.govehicle.driver`.
3. Debug SHA-1 आणि नंतर Release SHA-1 Firebase मध्ये नोंदवा.
4. Firebase मधून Android `google-services.json` डाउनलोड करून `android-driver/app/google-services.json` येथे ठेवा.
5. Firebase Authentication मध्ये Google provider enabled असावा.
6. Web OAuth client ID घेऊन `app/src/main/res/values/strings.xml` मधील `google_web_client_id` बदला.
7. Production Firebase config सध्या जोडू नका.

## Build

Android Studio मध्ये `android-driver` फोल्डर उघडा. JDK 17 आणि Android SDK Platform 35 वापरा. Gradle sync करून `:app:assembleDebug` चालवा.

## सध्याची कार्यक्षमता

- Google Sign-In द्वारे Firebase Authentication.
- Firestore मधील `users/{uid}` प्रोफाइलवरून Admin-approved Driver तपासणी.
- Location Foreground Service आणि कायम Notification.
- फक्त `assignedDriverId == uid` आणि `status == started` असलेल्या bookings साठी GPS update.
- कोणतीही started Trip नसेल तर location updates थांबतात.

## Android परवानग्या आणि मर्यादा

App दिसत असताना Precise Location आणि Android 13+ Notification permission मागते. Location foreground service app visible असताना सुरू होते; त्यानंतर screen lock/background मध्ये चालू राहू शकते. Android OEM battery restrictions, user force-stop, permission revoke किंवा device shutdown यामुळे tracking थांबू शकते. Force-stop नंतर आपोआप सुरू होण्याची हमी नाही. Background location permission सध्या मागितली जात नाही.

ही पहिली native tracking scaffold आहे; APK अजून तयार किंवा मोबाईलवर पडताळलेली नाही. Booking accept/start/complete UI, native map/navigation, push notifications आणि production release signing पुढील टप्प्यांत जोडायचे आहेत. सुरुवातीची चाचणी Test Firebase project मध्येच करा.
