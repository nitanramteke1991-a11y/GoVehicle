# GoVehicle Flutter Version 2

ही नवीन Flutter आवृत्ती जुन्या वेब पोर्टल्सना न बदलता स्वतंत्र `flutter_mobile/` फोल्डरमध्ये तयार होत आहे.

## तीन स्वतंत्र Android Apps
- Customer: `in.govehicle.customer`
- Driver / Vehicle Owner: `in.govehicle.driver`
- Admin: `in.govehicle.admin`

सध्या हा पहिला UI foundation आहे. Firebase Google Login, Firestore booking flow, Maps/live tracking आणि Razorpay सुरक्षित server integration पुढील टप्प्यांत जोडायचे आहेत. Razorpay secret किंवा Firebase service-account key APK किंवा सार्वजनिक repository मध्ये ठेवायची नाही.

## मोबाईलवरून APK
GitHub Actions मधील **GoVehicle Flutter APKs** workflow चालवून तिन्ही APK artifacts तयार करता येतील. Build पूर्ण झाल्यावर Actions run मधील Artifacts विभागातून APK डाउनलोड करता येतील.
