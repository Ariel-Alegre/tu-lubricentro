const express = require('express');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const morgan = require('morgan');
const cors = require('cors');
const routes = require('./routes/index.js');

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const server = express();

server.name = 'API';

// Antes de parsers y autenticación: OPTIONS no debe exigir un token de sesión.
// El cliente estático usa Authorization, sin cookies entre dominios.
server.use(cors({
  origin: '*',
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization'],
  credentials: false,
  maxAge: 600,
  optionsSuccessStatus: 204,
}));
server.use(bodyParser.urlencoded({ extended: true, limit: '64kb', parameterLimit: 100 }));
// Las importaciones grandes usan un flujo por filas; el resto del JSON queda acotado.
server.use(bodyParser.json({ limit: '8mb' }));
server.use(cookieParser());
server.use(morgan('dev', { skip: (req) => req.originalUrl.startsWith('/api/history/') }));
server.get('/health', (req, res) => res.json({ status: 'ok' }));
server.use('/', routes);

// Error catching endware.
server.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || 500;
  const message = err.message || err;
  console.error(err);
  res.status(status).send(message);
});

module.exports = server;
