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



import admin from "firebase-admin";
import fs from "fs";
import path from "path";

let serviceAccount = null;

function loadServiceAccount() {
  // 1. Primary: JSON string stored in Vercel / server Environment Variables
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      const parsed = JSON.parse(raw);

      // Fix escaped newlines in private_key if present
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

  // 2. Fallback: Local JSON file (only if present on disk)
  const localPath = path.resolve(process.cwd(), "serviceAccountKey.json");
  if (fs.existsSync(localPath)) {
    return JSON.parse(fs.readFileSync(localPath, "utf8"));
  }

  return null;
}

if (!admin.apps.length) {
  serviceAccount = loadServiceAccount();

  if (serviceAccount) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } else {
    console.warn(
      "[firebaseAdmin] No service account found. Set FIREBASE_SERVICE_ACCOUNT in Vercel env."
    );
  }
}

export default admin;