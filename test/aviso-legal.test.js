'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = require('../package.json');

test('el aviso legal viaja con la app y queda junto al programa instalado', () => {
  const text = fs.readFileSync(path.join(root, 'AVISO_LEGAL.txt'), 'utf8');
  for (const part of ['David Arozqueta', 'ingeniería inversa', 'inteligencia artificial', 'Ley Federal del Derecho de Autor', 'https://widcontact.com/propiedad-intelectual']) assert.ok(text.includes(part), part);
  assert.ok(pkg.build.files.includes('AVISO_LEGAL.txt'));
  assert.deepStrictEqual(pkg.build.extraFiles, [{ from: 'AVISO_LEGAL.txt', to: 'AVISO_LEGAL.txt' }]);
  assert.strictEqual(pkg.license, 'SEE LICENSE IN AVISO_LEGAL.txt');
});

test('cada archivo de la app empieza con el aviso', () => {
  for (const name of fs.readdirSync(path.join(root, 'src')).filter(name => name.endsWith('.js'))) {
    assert.match(fs.readFileSync(path.join(root, 'src', name), 'utf8').slice(0, 400), /Todos los derechos reservados/, name);
  }
});
