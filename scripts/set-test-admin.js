"use strict";

// One-time bootstrap for the isolated GoVehicle TEST Firebase project only.
// Never put service-account credentials in this repository.
const EXPECTED_PROJECT_ID = "govehicle-test";
const ADMIN_EMAIL = "nitanramteke1991@gmail.com";

async function main() {
  const activeProject =
    process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;

  if (activeProject !== EXPECTED_PROJECT_ID) {
    throw new Error(
      'Refusing to continue: set GOOGLE_CLOUD_PROJECT=govehicle-test. ' +
      'This script is restricted to the GoVehicle TEST project.'
    );
  }

  const { applicationDefault, initializeApp } = require("firebase-admin/app");
  const { getAuth } = require("firebase-admin/auth");

  const app = initializeApp({
    credential: applicationDefault(),
    projectId: EXPECTED_PROJECT_ID
  });

  if (app.options.projectId !== EXPECTED_PROJECT_ID) {
    throw new Error("Firebase project mismatch; no claims were changed.");
  }

  const auth = getAuth(app);
  const user = await auth.getUserByEmail(ADMIN_EMAIL);
  const existingClaims = user.customClaims || {};

  await auth.setCustomUserClaims(user.uid, {
    ...existingClaims,
    admin: true
  });

  const verifiedUser = await auth.getUser(user.uid);
  if (!verifiedUser.customClaims || verifiedUser.customClaims.admin !== true) {
    throw new Error("Admin claim verification failed.");
  }

  console.log("TEST Admin claim successfully set.");
  console.log("Project: " + EXPECTED_PROJECT_ID);
  console.log("Admin email: " + ADMIN_EMAIL);
  console.log("UID: " + user.uid);
  console.log("Now sign out and sign in again in the Admin Test App.");
}

main().catch((error) => {
  console.error("TEST Admin setup failed: " + error.message);
  process.exitCode = 1;
});
