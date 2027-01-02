'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ocrSrc = fs.readFileSync(path.join(ROOT, 'ocr.js'), 'utf8');
const admOcrSrc = fs.readFileSync(path.join(ROOT, 'admin-ocr.js'), 'utf8');
const admBonSrc = fs.readFileSync(path.join(ROOT, 'admin-bonuses.js'), 'utf8');

function normModel(s) {
  return String(s || '').toLowerCase().replace(/[«»"'`]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function fbKey(k) {
  return normModel(k).replace(/[.#$\[\]\/]+/g, '_').slice(0, 120);
}
function extractPhoneKeys(str) {
  const out = new Set();
  String(str || '').split(/[,;\/\n]+/).forEach(p => {
    const d = p.replace(/\D+/g, '');
    if (d.length >= 8) out.add(d.slice(-8));
  });
  return Array.from(out);
}
function normAddrKey(str) {
  const k = fbKey(str);
  return k.length >= 8 ? k : '';
}

test('deliveryIdx: extractPhoneKeys нормализует разные форматы и отбрасывает мусор', () => {
  assert.deepEqual(extractPhoneKeys('+374 91 12-34-56'), ['91123456']);
  assert.deepEqual(extractPhoneKeys('091123456, 093 99-88-77 / 123'), ['91123456', '93998877']);
  assert.deepEqual(extractPhoneKeys('нет номера'), []);
  assert.deepEqual(extractPhoneKeys('091-12-34-56; 091 123456'), ['91123456']);
});

test('deliveryIdx: normAddrKey чистит запрещённые символы Firebase и отсекает короткие строки', () => {
  assert.equal(normAddrKey(''), '');
  assert.equal(normAddrKey('ул. А.'), '');
  const k = normAddrKey('ул. Абовяна 12/4 #2 [кв. 5]');
  assert.ok(k.length >= 8);
  assert.ok(!/[.#$\[\]\/]/.test(k));
});

test('deliveryIdx: ocr.js исключает ADMIN из записи в deliveryIdx', () => {
  assert.match(ocrSrc, /if\s*\(\s*code\s*!==\s*'ADMIN'\s*&&\s*\(cleanAddr\s*\|\|\s*cleanPhone\)\s*\)/);
});

test('deliveryIdx: admin-ocr.js содержит группировку и фильтр по экипажу', () => {
  assert.match(admOcrSrc, /openDeliveryIdxModal/);
  assert.match(admOcrSrc, /didx-cars/);
  assert.match(admOcrSrc, /carFilter/);
});

test('deliveryIdx: admin-bonuses.js безопасно очищает след в deliveryIdx при отмене накладной', () => {
  assert.match(admBonSrc, /deliveryIdx\/addrs\//);
  assert.match(admBonSrc, /deliveryIdx\/phones\//);
  assert.match(admBonSrc, /sameRef/);
  assert.match(admBonSrc, /db\.ref\('deliveryIdx'\)\.update\(patch\)/);
});
