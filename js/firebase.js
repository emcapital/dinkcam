// Firebase setup for DinkCam (loaded straight from Google's CDN, no bundler needed)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-analytics.js";

const firebaseConfig = {
  apiKey: "AIzaSyCxT2j5-HureLSTWa1pwLHw0vnnklX0ezk",
  authDomain: "dinkcam.firebaseapp.com",
  databaseURL: "https://dinkcam-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "dinkcam",
  storageBucket: "dinkcam.firebasestorage.app",
  messagingSenderId: "550738137204",
  appId: "1:550738137204:web:e4c1c6a036e0b8cb6fc121",
  measurementId: "G-0MLCGQZWF5",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Analytics only works on http(s) pages, so skip it quietly anywhere else
isSupported().then((ok) => { if (ok) getAnalytics(app); }).catch(() => {});