'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const rcon = require('../src/rcon');
const keys = require('../src/keys');

// Servidor RCON falso: contraseña «secreta», responde «Hecho: <comando>».
function fakeServer() {
  return new Promise(resolve => {
    const server = net.createServer(socket => {
      let buffer = Buffer.alloc(0);
      socket.on('data', chunk => {
        const { packets, rest } = rcon.parse(Buffer.concat([buffer, chunk])); buffer = rest;
        for (const item of packets) {
          if (item.type === 3) socket.write(rcon.packet(item.body === 'secreta' ? item.id : -1, 2, ''));
          else socket.write(rcon.packet(item.id, 0, `Hecho: ${item.body}`));
        }
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('RCON: autentica, ejecuta comandos y reutiliza la conexión', async () => {
  const server = await fakeServer(), port = server.address().port;
  const responses = await rcon.run({ host: '127.0.0.1', port, password: 'secreta' }, ['/say hola', 'give @a diamond 1']);
  assert.deepEqual(responses, ['Hecho: say hola', 'Hecho: give @a diamond 1']);
  assert.equal(await rcon.test({ host: '127.0.0.1', port, password: 'secreta' }), true);
  await assert.rejects(rcon.run({ host: '127.0.0.1', port, password: 'mala' }, ['say x']), /Contraseña RCON incorrecta/);
  rcon.closeAll(); server.close();
});

test('RCON: valida datos y avisa si no hay servidor', async () => {
  await assert.rejects(rcon.run({ host: 'bad host!', port: 25575, password: 'x' }, ['say']), /dirección/);
  await assert.rejects(rcon.run({ host: '127.0.0.1', port: 1, password: 'x' }, ['say']), /rechazó|conectar/);
  rcon.closeAll();
});

test('teclas: solo códigos admitidos', async () => {
  assert.equal(keys.encode('KeyW'), '87:0:0');
  assert.throws(() => keys.encode('rm'), /no admitida/);
  if (process.platform !== 'win32') await assert.rejects(keys.press({ steps: [['F5']] }), /Windows/);
  await assert.rejects(keys.press({ steps: [['nada']] }), /admitidas/);
});
