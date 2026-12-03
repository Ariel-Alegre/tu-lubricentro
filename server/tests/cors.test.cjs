const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
process.env.admin_panel = 'root@example.test';
process.env.admin_password = 'test-only-password';
process.env.ADMIN_JWT_SECRET = 'test-only-cors-secret';
const app = require('../src/app');

test('CORS: OPTIONS permite Authorization y PATCH antes de autenticar rutas privadas', async () => {
  for (const origin of ['https://tulubricentro.com', 'https://www.tulubricentro.com', 'http://localhost:3000']) {
    for (const [path, method] of [['/api/admin/lubricentros', 'GET'], ['/api/admin/lubricentros/ejemplo/estado', 'PATCH'], ['/api/tenant/el-cano/products', 'POST'], ['/api/tenant/login', 'POST']]) {
      const response = await request(app).options(path).set('Origin', origin).set('Access-Control-Request-Method', method).set('Access-Control-Request-Headers', 'authorization,content-type');
      assert.equal(response.status, 204, `${origin} ${path}`);
      assert.equal(response.headers['access-control-allow-origin'], '*');
      assert.match(response.headers['access-control-allow-methods'], /PATCH/);
      assert.match(response.headers['access-control-allow-headers'], /Authorization/);
      assert.equal(response.headers['access-control-allow-credentials'], undefined);
    }
  }
});

test('CORS: los errores de acceso siguen protegidos y son legibles desde el cliente', async () => {
  const unauthorized = await request(app).get('/api/admin/lubricentros').set('Origin', 'https://tulubricentro.com');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers['access-control-allow-origin'], '*');
  const invalidLogin = await request(app).post('/api/admin/login').set('Origin', 'https://tulubricentro.com').send({ email: 'root@example.test', password: 'incorrecta' });
  assert.equal(invalidLogin.status, 401);
  assert.equal(invalidLogin.headers['access-control-allow-origin'], '*');
});
