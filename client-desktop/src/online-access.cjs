const { io } = require('socket.io-client');

// Una única conexión por instalación. Nunca transmite productos ni ventas locales.
function connectOnlineAccess({ origin, token, sync, socketFactory = io }) {
  const socket = socketFactory(`${origin}/desktop`, {
    auth: { token }, transports: ['websocket'], autoConnect: false,
    reconnectionDelay: 1000, reconnectionDelayMax: 30000,
  });
  socket.on('desktop:access', (access) => {
    if (typeof access?.available !== 'boolean' || typeof access?.historyEnabled !== 'boolean') return;
    sync.applyAccess(access);
  });
  socket.on('connect_error', (error) => {
    if ([401, 403].includes(error.data?.status)) {
      sync.applyAccess({ available: false, historyEnabled: false });
      socket.disconnect();
    }
  });
  socket.connect();
  return () => { socket.removeAllListeners(); socket.disconnect(); };
}
module.exports = { connectOnlineAccess };
