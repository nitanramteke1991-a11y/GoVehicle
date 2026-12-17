# GoVehicle SOS SMS setup (MSG91)

The SOS record is written to Firestore first. A Firebase Cloud Function then asks MSG91 to send an SMS to the saved Emergency Contact. The MSG91 auth key is stored as a Firebase Secret and is never shipped to the browser.

## 1. MSG91 account setup

1. Create/verify a MSG91 account and complete the required business/KYC setup.
2. In the India DLT portal, register an approved sender/header and an emergency-alert content template as applicable to your telecom operator.
3. In MSG91 > SMS > Templates, create a Flow using the exact DLT-approved message and mapped sender ID.
4. Use these three variables in this exact order:
   - VAR1: GoVehicle account holder name
   - VAR2: Customer or Driver
   - VAR3: Google Maps location URL (or GPS-unavailable text)
5. Copy the MSG91 Flow Template ID. Do not paste the Auth Key into GitHub, chat, or frontend files.

Suggested template wording to submit for approval (must be approved by DLT before use):
"GO VEHICLE SOS: {{VAR1}} ({{VAR2}}) may need urgent assistance. Last known location: {{VAR3}}. Please contact them and local emergency services if required."

The final wording and variable syntax must match the approved DLT template and the variables configured in MSG91. Do not send test alerts to real emergency contacts without their consent.

## 2. Firebase setup

From the repository root, with Firebase CLI logged into the GoVehicle Firebase project:

```sh
firebase use govehicle-911c0
firebase functions:secrets:set MSG91_AUTHKEY
```

Enter the MSG91 Auth Key only at the secure CLI prompt. Then set the non-secret Flow ID:

```sh
firebase functions:config:set # Not required; Flow ID is supplied as a deploy parameter
```

Set the Flow ID for deployment by adding a Firebase parameter value when prompted for MSG91_TEMPLATE_ID, or configure it in the Firebase Functions parameter configuration. Then deploy:

```sh
firebase deploy --only functions:notifyEmergencyContactOnSos
```

The first deploy may prompt for the non-secret MSG91_TEMPLATE_ID parameter. Enter the MSG91 Flow Template ID from the verified template in the MSG91 dashboard.

## 3. Verify safely

Use a consenting test number controlled by the project owner, create a test SOS document, and confirm:
- Firestore Admin queue receives the SOS.
- The alert document changes smsStatus from sending to sent (or failed with a diagnostic).
- MSG91 delivery reports show the SMS result.

A provider "success" response means MSG91 accepted the request; it does not guarantee handset delivery. SMS can be delayed or blocked by carrier rules. SOS is not a replacement for calling India's emergency number 112.

## 4. Important limitations

- MSG91 billing, sender/header approval, DLT template approval and account credentials are controlled by the project owner.
- This function sends an SMS request only when a valid Emergency Contact number is saved.
- The function uses an at-most-once claim to reduce duplicate SMS on retried Firestore events. A process crash after the provider accepts the SMS but before Firestore is updated can still require manual review.
- Admin dashboard alerts remain available in-app. Browser push to Admin needs a separate FCM web-push setup (VAPID key, service worker, and registered Admin device tokens); it is not enabled by this SMS function.
