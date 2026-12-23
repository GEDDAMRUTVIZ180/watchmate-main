const envUrl = import.meta.env.VITE_SIGNALING_URL;
const isDeadExampleUrl =
  typeof envUrl === 'string' && envUrl.includes('watchmate-backend.onrender.com');

export const SIGNALING_SERVER_URL =
  (!isDeadExampleUrl && envUrl) ||
  (import.meta.env.PROD
    ? 'https://watchmate-main.onrender.com'
    : 'http://localhost:8080');
