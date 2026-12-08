'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toAccelerator, createShortcuts } = require('../src/shortcuts');

test('traduce los atajos de la web al formato de Electron', () => {
  assert.equal(toAccelerator('Alt+Plus'), 'Alt+Plus');
  assert.equal(toAccelerator('Alt+Minus'), 'Alt+-');
  assert.equal(toAccelerator('Ctrl+Shift+KeyW'), 'Ctrl+Shift+W');
  assert.equal(toAccelerator('Meta+Digit5'), 'Super+5');
  assert.equal(toAccelerator('F8'), 'F8');
  assert.equal(toAccelerator('NumpadAdd'), 'numadd');
  assert.equal(toAccelerator('KeyW'), '', 'una letra sola le quitaría la tecla al juego');
  assert.equal(toAccelerator('Hyper+KeyA'), '');
  assert.equal(toAccelerator(''), '');
});

test('registra, avisa y limpia', () => {
  const registered = new Map();
  const fake = { register: (accelerator, callback) => { registered.set(accelerator, callback); return true; }, unregister: accelerator => registered.delete(accelerator) };
  const fired = [];
  const shortcuts = createShortcuts(fake, value => fired.push(value));
  assert.deepEqual(shortcuts.set(['Alt+Plus', 'Alt+Minus', 'KeyW', 'Alt+Plus']), ['Alt+Plus', 'Alt+Minus']);
  registered.get('Alt+-')();
  assert.deepEqual(fired, ['Alt+Minus']);
  shortcuts.clear();
  assert.equal(registered.size, 0);
});
