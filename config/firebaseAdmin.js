const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const fs = require('fs');
const path = require('path');

let messaging = null;
const keyPath = path.join(__dirname, 'serviceAccountKey.json');

if (!getApps().length) {
  if (fs.existsSync(keyPath)) {
    const serviceAccount = require(keyPath);
    initializeApp({
      credential: cert(serviceAccount),
    });
    messaging = getMessaging();
    console.log('✅ Firebase Admin initialized');
  } else {
    console.warn('⚠️ serviceAccountKey.json not found in config/ — FCM push notifications disabled.');
  }
} else {
  messaging = getMessaging();
}

module.exports = { messaging };