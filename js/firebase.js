
// Import Firebase SDKs
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// Your Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCxT2j5-HureLSTWa1pwLHw0vnnklX0ezk",
  authDomain: "dinkcam.firebaseapp.com",
  databaseURL: "https://dinkcam-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "dinkcam",
  storageBucket: "dinkcam.firebasestorage.app",
  messagingSenderId: "550738137204",
  appId: "1:550738137204:web:e4c1c6a036e0b8cb6fc121",
  measurementId: "G-0MLCGQZWF5"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Authentication
export const auth = getAuth(app);

// Initialize Realtime Database
export const database = getDatabase(app);

// Initialize Analytics (optional)
export const analyticsPromise = isSupported()
  .then((supported) => {
    return supported ? getAnalytics(app) : null;
  })
  .catch(() => null);

// Export Firebase app
export { app };