// Dev-server proxy: /api and the SignalR hub (WebSocket) go to the backend's
// HTTP endpoint. API_PROXY_TARGET overrides it (the e2e lane runs its own server
// on another port so it never collides with a dev stack on :5000).
const target = process.env.API_PROXY_TARGET ?? 'http://localhost:5000';

export default {
  '/api': { target, secure: false, changeOrigin: true },
  '/hubs': { target, secure: false, ws: true, changeOrigin: true },
};
