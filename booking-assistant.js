(function (root) {
  'use strict';

  const SUPPORTED = new Set(['mr', 'hi', 'en', 'gu', 'kn', 'te', 'ta', 'bn']);
  const TOMORROW = {
    mr: ['उद्या'], hi: ['कल'], en: ['tomorrow'], gu: ['આવતીકાલે', 'કાલે'], kn: ['ನಾಳೆ'], te: ['రేపు'], ta: ['நாளை'], bn: ['আগামীকাল']
  };
  const TODAY = {
    mr: ['आज'], hi: ['आज'], en: ['today'], gu: ['આજે'], kn: ['ಇಂದು'], te: ['ఈరోజు'], ta: ['இன்று'], bn: ['আজ']
  };
  const DAY_AFTER = {
    mr: ['परवा'], hi: ['परसों'], en: ['day after tomorrow'], gu: ['પરમદિવસે'], kn: ['ನಾಡಿದ್ದು'], te: ['ఎల్లుండి'], ta: ['நாளை மறுநாள்'], bn: ['পরশু']
  };
  const GOODS_WORDS = ['मालवाहतूक', 'माल', 'सामान', 'goods', 'cargo', 'સામાન', 'ಸರಕು', 'సరుకు', 'சரக்கு', 'পণ্য'];

  function languageCode(language) {
    const code = String(language || 'mr').toLowerCase().split(/[-_]/)[0];
    return SUPPORTED.has(code) ? code : 'mr';
  }

  function localDate(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }

  function findDate(text, language, now) {
    const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    if (iso) {
      const candidate = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      if (candidate.getFullYear() === Number(iso[1]) && candidate.getMonth() === Number(iso[2]) - 1 && candidate.getDate() === Number(iso[3])) return localDate(candidate);
    }
    const code = languageCode(language);
    const tokens = DAY_AFTER[code] || [];
    if (tokens.some(token => text.toLowerCase().includes(token.toLowerCase()))) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
      return localDate(date);
    }
    if ((TOMORROW[code] || []).some(token => text.toLowerCase().includes(token.toLowerCase()))) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      return localDate(date);
    }
    if ((TODAY[code] || []).some(token => text.toLowerCase().includes(token.toLowerCase()))) return localDate(now);
    return '';
  }

  function findTime(text) {
    const match = text.match(/(?:\bat\s*)?(\d{1,2}):(\d{2})\s*(am|pm)?/i);
    if (match) {
      let hours = Number(match[1]);
      const minutes = Number(match[2]);
      const suffix = (match[3] || '').toLowerCase();
      if (hours > 23 || minutes > 59 || (suffix && (hours < 1 || hours > 12))) return '';
      if (suffix === 'pm' && hours < 12) hours += 12;
      if (suffix === 'am' && hours === 12) hours = 0;
      return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
    }
    const simple = text.match(/\b(\d{1,2})\s*(am|pm)\b/i);
    if (!simple) return '';
    let hours = Number(simple[1]);
    if (hours < 1 || hours > 12) return '';
    if (simple[2].toLowerCase() === 'pm' && hours < 12) hours += 12;
    if (simple[2].toLowerCase() === 'am' && hours === 12) hours = 0;
    return String(hours).padStart(2, '0') + ':00';
  }

  function removeDateAndTime(text, language) {
    let value = text;
    const words = [...(TOMORROW[language] || []), ...(TODAY[language] || []), ...(DAY_AFTER[language] || []), 'tomorrow', 'today', 'day after tomorrow'];
    words.forEach(word => { value = value.split(word).join(' '); });
    value = value.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, ' ');
    value = value.replace(/(?:\bat\s*)?\b\d{1,2}:\d{2}\s*(?:am|pm)?\b/gi, ' ');
    value = value.replace(/\b\d{1,2}\s*(?:am|pm)\b/gi, ' ');
    return value.replace(/\s+/g, ' ').trim();
  }

  function parseRoute(text, language) {
    const patterns = {
      mr: /(.+?)\s*वरून\s*(.+?)(?:ला|कडे|पर्यंत)?$/u,
      hi: /(.+?)\s*से\s*(.+?)(?:\s+जाना(?:\s+है)?)?$/u,
      en: /\bfrom\s+(.+?)\s+to\s+(.+?)$/i,
      gu: /(.+?)\s*થી\s*(.+?)(?:\s*જવું)?$/u,
      kn: /(.+?)\s*ಇಂದ\s*(.+?)(?:\s*ಗೆ)?$/u,
      te: /(.+?)\s*నుండి\s*(.+?)(?:\s*కి)?$/u,
      ta: /(.+?)\s*இருந்து\s*(.+?)(?:\s*க்கு)?$/u,
      bn: /(.+?)\s*থেকে\s*(.+?)(?:\s*যাবেন?)?$/u
    };
    let cleaned = removeDateAndTime(String(text || '').trim(), language);
    const prefixes = {
      mr: /^(?:मला|माझ्यासाठी)\s*/u, hi: /^(?:मुझे|मेरे लिए)\s*/u,
      en: /^(?:i\s+want\s+to\s+go\s+|please\s+book\s+|book\s+me\s+)/i,
      gu: /^(?:મારે|મને)\s*/u, kn: /^(?:ನನಗೆ|ನಾನು)\s*/u,
      te: /^(?:నాకు|నేను)\s*/u, ta: /^(?:எனக்கு|நான்)\s*/u, bn: /^(?:আমি|আমাকে)\s*/u
    };
    cleaned = cleaned.replace(prefixes[language] || /^$/, '');
    const suffixes = {
      mr: /\s*(?:जायचे आहे|जायचं आहे|जायचे|जायचं)$/u,
      hi: /\s*(?:जाना है|जाना)$/u,
      en: /\s*(?:please|thanks)$/i,
      gu: /\s*(?:જવું છે|જવું)$/u,
      kn: /\s*(?:ಹೋಗಬೇಕು|ಹೋಗಲು)$/u,
      te: /\s*(?:వెళ్లాలి|వెళ్ళాలి)$/u,
      ta: /\s*(?:செல்ல வேண்டும்|போக வேண்டும்)$/u,
      bn: /\s*(?:যেতে চাই|যাব)$/u
    };
    cleaned = cleaned.replace(suffixes[language] || /$^/, '').trim();
    const match = cleaned.match(patterns[language]);
    if (!match) return { pickup: '', drop: '' };
    const pickup = match[1].replace(/^[\s,]+|[\s,]+$/g, '').trim();
    const drop = match[2].replace(/[\s,]+$/g, '').trim();
    return { pickup, drop };
  }

  function parseBookingRequest(text, language, now) {
    const raw = String(text || '').trim();
    const code = languageCode(language);
    const current = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    if (!raw) return { pickup: '', drop: '', date: '', time: '', service: 'ride', bookingMode: 'now', suggestedVehicle: 'Sedan', readyToFill: false, readyToBook: false, missingFields: ['pickup', 'drop'], message: 'कृपया प्रवासाचे ठिकाण आणि तारीख लिहा.' };

    const route = parseRoute(raw, code);
    const date = findDate(raw, code, current);
    const time = findTime(raw);
    const service = GOODS_WORDS.some(word => raw.toLowerCase().includes(word.toLowerCase())) ? 'goods' : 'ride';
    const missingFields = [];
    if (!route.pickup) missingFields.push('pickup');
    if (!route.drop) missingFields.push('drop');
    if (date && !time) missingFields.push('time');
    const readyToFill = Boolean(route.pickup && route.drop);
    let message = readyToFill ? 'प्रवासाचा मार्ग ओळखला. तपशील तपासून आवश्यक माहिती पूर्ण करा.' : 'Pickup आणि Destination स्पष्ट लिहा. उदाहरण: गोंडपिपरीवरून चंद्रपूरला.';
    if (date && !time) message += ' प्रवासाची वेळही निवडा.';
    if (time && !date) message += ' वेळ समजली; तारीख निवडा.';
    return {
      pickup: route.pickup, drop: route.drop, date, time, service,
      bookingMode: date ? 'scheduled' : 'now',
      suggestedVehicle: service === 'goods' ? 'Pickup' : 'Sedan',
      readyToFill, readyToBook: false, missingFields, message
    };
  }

  function init(doc, win) {
    if (!doc || !win || !doc.getElementById('bookingAssistantApply')) return;
    const button = doc.getElementById('bookingAssistantApply');
    const input = doc.getElementById('bookingAssistantInput');
    const output = doc.getElementById('bookingAssistantStatus');
    button.addEventListener('click', () => {
      const savedLanguage = (() => { try { return win.localStorage.getItem('govehicle-language'); } catch (_) { return ''; } })();
      const language = savedLanguage || (win.navigator && win.navigator.language) || 'mr';
      const result = parseBookingRequest(input ? input.value : '', language, new Date());
      const setValue = (id, value) => {
        const element = doc.getElementById(id);
        if (element && value) element.value = value;
      };
      setValue('pickup', result.pickup);
      setValue('drop', result.drop);
      setValue('date', result.date);
      setValue('time', result.time);
      if (result.date) {
        const mode = doc.getElementById('bookingMode');
        if (mode) { mode.value = 'scheduled'; mode.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if (result.service === 'goods') {
        const service = doc.getElementById('service');
        if (service) { service.value = 'goods'; service.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      const vehicle = doc.getElementById('vehicle');
      if (vehicle && Array.from(vehicle.options).some(option => option.value === result.suggestedVehicle || option.textContent === result.suggestedVehicle)) vehicle.value = result.suggestedVehicle;
      if (output) output.textContent = result.message + (result.readyToFill ? ' आता मार्ग व अंतर तपासा; बुकिंग तुम्ही स्वतः सबमिट करा.' : '');
    });
  }

  const api = { parseBookingRequest, init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GoVehicleBookingAssistant = api;
  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => init(root.document, root));
    else init(root.document, root);
  }
})(typeof window !== 'undefined' ? window : globalThis);
