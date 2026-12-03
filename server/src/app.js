const express = require('express');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const morgan = require('morgan');
const routes = require('./routes/index.js');

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const server = express();

server.name = 'API';


server.use(bodyParser.urlencoded({ extended: true, limit: '64kb', parameterLimit: 100 }));
// Admite las planillas de 1000 productos y evita procesar cuerpos de hasta 50 MB.
server.use(bodyParser.json({ limit: '8mb' }));
server.use(cookieParser());
server.use(morgan('dev', { skip: (req) => req.originalUrl.startsWith('/api/history/') }));
server.use((req, res, next) => {
  
  res.header('Access-Control-Allow-Origin', '*'); // update to match the domain you will make the request from
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
  next();
});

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
