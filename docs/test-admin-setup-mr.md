# GoVehicle TEST Admin Claim Setup (मराठी)

ही प्रक्रिया **फक्त** `govehicle-test` Firebase प्रोजेक्टसाठी आहे. Production project `govehicle-911c0` वर ही स्क्रिप्ट चालणार नाही.

## आधी तपासा

- Test Firebase Authentication मध्ये `nitanramteke1991@gmail.com` ने किमान एकदा Google Login केलेले असावे.
- चालवणाऱ्या Google खात्याला `govehicle-test` project मध्ये Firebase Authentication Admin (किंवा समतुल्य User custom claims set करण्याची) IAM permission असावी.
- Service Account JSON, private key, password किंवा OTP GitHub/ChatGPT मध्ये paste करू नका.

## Google Cloud Shell मधून चालवा

1. https://console.cloud.google.com/ उघडा आणि **govehicle-test** project निवडा.
2. Cloud Shell सुरू करा.
3. खालील commands चालवा:

```bash
git clone https://github.com/nitanramteke1991-a11y/GoVehicle.git
cd GoVehicle
npm install
gcloud auth application-default login
export GOOGLE_CLOUD_PROJECT=govehicle-test
node scripts/set-test-admin.js
```

4. Script मध्ये project आणि Admin email स्पष्टपणे निश्चित आहेत. ती user UID स्वतः Firebase Authentication मधून शोधते आणि आधीचे custom claims जपून `admin: true` जोडते.
5. यशस्वी झाल्यावर Admin Test App मधून Sign out करा आणि पुन्हा त्याच Gmail ने Sign in करा. Custom claim नवीन ID token मध्ये यावा यासाठी पुन्हा login आवश्यक आहे.

## चाचणी

```bash
npm test
```

Production Firebase वर Admin claim देण्यासाठी ही TEST script वापरू नका. Production साठी स्वतंत्र, स्पष्ट मंजुरी आणि वेगळी प्रक्रिया आवश्यक आहे.
