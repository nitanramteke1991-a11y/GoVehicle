'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const language = require('../language.js');

test('detects supported languages from browser language tags and falls back safely', () => {
  assert.equal(language.detectLanguage(['mr-IN']), 'mr');
  assert.equal(language.detectLanguage(['hi-IN']), 'hi');
  assert.equal(language.detectLanguage(['en-US']), 'en');
  assert.equal(language.detectLanguage(['te-IN']), 'te');
  assert.equal(language.detectLanguage(['fr-FR']), 'mr');
  assert.equal(language.detectLanguage(['fr-FR', 'mr-IN']), 'mr');
  assert.equal(language.detectLanguage(['fr-FR', 'de-DE']), 'mr');
});

test('uses a saved language preference before browser detection', () => {
  const storage = { getItem: key => key === 'govehicle-language' ? 'gu' : null };
  assert.equal(language.getPreferredLanguage(['mr-IN'], storage), 'gu');
});

test('persists only supported language preferences', () => {
  const values = {};
  const storage = {
    setItem: (key, value) => { values[key] = value; },
    getItem: key => values[key] || null
  };
  assert.equal(language.setPreferredLanguage('kn', storage), 'kn');
  assert.equal(values['govehicle-language'], 'kn');
  assert.throws(() => language.setPreferredLanguage('xx', storage), /भाषा/);
});

test('translates known keys and falls back to Marathi source text', () => {
  assert.equal(language.translate('booking', 'en'), 'Booking');
  assert.equal(language.translate('booking', 'hi'), 'बुकिंग');
  assert.equal(language.translate('unknown-key', 'en'), 'unknown-key');
});

test('exposes the supported language choices with native labels', () => {
  const codes = language.getLanguageOptions().map(item => item.code);
  assert.deepEqual(codes, ['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn']);
});

test('keeps the selected language active when browser storage is blocked', () => {
  const blockedStorage = { setItem: () => { throw new Error('storage blocked'); } };
  assert.equal(language.setPreferredLanguage('ta', blockedStorage), 'ta');
});
