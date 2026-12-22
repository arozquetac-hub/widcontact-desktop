'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('la app ya no incluye ningún conector local', () => {
  for (const file of fs.readdirSync(path.join(__dirname, '..', 'src'))) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
    assert.doesNotMatch(text, /21213|tikfinity|api\/live\/bridge/i, file);
  }
});

test('el preload solo expone la versión en widcontact.com', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
  assert.match(text, /location\.origin === 'https:\/\/widcontact\.com'/);
  assert.doesNotMatch(text, /startBridge|stopBridge/);
});

test('la app no abre ningún inicio de sesión de terceros', () => {
  for (const file of ['main.js', 'config.js']) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
    assert.doesNotMatch(text, /LOGIN_HOSTS|openSignIn|tiktok\.com/i, file);
  }
});

test('minimizada sigue leyendo el LIVE y avisa a la página para que deje de dibujar', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
  assert.match(main, /preload: path\.join\(__dirname, 'preload\.js'\), backgroundThrottling: false/);
  assert.match(main, /send\('window:minimized', mainWindow\.isMinimized\(\) \|\| !mainWindow\.isVisible\(\)\)/);
  for (const change of ['minimize', 'restore', 'maximize', 'enter-full-screen', 'focus', 'show', 'hide']) assert.ok(main.includes(`'${change}'`), change);
  assert.match(preload, /toggleAttribute\('data-minimized', value === true\)/);
});
