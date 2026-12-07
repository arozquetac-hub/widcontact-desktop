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

test('el inicio de sesión con TikTok se abre en una ventana aparte que se puede cerrar', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  assert.match(text, /function openSignIn\(address\)/);
  assert.match(text, /if \(isSignIn\(address\)\) \{ if \(fromMain\(\)\) \{ event\.preventDefault\(\); openSignIn\(address\); \} return; \}/);
});
