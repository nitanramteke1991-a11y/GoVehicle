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
  const MESSAGES = {
    mr: { empty: 'कृपया प्रवासाचे ठिकाण आणि तारीख लिहा.', ready: 'प्रवासाचा मार्ग ओळखला. तपशील तपासून आवश्यक माहिती पूर्ण करा.', route: 'Pickup आणि Destination स्पष्ट लिहा. उदाहरण: गोंडपिपरीवरून चंद्रपूरला.', needTime: 'प्रवासाची वेळही निवडा.', needDate: 'वेळ समजली; तारीख निवडा.', confirm: 'मार्ग व अंतर तपासा; बुकिंग तुम्ही स्वतः सबमिट करा.' },
    hi: { empty: 'कृपया यात्रा का स्थान और तारीख लिखें।', ready: 'यात्रा का मार्ग समझ आया। विवरण जाँचकर बाकी जानकारी भरें।', route: 'Pickup और Destination स्पष्ट लिखें। उदाहरण: गोंडपिपरी से चंद्रपुर।', needTime: 'यात्रा का समय भी चुनें।', needDate: 'समय समझ आया; तारीख चुनें।', confirm: 'मार्ग और दूरी जाँचें; बुकिंग आप स्वयं सबमिट करें।' },
    en: { empty: 'Please enter your pickup, destination and travel date.', ready: 'Route understood. Review the details and complete any missing information.', route: 'Please clearly enter pickup and destination. Example: from Gondpipari to Chandrapur.', needTime: 'Please choose a travel time too.', needDate: 'Time understood; please choose a date.', confirm: 'Check the route and distance; submit the booking yourself.' },
    gu: { empty: 'કૃપા કરીને મુસાફરીનું સ્થળ અને તારીખ લખો.', ready: 'માર્ગ સમજાયો. વિગતો તપાસો અને બાકી માહિતી ભરો.', route: 'Pickup અને Destination સ્પષ્ટ લખો.', needTime: 'મુસાફરીનો સમય પણ પસંદ કરો.', needDate: 'સમય સમજાયો; તારીખ પસંદ કરો.', confirm: 'માર્ગ અને અંતર તપાસો; બુકિંગ તમે જ સબમિટ કરો.' },
    kn: { empty: 'ದಯವಿಟ್ಟು ಪ್ರಯಾಣದ ಸ್ಥಳ ಮತ್ತು ದಿನಾಂಕ ನಮೂದಿಸಿ.', ready: 'ಮಾರ್ಗ ಅರ್ಥವಾಗಿದೆ. ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.', route: 'Pickup ಮತ್ತು Destination ಸ್ಪಷ್ಟವಾಗಿ ನಮೂದಿಸಿ.', needTime: 'ಪ್ರಯಾಣದ ಸಮಯವನ್ನೂ ಆಯ್ಕೆಮಾಡಿ.', needDate: 'ಸಮಯ ಅರ್ಥವಾಗಿದೆ; ದಿನಾಂಕ ಆಯ್ಕೆಮಾಡಿ.', confirm: 'ಮಾರ್ಗ ಮತ್ತು ದೂರ ಪರಿಶೀಲಿಸಿ; ಬುಕಿಂಗ್ ನೀವೇ ಸಲ್ಲಿಸಿ.' },
    te: { empty: 'దయచేసి ప్రయాణ స్థలం మరియు తేదీని నమోదు చేయండి.', ready: 'మార్గం అర్థమైంది. వివరాలను తనిఖీ చేయండి.', route: 'Pickup మరియు Destination స్పష్టంగా నమోదు చేయండి.', needTime: 'ప్రయాణ సమయాన్ని కూడా ఎంచుకోండి.', needDate: 'సమయం అర్థమైంది; తేదీ ఎంచుకోండి.', confirm: 'మార్గం మరియు దూరాన్ని తనిఖీ చేసి బుకింగ్‌ను మీరే సమర్పించండి.' },
    ta: { empty: 'பயண இடம் மற்றும் தேதியை உள்ளிடவும்.', ready: 'பாதை புரிந்தது. விவரங்களைச் சரிபார்க்கவும்.', route: 'Pickup மற்றும் Destination தெளிவாக உள்ளிடவும்.', needTime: 'பயண நேரத்தையும் தேர்ந்தெடுக்கவும்.', needDate: 'நேரம் புரிந்தது; தேதியைத் தேர்ந்தெடுக்கவும்.', confirm: 'பாதை மற்றும் தூரத்தைச் சரிபார்த்து முன்பதிவை நீங்களே சமர்ப்பிக்கவும்.' },
    bn: { empty: 'অনুগ্রহ করে যাত্রার স্থান ও তারিখ লিখুন।', ready: 'রুট বোঝা গেছে। বিবরণ যাচাই করে বাকি তথ্য পূরণ করুন।', route: 'Pickup এবং Destination স্পষ্টভাবে লিখুন।', needTime: 'যাত্রার সময়ও নির্বাচন করুন।', needDate: 'সময় বোঝা গেছে; তারিখ নির্বাচন করুন।', confirm: 'রুট ও দূরত্ব যাচাই করে বুকিং নিজে জমা দিন।' }
  };

  function languageCode(language) {
    const code = String(language || 'mr').toLowerCase().split(/[-_]/)[0];
    return SUPPORTED.has(code) ? code : 'mr';
  }

  function detectTextLanguage(text, fallback) {
    const value = String(text || '');
    if (/[\u0A80-\u0AFF]/u.test(value)) return 'gu';
    if (/[\u0C80-\u0CFF]/u.test(value)) return 'kn';
    if (/[\u0C00-\u0C7F]/u.test(value)) return 'te';
    if (/[\u0B80-\u0BFF]/u.test(value)) return 'ta';
    if (/[\u0980-\u09FF]/u.test(value)) return 'bn';
    if (/[\u0900-\u097F]/u.test(value)) return fallback === 'hi' ? 'hi' : 'mr';
    if (/[A-Za-z]/u.test(value)) return 'en';
    return fallback;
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
    words.forEach(word => {
      let index = value.toLocaleLowerCase().indexOf(word.toLocaleLowerCase());
      while (index >= 0) {
        value = value.slice(0, index) + ' ' + value.slice(index + word.length);
        index = value.toLocaleLowerCase().indexOf(word.toLocaleLowerCase());
      }
    });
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
      kn: /(.+?)(?:ಯಿಂದ|ನಿಂದ|ಇಂದ)\s*(.+?)(?:ಗೆ|ಕ್ಕೆ)?$/u,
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
    let pickup = match[1].replace(/^[\s,]+|[\s,]+$/g, '').trim();
    if (language === 'ta') pickup = pickup.replace(/யில்$/u, '').trim();
    const drop = match[2].replace(/[\s,]+$/g, '').trim();
    return { pickup, drop };
  }

  function parseBookingRequest(text, language, now) {
    const raw = String(text || '').trim();
    const code = detectTextLanguage(raw, languageCode(language));
    const current = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const messages = MESSAGES[code] || MESSAGES.mr;
    if (!raw) return { pickup: '', drop: '', date: '', time: '', service: 'ride', bookingMode: 'now', suggestedVehicle: 'Sedan', readyToFill: false, readyToBook: false, missingFields: ['pickup', 'drop'], message: messages.empty };

    const route = parseRoute(raw, code);
    const date = findDate(raw, code, current);
    const time = findTime(raw);
    const service = GOODS_WORDS.some(word => raw.toLowerCase().includes(word.toLowerCase())) ? 'goods' : 'ride';
    const missingFields = [];
    if (!route.pickup) missingFields.push('pickup');
    if (!route.drop) missingFields.push('drop');
    if (date && !time) missingFields.push('time');
    const readyToFill = Boolean(route.pickup && route.drop);
    let message = readyToFill ? messages.ready : messages.route;
    if (date && !time) message += ' ' + messages.needTime;
    if (time && !date) message += ' ' + messages.needDate;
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
      if (output) output.textContent = result.message + (result.readyToFill ? ' ' + (MESSAGES[languageCode(language)] || MESSAGES.mr).confirm : '');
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
