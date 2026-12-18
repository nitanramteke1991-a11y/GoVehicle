'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

test('shared UI dictionary covers all eight supported languages', () => {
  const translations = require('../ui-translations.js');
  const codes = ['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn'];
  assert.deepEqual(translations.codes, codes);
  for (const code of codes) {
    assert.ok(translations.dictionaries[code], 'missing dictionary: ' + code);
    for (const row of translations.rows) {
      assert.equal(typeof translations.dictionaries[code][row[0]], 'string');
      assert.ok(translations.dictionaries[code][row[0]].length > 0);
    }
  }
});

test('UI dictionary includes customer booking, driver and admin safety workflows', () => {
  const translations = require('../ui-translations.js').dictionaries;
  for (const code of ['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn']) {
    assert.ok(translations[code]['बुकिंग विनंती पाठवा']);
    assert.ok(translations[code]['वाहन नोंदणी सेव्ह करा']);
    assert.ok(translations[code]['🆘 SOS अलर्ट पाठवा']);
    assert.ok(translations[code]['भाडे दर व्यवस्थापन']);
  }
});

test('covers all visible Marathi portal copy in Customer, Driver and Admin HTML', () => {
  const translations = require('../ui-translations.js').dictionaries;
  for (const page of ['customer.html', 'driver.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ');
    const textNodes = [...html.matchAll(/>([^<>]+)</g)]
      .map(match => match[1].replace(/\s+/g, ' ').trim())
      .filter(value => value && /[\u0900-\u097F]/.test(value));
    for (const value of new Set(textNodes)) {
      for (const code of ['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn']) {
        assert.ok(translations[code][value], page + ' has untranslated copy: ' + value + ' (' + code + ')');
      }
    }
  }
});

test('translates complete text nodes and preserves surrounding whitespace', () => {
  assert.equal(language.translateText('  बुकिंग विनंती पाठवा  ', 'en'), '  Send booking request  ');
  assert.equal(language.translateText('\nभाडे दर व्यवस्थापन\t', 'hi'), '\nकिराया दर प्रबंधन\t');
});

test('translates dynamic status messages while preserving variable details', () => {
  assert.equal(
    language.translateUiText('बुकिंग सेव्ह झाली नाही: NETWORK_ERROR', 'en'),
    'Booking could not be saved: NETWORK_ERROR'
  );
  assert.equal(
    language.translateUiText('आधी Google Login करा.', 'hi'),
    'पहले Google से लॉगिन करें।'
  );
  assert.equal(language.translateUiText('A user-entered village name', 'en'), 'A user-entered village name');
  assert.equal(language.translateUiText('उदा. Warora\nBhadravati', 'en'), 'e.g. Warora\nBhadravati');
});

test('covers Marathi placeholders and accessibility labels in all portal pages', () => {
  const translations = require('../ui-translations.js').dictionaries;
  for (const page of ['customer.html', 'driver.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
    const attributes = [...html.matchAll(/\b(?:placeholder|title|aria-label)=["']([^"']+)["']/g)]
      .map(match => match[1])
      .filter(value => /[\u0900-\u097F]/.test(value));
    for (const value of new Set(attributes)) {
      for (const code of ['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn']) {
        assert.ok(translations[code][value], page + ' has untranslated attribute: ' + value + ' (' + code + ')');
      }
    }
  }
});

test('loads translation data before the language runtime in every portal', () => {
  for (const page of ['customer.html', 'driver.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
    assert.ok(html.indexOf('ui-translations.js') >= 0);
    assert.ok(html.indexOf('ui-translations.js') < html.indexOf('language.js'));
  }
});


test('translates dynamically inserted Customer, Driver and Admin UI nodes and attributes', () => {
  const previousObserver = global.MutationObserver;
  let observerCallback;
  global.MutationObserver = class {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() {}
  };

  class FakeText {
    constructor(ownerDocument, value) {
      this.nodeType = 3;
      this.ownerDocument = ownerDocument;
      this.nodeValue = value;
      this.parentElement = null;
    }
  }
  class FakeElement {
    constructor(ownerDocument, text = '') {
      this.nodeType = 1;
      this.ownerDocument = ownerDocument;
      this.parentElement = null;
      this.childNodes = [];
      this.attributes = new Map();
      if (text) this.appendChild(new FakeText(ownerDocument, text));
    }
    appendChild(node) {
      node.parentElement = this;
      this.childNodes.push(node);
      return node;
    }
    querySelector() { return null; }
    querySelectorAll() {
      const found = [];
      const visit = node => (node.childNodes || []).forEach(child => {
        if (child.nodeType === 1) { found.push(child); visit(child); }
      });
      visit(this);
      return found;
    }
    hasAttribute(name) { return this.attributes.has(name); }
    getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    closest() { return null; }
  }
  class FakeDocument {
    constructor() {
      this.nodeType = 9;
      this.documentElement = new FakeElement(this);
      this.documentElement.lang = 'mr';
      this.body = this.documentElement;
    }
    querySelectorAll() { return this.documentElement.querySelectorAll(); }
    querySelector() { return null; }
    createTreeWalker(root) {
      const nodes = [];
      const visit = node => {
        if (node.nodeType === 3) nodes.push(node);
        else (node.childNodes || []).forEach(visit);
      };
      visit(root.nodeType === 9 ? root.documentElement : root);
      let index = 0;
      return { nextNode: () => nodes[index++] || null };
    }
  }

  try {
    const doc = new FakeDocument();
    language.applyLanguage('en', doc);
    const customerCard = new FakeElement(doc, 'क्षमता: 500 kg');
    customerCard.setAttribute('aria-label', 'ग्राहकाने डिलिव्हरीची पुष्टी केली.');
    const driverStatus = new FakeElement(doc, 'ग्राहकाने डिलिव्हरीची पुष्टी केली.');
    const adminRow = new FakeElement(doc, 'मालक: Nitin');
    doc.documentElement.appendChild(customerCard);
    doc.documentElement.appendChild(driverStatus);
    doc.documentElement.appendChild(adminRow);
    observerCallback([{ type: 'childList', addedNodes: [customerCard, driverStatus, adminRow] }]);

    assert.equal(customerCard.childNodes[0].nodeValue, 'Capacity: 500 kg');
    assert.equal(customerCard.getAttribute('aria-label'), 'The customer confirmed delivery.');
    assert.equal(driverStatus.childNodes[0].nodeValue, 'The customer confirmed delivery.');
    assert.equal(adminRow.childNodes[0].nodeValue, 'Owner: Nitin');

    language.applyLanguage('hi', doc);
    assert.equal(customerCard.childNodes[0].nodeValue, 'क्षमता: 500 kg');
    assert.equal(customerCard.getAttribute('aria-label'), 'ग्राहक ने डिलीवरी की पुष्टि की।');
    assert.equal(adminRow.childNodes[0].nodeValue, 'मालिक: Nitin');
  } finally {
    if (previousObserver === undefined) delete global.MutationObserver;
    else global.MutationObserver = previousObserver;
  }
});
