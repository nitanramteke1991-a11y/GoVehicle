(function (root) {
  'use strict';

  const STORAGE_KEY = 'govehicle-language';
  const LANGUAGES = [
    { code: 'mr', label: 'मराठी' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'en', label: 'English' },
    { code: 'gu', label: 'ગુજરાતી' },
    { code: 'kn', label: 'ಕನ್ನಡ' },
    { code: 'te', label: 'తెలుగు' },
    { code: 'ta', label: 'தமிழ்' },
    { code: 'bn', label: 'বাংলা' }
  ];

  const TEXT = {
    mr: { home: 'मुख्यपृष्ठ', booking: 'बुकिंग', reports: 'अहवाल', wallet: 'वॉलेट', profile: 'प्रोफाइल', dashboard: 'डॅशबोर्ड', bookings: 'बुकिंग', vehicle: 'वाहन', shareRide: 'शेअर राईड', earnings: 'कमाई', overview: 'आढावा', drivers: 'ड्रायव्हर्स', fare: 'भाडे', safety: 'सुरक्षा', language: 'भाषा निवडा', homeLink: '← GoVehicle मुख्यपृष्ठ' },
    hi: { home: 'होम', booking: 'बुकिंग', reports: 'रिपोर्ट', wallet: 'वॉलेट', profile: 'प्रोफ़ाइल', dashboard: 'डैशबोर्ड', bookings: 'बुकिंग', vehicle: 'वाहन', shareRide: 'शेयर राइड', earnings: 'कमाई', overview: 'अवलोकन', drivers: 'ड्राइवर', fare: 'किराया', safety: 'सुरक्षा', language: 'भाषा चुनें', homeLink: '← GoVehicle होम' },
    en: { home: 'Home', booking: 'Booking', reports: 'Reports', wallet: 'Wallet', profile: 'Profile', dashboard: 'Dashboard', bookings: 'Bookings', vehicle: 'Vehicle', shareRide: 'Share Ride', earnings: 'Earnings', overview: 'Overview', drivers: 'Drivers', fare: 'Fare', safety: 'Safety', language: 'Choose language', homeLink: '← GoVehicle Home' },
    gu: { home: 'હોમ', booking: 'બુકિંગ', reports: 'રિપોર્ટ', wallet: 'વૉલેટ', profile: 'પ્રોફાઇલ', dashboard: 'ડેશબોર્ડ', bookings: 'બુકિંગ', vehicle: 'વાહન', shareRide: 'શેર રાઇડ', earnings: 'કમાણી', overview: 'ઝાંખી', drivers: 'ડ્રાઇવરો', fare: 'ભાડું', safety: 'સુરક્ષા', language: 'ભાષા પસંદ કરો', homeLink: '← GoVehicle હોમ' },
    kn: { home: 'ಮುಖಪುಟ', booking: 'ಬುಕಿಂಗ್', reports: 'ವರದಿಗಳು', wallet: 'ವಾಲೆಟ್', profile: 'ಪ್ರೊಫೈಲ್', dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', bookings: 'ಬುಕಿಂಗ್‌ಗಳು', vehicle: 'ವಾಹನ', shareRide: 'ಶೇರ್ ರೈಡ್', earnings: 'ಆದಾಯ', overview: 'ಅವಲೋಕನ', drivers: 'ಚಾಲಕರು', fare: 'ದರ', safety: 'ಸುರಕ್ಷತೆ', language: 'ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ', homeLink: '← GoVehicle ಮುಖಪುಟ' },
    te: { home: 'హోమ్', booking: 'బుకింగ్', reports: 'నివేదికలు', wallet: 'వాలెట్', profile: 'ప్రొఫైల్', dashboard: 'డాష్‌బోర్డ్', bookings: 'బుకింగ్‌లు', vehicle: 'వాహనం', shareRide: 'షేర్ రైడ్', earnings: 'ఆదాయం', overview: 'అవలోకనం', drivers: 'డ్రైవర్లు', fare: 'ఛార్జీ', safety: 'భద్రత', language: 'భాషను ఎంచుకోండి', homeLink: '← GoVehicle హోమ్' },
    ta: { home: 'முகப்பு', booking: 'முன்பதிவு', reports: 'அறிக்கைகள்', wallet: 'வாலெட்', profile: 'சுயவிவரம்', dashboard: 'டாஷ்போர்டு', bookings: 'முன்பதிவுகள்', vehicle: 'வாகனம்', shareRide: 'பகிர்வு பயணம்', earnings: 'வருமானம்', overview: 'கண்ணோட்டம்', drivers: 'ஓட்டுநர்கள்', fare: 'கட்டணம்', safety: 'பாதுகாப்பு', language: 'மொழியைத் தேர்ந்தெடுக்கவும்', homeLink: '← GoVehicle முகப்பு' },
    bn: { home: 'হোম', booking: 'বুকিং', reports: 'রিপোর্ট', wallet: 'ওয়ালেট', profile: 'প্রোফাইল', dashboard: 'ড্যাশবোর্ড', bookings: 'বুকিং', vehicle: 'গাড়ি', shareRide: 'শেয়ার রাইড', earnings: 'আয়', overview: 'সংক্ষিপ্ত বিবরণ', drivers: 'চালক', fare: 'ভাড়া', safety: 'নিরাপত্তা', language: 'ভাষা নির্বাচন করুন', homeLink: '← GoVehicle হোম' }
  };

  Object.keys({"mr":{"assistantTitle":"स्मार्ट बुकिंग सहाय्यक","assistantHelp":"तुमच्या भाषेत प्रवास लिहा. सहाय्यक बुकिंग फॉर्ममध्ये माहिती भरेल; बुकिंग तुम्हीच सबमिट कराल.","assistantPlaceholder":"उदा. मला उद्या गोंडपिपरीवरून चंद्रपूरला जायचे आहे","assistantButton":"माहिती समजून फॉर्म भरा","assistantStatus":"तुमचा प्रवास येथे लिहा."},"hi":{"assistantTitle":"स्मार्ट बुकिंग सहायक","assistantHelp":"अपनी भाषा में यात्रा लिखें। सहायक फॉर्म भरेगा; बुकिंग आप स्वयं सबमिट करेंगे।","assistantPlaceholder":"उदाहरण: मुझे कल गोंडपिपरी से चंद्रपुर जाना है","assistantButton":"समझकर फॉर्म भरें","assistantStatus":"अपनी यात्रा यहाँ लिखें।"},"en":{"assistantTitle":"Smart Booking Assistant","assistantHelp":"Describe your trip in your language. The assistant can fill the form; you submit the booking yourself.","assistantPlaceholder":"Example: I want to go from Gondpipari to Chandrapur tomorrow at 10:30","assistantButton":"Understand and fill form","assistantStatus":"Describe your trip here."},"gu":{"assistantTitle":"સ્માર્ટ બુકિંગ સહાયક","assistantHelp":"તમારી ભાષામાં મુસાફરી લખો. સહાયક ફોર્મ ભરી શકે છે; બુકિંગ તમે જ સબમિટ કરશો.","assistantPlaceholder":"ઉદાહરણ: મારે આવતીકાલે ગોંડપિપરીથી ચંદ્રપુર જવું છે","assistantButton":"સમજીને ફોર્મ भरो","assistantStatus":"તમારી મુસાફરી અહીં લખો."},"kn":{"assistantTitle":"ಸ್ಮಾರ್ಟ್ ಬುಕಿಂಗ್ ಸಹಾಯಕ","assistantHelp":"ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಪ್ರಯಾಣವನ್ನು ಬರೆಯಿರಿ. ಸಹಾಯಕ ಫಾರ್ಮ್ ತುಂಬುತ್ತದೆ; ಬುಕಿಂಗ್ ಅನ್ನು ನೀವೇ ಸಲ್ಲಿಸಬೇಕು.","assistantPlaceholder":"ಉದಾಹರಣೆ: ನಾಳೆ ಗೊಂಡಪಿಪರಿಯಿಂದ ಚಂದ್ರಪುರಕ್ಕೆ ಹೋಗಬೇಕು","assistantButton":"ಅರ್ಥಮಾಡಿ ಫಾರ್ಮ್ ತುಂಬಿ","assistantStatus":"ನಿಮ್ಮ ಪ್ರಯಾಣವನ್ನು ಇಲ್ಲಿ ಬರೆಯಿರಿ."},"te":{"assistantTitle":"స్మార్ట్ బుకింగ్ సహాయకుడు","assistantHelp":"మీ భాషలో ప్రయాణ వివరాలు రాయండి. సహాయకుడు ఫారమ్ నింపుతుంది; బుకింగ్‌ను మీరే సమర్పించాలి.","assistantPlaceholder":"ఉదాహరణ: రేపు గోండిపిపరి నుండి చంద్రపూర్ వెళ్లాలి","assistantButton":"అర్థం చేసుకుని ఫారమ్ నింపండి","assistantStatus":"మీ ప్రయాణాన్ని ఇక్కడ రాయండి."},"ta":{"assistantTitle":"ஸ்மார்ட் முன்பதிவு உதவியாளர்","assistantHelp":"உங்கள் மொழியில் பயணத்தை எழுதுங்கள். உதவியாளர் படிவத்தை நிரப்பும்; முன்பதிவை நீங்களே சமர்ப்பிக்க வேண்டும்.","assistantPlaceholder":"எடுத்துக்காட்டு: நாளை கோண்டிபிபரியில் இருந்து சந்திரபூருக்கு செல்ல வேண்டும்","assistantButton":"புரிந்து படிவத்தை நிரப்பவும்","assistantStatus":"உங்கள் பயணத்தை இங்கே எழுதுங்கள்."},"bn":{"assistantTitle":"স্মার্ট বুকিং সহায়ক","assistantHelp":"আপনার ভাষায় যাত্রার বিবরণ লিখুন। সহায়ক ফর্ম পূরণ করবে; বুকিং আপনাকেই জমা দিতে হবে।","assistantPlaceholder":"উদাহরণ: আগামীকাল গন্ডিপিপরি থেকে চন্দ্রপুর যেতে চাই","assistantButton":"বুঝে ফর্ম পূরণ করুন","assistantStatus":"এখানে আপনার যাত্রা লিখুন।"}}).forEach(code => Object.assign(TEXT[code], {"mr":{"assistantTitle":"स्मार्ट बुकिंग सहाय्यक","assistantHelp":"तुमच्या भाषेत प्रवास लिहा. सहाय्यक बुकिंग फॉर्ममध्ये माहिती भरेल; बुकिंग तुम्हीच सबमिट कराल.","assistantPlaceholder":"उदा. मला उद्या गोंडपिपरीवरून चंद्रपूरला जायचे आहे","assistantButton":"माहिती समजून फॉर्म भरा","assistantStatus":"तुमचा प्रवास येथे लिहा."},"hi":{"assistantTitle":"स्मार्ट बुकिंग सहायक","assistantHelp":"अपनी भाषा में यात्रा लिखें। सहायक फॉर्म भरेगा; बुकिंग आप स्वयं सबमिट करेंगे।","assistantPlaceholder":"उदाहरण: मुझे कल गोंडपिपरी से चंद्रपुर जाना है","assistantButton":"समझकर फॉर्म भरें","assistantStatus":"अपनी यात्रा यहाँ लिखें।"},"en":{"assistantTitle":"Smart Booking Assistant","assistantHelp":"Describe your trip in your language. The assistant can fill the form; you submit the booking yourself.","assistantPlaceholder":"Example: I want to go from Gondpipari to Chandrapur tomorrow at 10:30","assistantButton":"Understand and fill form","assistantStatus":"Describe your trip here."},"gu":{"assistantTitle":"સ્માર્ટ બુકિંગ સહાયક","assistantHelp":"તમારી ભાષામાં મુસાફરી લખો. સહાયક ફોર્મ ભરી શકે છે; બુકિંગ તમે જ સબમિટ કરશો.","assistantPlaceholder":"ઉદાહરણ: મારે આવતીકાલે ગોંડપિપરીથી ચંદ્રપુર જવું છે","assistantButton":"સમજીને ફોર્મ भरो","assistantStatus":"તમારી મુસાફરી અહીં લખો."},"kn":{"assistantTitle":"ಸ್ಮಾರ್ಟ್ ಬುಕಿಂಗ್ ಸಹಾಯಕ","assistantHelp":"ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಪ್ರಯಾಣವನ್ನು ಬರೆಯಿರಿ. ಸಹಾಯಕ ಫಾರ್ಮ್ ತುಂಬುತ್ತದೆ; ಬುಕಿಂಗ್ ಅನ್ನು ನೀವೇ ಸಲ್ಲಿಸಬೇಕು.","assistantPlaceholder":"ಉದಾಹರಣೆ: ನಾಳೆ ಗೊಂಡಪಿಪರಿಯಿಂದ ಚಂದ್ರಪುರಕ್ಕೆ ಹೋಗಬೇಕು","assistantButton":"ಅರ್ಥಮಾಡಿ ಫಾರ್ಮ್ ತುಂಬಿ","assistantStatus":"ನಿಮ್ಮ ಪ್ರಯಾಣವನ್ನು ಇಲ್ಲಿ ಬರೆಯಿರಿ."},"te":{"assistantTitle":"స్మార్ట్ బుకింగ్ సహాయకుడు","assistantHelp":"మీ భాషలో ప్రయాణ వివరాలు రాయండి. సహాయకుడు ఫారమ్ నింపుతుంది; బుకింగ్‌ను మీరే సమర్పించాలి.","assistantPlaceholder":"ఉదాహరణ: రేపు గోండిపిపరి నుండి చంద్రపూర్ వెళ్లాలి","assistantButton":"అర్థం చేసుకుని ఫారమ్ నింపండి","assistantStatus":"మీ ప్రయాణాన్ని ఇక్కడ రాయండి."},"ta":{"assistantTitle":"ஸ்மார்ட் முன்பதிவு உதவியாளர்","assistantHelp":"உங்கள் மொழியில் பயணத்தை எழுதுங்கள். உதவியாளர் படிவத்தை நிரப்பும்; முன்பதிவை நீங்களே சமர்ப்பிக்க வேண்டும்.","assistantPlaceholder":"எடுத்துக்காட்டு: நாளை கோண்டிபிபரியில் இருந்து சந்திரபூருக்கு செல்ல வேண்டும்","assistantButton":"புரிந்து படிவத்தை நிரப்பவும்","assistantStatus":"உங்கள் பயணத்தை இங்கே எழுதுங்கள்."},"bn":{"assistantTitle":"স্মার্ট বুকিং সহায়ক","assistantHelp":"আপনার ভাষায় যাত্রার বিবরণ লিখুন। সহায়ক ফর্ম পূরণ করবে; বুকিং আপনাকেই জমা দিতে হবে।","assistantPlaceholder":"উদাহরণ: আগামীকাল গন্ডিপিপরি থেকে চন্দ্রপুর যেতে চাই","assistantButton":"বুঝে ফর্ম পূরণ করুন","assistantStatus":"এখানে আপনার যাত্রা লিখুন।"}}[code]));

  function normalizeLanguage(tag) {
    const code = String(tag || '').toLowerCase().split(/[-_]/)[0];
    return LANGUAGES.some(item => item.code === code) ? code : 'en';
  }

  function detectLanguage(preferred) {
    const candidates = Array.isArray(preferred) ? preferred : [preferred];
    for (const candidate of candidates) {
      const code = String(candidate || '').toLowerCase().split(/[-_]/)[0];
      if (LANGUAGES.some(item => item.code === code)) return code;
    }
    return 'en';
  }

  function getPreferredLanguage(browserLanguages, storage) {
    try {
      const saved = storage && storage.getItem(STORAGE_KEY);
      if (saved && LANGUAGES.some(item => item.code === saved)) return saved;
    } catch (_) {}
    return detectLanguage(browserLanguages);
  }

  function setPreferredLanguage(code, storage) {
    const language = String(code || '').toLowerCase();
    if (!LANGUAGES.some(item => item.code === language)) throw new Error('असमर्थित भाषा निवडली आहे.');
    if (storage && typeof storage.setItem === 'function') storage.setItem(STORAGE_KEY, language);
    return language;
  }

  function translate(key, language) {
    const selected = LANGUAGES.some(item => item.code === language) ? language : 'mr';
    return (TEXT[selected] && TEXT[selected][key]) || (TEXT.mr && TEXT.mr[key]) || key;
  }

  function getLanguageOptions() {
    return LANGUAGES.map(item => ({ code: item.code, label: item.label }));
  }

  function applyLanguage(language, doc) {
    if (!doc) return;
    const selected = LANGUAGES.some(item => item.code === language) ? language : 'mr';
    doc.documentElement.lang = selected;
    const words = TEXT[selected] || TEXT.mr;
    doc.querySelectorAll('[data-gv-language-key]').forEach(element => {
      const key = element.getAttribute('data-gv-language-key');
      if (words[key]) element.textContent = words[key];
    });
    doc.querySelectorAll('.gv-tab[data-tab], .gv-tab[data-page]').forEach(button => {
      const rawKey = button.getAttribute('data-tab') || button.getAttribute('data-page');
      const aliases = { driverHome: 'dashboard', driverBookings: 'bookings', driverVehicle: 'vehicle', driverShareRide: 'shareRide', driverEarningsPage: 'earnings', driverProfilePage: 'profile', adminOverview: 'overview', adminBookings: 'bookings', adminDrivers: 'drivers', adminShareRide: 'shareRide', adminPricingPage: 'fare', adminReportsPage: 'reports', adminSafetyPage: 'safety' };
      const key = aliases[rawKey] || rawKey;
      const label = button.querySelector('span');
      if (label && words[key]) label.textContent = words[key];
      else if (!label && words[key]) button.setAttribute('aria-label', words[key]);
    });
    doc.querySelectorAll('[data-gv-placeholder-key]').forEach(element => {
      const key = element.getAttribute('data-gv-placeholder-key');
      if (words[key]) element.setAttribute('placeholder', words[key]);
    });
    const homeLink = doc.querySelector('.page-head a[href="index.html"]');
    if (homeLink) homeLink.textContent = words.homeLink;
    const selectorLabel = doc.querySelector('#gvLanguageLabel');
    if (selectorLabel) selectorLabel.textContent = words.language;
  }

  function init(doc, win) {
    if (!doc || !win) return;
    const storage = (() => { try { return win.localStorage; } catch (_) { return null; } })();
    let current = getPreferredLanguage(win.navigator && win.navigator.languages, storage);
    const host = doc.createElement('section');
    host.className = 'gv-language-switch card';
    host.innerHTML = '<label id="gvLanguageLabel" for="gvLanguageSelect">भाषा निवडा</label><select id="gvLanguageSelect" aria-label="Choose language"></select>';
    const header = doc.querySelector('.page-head');
    if (header && header.parentNode) header.parentNode.insertBefore(host, header.nextSibling);
    const select = host.querySelector('#gvLanguageSelect');
    LANGUAGES.forEach(item => {
      const option = doc.createElement('option');
      option.value = item.code;
      option.textContent = item.label;
      select.appendChild(option);
    });
    select.value = current;
    applyLanguage(current, doc);
    select.addEventListener('change', () => {
      try {
        current = setPreferredLanguage(select.value, storage);
        applyLanguage(current, doc);
      } catch (_) {
        select.value = current;
      }
    });
  }

  const api = { detectLanguage, getPreferredLanguage, setPreferredLanguage, translate, getLanguageOptions, applyLanguage, init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GoVehicleLanguage = api;
  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => init(root.document, root));
    else init(root.document, root);
  }
})(typeof window !== 'undefined' ? window : globalThis);
