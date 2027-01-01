// const { initializeApp, cert, getApps } = require('firebase-admin/app');
// const { getMessaging } = require('firebase-admin/messaging');
// const fs = require('fs');
// const path = require('path');

// let messaging = null;
// const keyPath = path.join(__dirname, 'serviceAccountKey.json');

// if (!getApps().length) {
//   if (fs.existsSync(keyPath)) {
//     const serviceAccount = require(keyPath);
//     initializeApp({
//       credential: cert(serviceAccount),
//     });
//     messaging = getMessaging();
//     console.log('✅ Firebase Admin initialized');
//   } else {
//     console.warn('⚠️ serviceAccountKey.json not found in config/ — FCM push notifications disabled.');
//   }
// } else {
//   messaging = getMessaging();
// }

// module.exports = { messaging };


const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");
const fs = require("fs");
const path = require("path");

let messaging = null;
const keyPath = path.join(__dirname, "serviceAccountKey.json");

function loadServiceAccount() {
  // 1. Primary: Vercel / server Environment Variable
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      const parsed = JSON.parse(raw);

      if (parsed.private_key) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
      }
      return parsed;
    } catch (err) {
      throw new Error(
        `Invalid FIREBASE_SERVICE_ACCOUNT JSON in env: ${err.message}`
      );
    }
  }

  // 2. Fallback: Local JSON file
  if (fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, "utf8"));
  }

  return null;
}

if (!getApps().length) {
  const serviceAccount = loadServiceAccount();

  if (serviceAccount) {
    initializeApp({
      credential: cert(serviceAccount),
    });
    messaging = getMessaging();
    console.log("✅ Firebase Admin initialized");
  } else {
    console.warn(
      "⚠️ FIREBASE_SERVICE_ACCOUNT env var or serviceAccountKey.json not found — FCM push notifications disabled."
    );
  }
} else {
  messaging = getMessaging();
}

module.exports = { messaging };