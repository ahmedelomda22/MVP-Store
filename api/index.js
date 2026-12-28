const server = require('../server');

module.exports = (req, res) => {
  const listeners = server.listeners('request');
  const handler = listeners[listeners.length - 1];
  return handler(req, res);
};
