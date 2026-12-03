// =========================================================
// CONFIGURACIÓN
// =========================================================

// Datos de tu proyecto de Firebase (no son secretos: la seguridad
// la ponen las reglas de Firestore, ver firestore.rules).
export const firebaseConfig = {
  apiKey: "AIzaSyAWgTDHLwqfvKTkVJZ5ucLyor9txInjLxE",
  authDomain: "forms-trisuit.firebaseapp.com",
  projectId: "forms-trisuit",
  storageBucket: "forms-trisuit.firebasestorage.app",
  messagingSenderId: "915562159728",
  appId: "1:915562159728:web:63fbf4303c938fa3f0deb5"
};

// Correo(s) con acceso al panel de administrador.
// ⚠️ Pon aquí TU correo y el mismo en firestore.rules.
export const ADMIN_EMAILS = [
  "tu-correo@ejemplo.com"
];
