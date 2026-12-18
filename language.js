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

  Object.keys({"mr":{"driverAssistantTitle":"स्मार्ट ड्रायव्हर सहाय्यक","driverAssistantHelp":"तुमच्या मंजूर वाहनाशी जुळणाऱ्या प्रलंबित बुकिंग सूचना.","adminInsightsTitle":"स्मार्ट व्यवसाय विश्लेषण","adminInsightsHelp":"बुकिंग डेटावर आधारित लोकप्रिय मार्ग, वाहन आणि अंदाजित बुकिंग मूल्य.","onlineDrivers":"Online मंजूर ड्रायव्हर","estimatedValue":"अंदाजित बुकिंग मूल्य","notActualRevenue":"प्रत्यक्ष महसूल नाही","popularRoutes":"लोकप्रिय मार्ग","bookingCount":"बुकिंग","noRouteData":"अद्याप पुरेशी मार्ग माहिती उपलब्ध नाही.","vehicleTypes":"वाहन प्रकार","serviceTypes":"सेवा प्रकार","noInfo":"माहिती उपलब्ध नाही","driverOffline":"Smart सूचना पाहण्यासाठी आधी Online व्हा.","noMatchingBookings":"तुमच्या वाहनाशी जुळणारी नवीन प्रलंबित बुकिंग सध्या नाही."},"hi":{"driverAssistantTitle":"स्मार्ट ड्राइवर सहायक","driverAssistantHelp":"आपके स्वीकृत वाहन से मेल खाने वाली लंबित बुकिंग सुझाव।","adminInsightsTitle":"स्मार्ट बिज़नेस विश्लेषण","adminInsightsHelp":"बुकिंग डेटा के आधार पर लोकप्रिय मार्ग, वाहन और अनुमानित बुकिंग मूल्य।","onlineDrivers":"Online स्वीकृत ड्राइवर","estimatedValue":"अनुमानित बुकिंग मूल्य","notActualRevenue":"वास्तविक आय नहीं","popularRoutes":"लोकप्रिय मार्ग","bookingCount":"बुकिंग","noRouteData":"अभी पर्याप्त मार्ग डेटा उपलब्ध नहीं है।","vehicleTypes":"वाहन प्रकार","serviceTypes":"सेवा प्रकार","noInfo":"जानकारी उपलब्ध नहीं","driverOffline":"सुझाव देखने के लिए पहले Online हों।","noMatchingBookings":"आपके वाहन से मेल खाने वाली लंबित बुकिंग अभी नहीं है।"},"en":{"driverAssistantTitle":"Smart Driver Assistant","driverAssistantHelp":"Pending booking suggestions that match your approved vehicle.","adminInsightsTitle":"Smart Business Insights","adminInsightsHelp":"Popular routes, vehicles and estimated booking value based on booking data.","onlineDrivers":"Approved online drivers","estimatedValue":"Estimated booking value","notActualRevenue":"Not actual revenue","popularRoutes":"Popular routes","bookingCount":"bookings","noRouteData":"Not enough route data yet.","vehicleTypes":"Vehicle types","serviceTypes":"Service types","noInfo":"No information available","driverOffline":"Go Online to see smart suggestions.","noMatchingBookings":"No new pending bookings currently match your vehicle."},"gu":{"driverAssistantTitle":"સ્માર્ટ ડ્રાઇવર સહાયક","driverAssistantHelp":"તમારા મંજૂર વાહન સાથે મેળ ખાતી બુકિંગ સૂચનાઓ.","adminInsightsTitle":"સ્માર્ટ બિઝનેસ વિશ્લેષણ","adminInsightsHelp":"બુકિંગ ડેટા પરથી લોકપ્રિય માર્ગો, વાહનો અને અંદાજિત બુકિંગ મૂલ્ય.","onlineDrivers":"Online મંજૂર ડ્રાઇવર","estimatedValue":"અંદાજિત બુકિંગ મૂલ્ય","notActualRevenue":"વાસ્તવિક આવક નથી","popularRoutes":"લોકપ્રિય માર્ગો","bookingCount":"બુકિંગ","noRouteData":"હજુ પૂરતો માર્ગ ડેટા નથી.","vehicleTypes":"વાહન પ્રકાર","serviceTypes":"સેવા પ્રકાર","noInfo":"માહિતી ઉપલબ્ધ નથી","driverOffline":"સૂચનો જોવા માટે પહેલાં Online થાઓ.","noMatchingBookings":"તમારા વાહન સાથે મેળ ખાતી બુકિંગ હાલમાં નથી."},"kn":{"driverAssistantTitle":"ಸ್ಮಾರ್ಟ್ ಚಾಲಕ ಸಹಾಯಕ","driverAssistantHelp":"ನಿಮ್ಮ ಅನುಮೋದಿತ ವಾಹನಕ್ಕೆ ಹೊಂದುವ ಬಾಕಿ ಬುಕಿಂಗ್ ಸೂಚನೆಗಳು.","adminInsightsTitle":"ಸ್ಮಾರ್ಟ್ ವ್ಯವಹಾರ ವಿಶ್ಲೇಷಣೆ","adminInsightsHelp":"ಬುಕಿಂಗ್ ಮಾಹಿತಿಯ ಆಧಾರದ ಮೇಲೆ ಜನಪ್ರಿಯ ಮಾರ್ಗಗಳು, ವಾಹನಗಳು ಮತ್ತು ಅಂದಾಜು ಬುಕಿಂಗ್ ಮೌಲ್ಯ.","onlineDrivers":"Online ಅನುಮೋದಿತ ಚಾಲಕರು","estimatedValue":"ಅಂದಾಜು ಬುಕಿಂಗ್ ಮೌಲ್ಯ","notActualRevenue":"ನಿಜವಾದ ಆದಾಯವಲ್ಲ","popularRoutes":"ಜನಪ್ರಿಯ ಮಾರ್ಗಗಳು","bookingCount":"ಬುಕಿಂಗ್‌ಗಳು","noRouteData":"ಇನ್ನೂ ಸಾಕಷ್ಟು ಮಾರ್ಗ ಮಾಹಿತಿ ಇಲ್ಲ.","vehicleTypes":"ವಾಹನ ಪ್ರಕಾರಗಳು","serviceTypes":"ಸೇವೆಯ ಪ್ರಕಾರಗಳು","noInfo":"ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ","driverOffline":"ಸೂಚನೆಗಳಿಗಾಗಿ ಮೊದಲು Online ಆಗಿ.","noMatchingBookings":"ನಿಮ್ಮ ವಾಹನಕ್ಕೆ ಹೊಂದುವ ಬಾಕಿ ಬುಕಿಂಗ್ ಇಲ್ಲ."},"te":{"driverAssistantTitle":"స్మార్ట్ డ్రైవర్ సహాయకుడు","driverAssistantHelp":"మీ ఆమోదిత వాహనానికి సరిపోయే పెండింగ్ బుకింగ్ సూచనలు.","adminInsightsTitle":"స్మార్ట్ వ్యాపార విశ్లేషణ","adminInsightsHelp":"బుకింగ్ డేటా ఆధారంగా ప్రసిద్ధ మార్గాలు, వాహనాలు మరియు అంచనా బుకింగ్ విలువ.","onlineDrivers":"Online ఆమోదిత డ్రైవర్లు","estimatedValue":"అంచనా బుకింగ్ విలువ","notActualRevenue":"నిజమైన ఆదాయం కాదు","popularRoutes":"ప్రసిద్ధ మార్గాలు","bookingCount":"బుకింగ్‌లు","noRouteData":"ఇంకా సరిపడా మార్గ సమాచారం లేదు.","vehicleTypes":"వాహన రకాలు","serviceTypes":"సేవ రకాలు","noInfo":"సమాచారం అందుబాటులో లేదు","driverOffline":"సూచనల కోసం ముందుగా Online అవ్వండి.","noMatchingBookings":"మీ వాహనానికి సరిపోయే పెండింగ్ బుకింగ్‌లు లేవు."},"ta":{"driverAssistantTitle":"ஸ்மார்ட் ஓட்டுநர் உதவியாளர்","driverAssistantHelp":"உங்கள் அங்கீகரிக்கப்பட்ட வாகனத்திற்குப் பொருந்தும் நிலுவை முன்பதிவு பரிந்துரைகள்.","adminInsightsTitle":"ஸ்மார்ட் வணிக பகுப்பாய்வு","adminInsightsHelp":"முன்பதிவு தரவின் அடிப்படையில் பிரபலமான வழிகள், வாகனங்கள் மற்றும் மதிப்பிடப்பட்ட முன்பதிவு மதிப்பு.","onlineDrivers":"Online அங்கீகரிக்கப்பட்ட ஓட்டுநர்கள்","estimatedValue":"மதிப்பிடப்பட்ட முன்பதிவு மதிப்பு","notActualRevenue":"உண்மையான வருவாய் அல்ல","popularRoutes":"பிரபலமான வழிகள்","bookingCount":"முன்பதிவுகள்","noRouteData":"இன்னும் போதுமான வழித் தரவு இல்லை.","vehicleTypes":"வாகன வகைகள்","serviceTypes":"சேவை வகைகள்","noInfo":"தகவல் இல்லை","driverOffline":"பரிந்துரைகளைப் பார்க்க முதலில் Online ஆகவும்.","noMatchingBookings":"உங்கள் வாகனத்திற்குப் பொருந்தும் நிலுவை முன்பதிவுகள் இல்லை."},"bn":{"driverAssistantTitle":"স্মার্ট ড্রাইভার সহায়ক","driverAssistantHelp":"আপনার অনুমোদিত গাড়ির সঙ্গে মেলে এমন অপেক্ষমাণ বুকিংয়ের পরামর্শ।","adminInsightsTitle":"স্মার্ট ব্যবসায়িক বিশ্লেষণ","adminInsightsHelp":"বুকিং তথ্যের ভিত্তিতে জনপ্রিয় রুট, গাড়ি এবং আনুমানিক বুকিং মূল্য।","onlineDrivers":"Online অনুমোদিত চালক","estimatedValue":"আনুমানিক বুকিং মূল্য","notActualRevenue":"প্রকৃত আয় নয়","popularRoutes":"জনপ্রিয় রুট","bookingCount":"বুকিং","noRouteData":"এখনও পর্যাপ্ত রুটের তথ্য নেই।","vehicleTypes":"গাড়ির ধরন","serviceTypes":"পরিষেবার ধরন","noInfo":"তথ্য নেই","driverOffline":"পরামর্শ দেখতে আগে Online হন।","noMatchingBookings":"আপনার গাড়ির সঙ্গে মেলে এমন অপেক্ষমাণ বুকিং নেই."}}).forEach(code => Object.assign(TEXT[code], {"mr":{"driverAssistantTitle":"स्मार्ट ड्रायव्हर सहाय्यक","driverAssistantHelp":"तुमच्या मंजूर वाहनाशी जुळणाऱ्या प्रलंबित बुकिंग सूचना.","adminInsightsTitle":"स्मार्ट व्यवसाय विश्लेषण","adminInsightsHelp":"बुकिंग डेटावर आधारित लोकप्रिय मार्ग, वाहन आणि अंदाजित बुकिंग मूल्य.","onlineDrivers":"Online मंजूर ड्रायव्हर","estimatedValue":"अंदाजित बुकिंग मूल्य","notActualRevenue":"प्रत्यक्ष महसूल नाही","popularRoutes":"लोकप्रिय मार्ग","bookingCount":"बुकिंग","noRouteData":"अद्याप पुरेशी मार्ग माहिती उपलब्ध नाही.","vehicleTypes":"वाहन प्रकार","serviceTypes":"सेवा प्रकार","noInfo":"माहिती उपलब्ध नाही","driverOffline":"Smart सूचना पाहण्यासाठी आधी Online व्हा.","noMatchingBookings":"तुमच्या वाहनाशी जुळणारी नवीन प्रलंबित बुकिंग सध्या नाही."},"hi":{"driverAssistantTitle":"स्मार्ट ड्राइवर सहायक","driverAssistantHelp":"आपके स्वीकृत वाहन से मेल खाने वाली लंबित बुकिंग सुझाव।","adminInsightsTitle":"स्मार्ट बिज़नेस विश्लेषण","adminInsightsHelp":"बुकिंग डेटा के आधार पर लोकप्रिय मार्ग, वाहन और अनुमानित बुकिंग मूल्य।","onlineDrivers":"Online स्वीकृत ड्राइवर","estimatedValue":"अनुमानित बुकिंग मूल्य","notActualRevenue":"वास्तविक आय नहीं","popularRoutes":"लोकप्रिय मार्ग","bookingCount":"बुकिंग","noRouteData":"अभी पर्याप्त मार्ग डेटा उपलब्ध नहीं है।","vehicleTypes":"वाहन प्रकार","serviceTypes":"सेवा प्रकार","noInfo":"जानकारी उपलब्ध नहीं","driverOffline":"सुझाव देखने के लिए पहले Online हों।","noMatchingBookings":"आपके वाहन से मेल खाने वाली लंबित बुकिंग अभी नहीं है।"},"en":{"driverAssistantTitle":"Smart Driver Assistant","driverAssistantHelp":"Pending booking suggestions that match your approved vehicle.","adminInsightsTitle":"Smart Business Insights","adminInsightsHelp":"Popular routes, vehicles and estimated booking value based on booking data.","onlineDrivers":"Approved online drivers","estimatedValue":"Estimated booking value","notActualRevenue":"Not actual revenue","popularRoutes":"Popular routes","bookingCount":"bookings","noRouteData":"Not enough route data yet.","vehicleTypes":"Vehicle types","serviceTypes":"Service types","noInfo":"No information available","driverOffline":"Go Online to see smart suggestions.","noMatchingBookings":"No new pending bookings currently match your vehicle."},"gu":{"driverAssistantTitle":"સ્માર્ટ ડ્રાઇવર સહાયક","driverAssistantHelp":"તમારા મંજૂર વાહન સાથે મેળ ખાતી બુકિંગ સૂચનાઓ.","adminInsightsTitle":"સ્માર્ટ બિઝનેસ વિશ્લેષણ","adminInsightsHelp":"બુકિંગ ડેટા પરથી લોકપ્રિય માર્ગો, વાહનો અને અંદાજિત બુકિંગ મૂલ્ય.","onlineDrivers":"Online મંજૂર ડ્રાઇવર","estimatedValue":"અંદાજિત બુકિંગ મૂલ્ય","notActualRevenue":"વાસ્તવિક આવક નથી","popularRoutes":"લોકપ્રિય માર્ગો","bookingCount":"બુકિંગ","noRouteData":"હજુ પૂરતો માર્ગ ડેટા નથી.","vehicleTypes":"વાહન પ્રકાર","serviceTypes":"સેવા પ્રકાર","noInfo":"માહિતી ઉપલબ્ધ નથી","driverOffline":"સૂચનો જોવા માટે પહેલાં Online થાઓ.","noMatchingBookings":"તમારા વાહન સાથે મેળ ખાતી બુકિંગ હાલમાં નથી."},"kn":{"driverAssistantTitle":"ಸ್ಮಾರ್ಟ್ ಚಾಲಕ ಸಹಾಯಕ","driverAssistantHelp":"ನಿಮ್ಮ ಅನುಮೋದಿತ ವಾಹನಕ್ಕೆ ಹೊಂದುವ ಬಾಕಿ ಬುಕಿಂಗ್ ಸೂಚನೆಗಳು.","adminInsightsTitle":"ಸ್ಮಾರ್ಟ್ ವ್ಯವಹಾರ ವಿಶ್ಲೇಷಣೆ","adminInsightsHelp":"ಬುಕಿಂಗ್ ಮಾಹಿತಿಯ ಆಧಾರದ ಮೇಲೆ ಜನಪ್ರಿಯ ಮಾರ್ಗಗಳು, ವಾಹನಗಳು ಮತ್ತು ಅಂದಾಜು ಬುಕಿಂಗ್ ಮೌಲ್ಯ.","onlineDrivers":"Online ಅನುಮೋದಿತ ಚಾಲಕರು","estimatedValue":"ಅಂದಾಜು ಬುಕಿಂಗ್ ಮೌಲ್ಯ","notActualRevenue":"ನಿಜವಾದ ಆದಾಯವಲ್ಲ","popularRoutes":"ಜನಪ್ರಿಯ ಮಾರ್ಗಗಳು","bookingCount":"ಬುಕಿಂಗ್‌ಗಳು","noRouteData":"ಇನ್ನೂ ಸಾಕಷ್ಟು ಮಾರ್ಗ ಮಾಹಿತಿ ಇಲ್ಲ.","vehicleTypes":"ವಾಹನ ಪ್ರಕಾರಗಳು","serviceTypes":"ಸೇವೆಯ ಪ್ರಕಾರಗಳು","noInfo":"ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ","driverOffline":"ಸೂಚನೆಗಳಿಗಾಗಿ ಮೊದಲು Online ಆಗಿ.","noMatchingBookings":"ನಿಮ್ಮ ವಾಹನಕ್ಕೆ ಹೊಂದುವ ಬಾಕಿ ಬುಕಿಂಗ್ ಇಲ್ಲ."},"te":{"driverAssistantTitle":"స్మార్ట్ డ్రైవర్ సహాయకుడు","driverAssistantHelp":"మీ ఆమోదిత వాహనానికి సరిపోయే పెండింగ్ బుకింగ్ సూచనలు.","adminInsightsTitle":"స్మార్ట్ వ్యాపార విశ్లేషణ","adminInsightsHelp":"బుకింగ్ డేటా ఆధారంగా ప్రసిద్ధ మార్గాలు, వాహనాలు మరియు అంచనా బుకింగ్ విలువ.","onlineDrivers":"Online ఆమోదిత డ్రైవర్లు","estimatedValue":"అంచనా బుకింగ్ విలువ","notActualRevenue":"నిజమైన ఆదాయం కాదు","popularRoutes":"ప్రసిద్ధ మార్గాలు","bookingCount":"బుకింగ్‌లు","noRouteData":"ఇంకా సరిపడా మార్గ సమాచారం లేదు.","vehicleTypes":"వాహన రకాలు","serviceTypes":"సేవ రకాలు","noInfo":"సమాచారం అందుబాటులో లేదు","driverOffline":"సూచనల కోసం ముందుగా Online అవ్వండి.","noMatchingBookings":"మీ వాహనానికి సరిపోయే పెండింగ్ బుకింగ్‌లు లేవు."},"ta":{"driverAssistantTitle":"ஸ்மார்ட் ஓட்டுநர் உதவியாளர்","driverAssistantHelp":"உங்கள் அங்கீகரிக்கப்பட்ட வாகனத்திற்குப் பொருந்தும் நிலுவை முன்பதிவு பரிந்துரைகள்.","adminInsightsTitle":"ஸ்மார்ட் வணிக பகுப்பாய்வு","adminInsightsHelp":"முன்பதிவு தரவின் அடிப்படையில் பிரபலமான வழிகள், வாகனங்கள் மற்றும் மதிப்பிடப்பட்ட முன்பதிவு மதிப்பு.","onlineDrivers":"Online அங்கீகரிக்கப்பட்ட ஓட்டுநர்கள்","estimatedValue":"மதிப்பிடப்பட்ட முன்பதிவு மதிப்பு","notActualRevenue":"உண்மையான வருவாய் அல்ல","popularRoutes":"பிரபலமான வழிகள்","bookingCount":"முன்பதிவுகள்","noRouteData":"இன்னும் போதுமான வழித் தரவு இல்லை.","vehicleTypes":"வாகன வகைகள்","serviceTypes":"சேவை வகைகள்","noInfo":"தகவல் இல்லை","driverOffline":"பரிந்துரைகளைப் பார்க்க முதலில் Online ஆகவும்.","noMatchingBookings":"உங்கள் வாகனத்திற்குப் பொருந்தும் நிலுவை முன்பதிவுகள் இல்லை."},"bn":{"driverAssistantTitle":"স্মার্ট ড্রাইভার সহায়ক","driverAssistantHelp":"আপনার অনুমোদিত গাড়ির সঙ্গে মেলে এমন অপেক্ষমাণ বুকিংয়ের পরামর্শ।","adminInsightsTitle":"স্মার্ট ব্যবসায়িক বিশ্লেষণ","adminInsightsHelp":"বুকিং তথ্যের ভিত্তিতে জনপ্রিয় রুট, গাড়ি এবং আনুমানিক বুকিং মূল্য।","onlineDrivers":"Online অনুমোদিত চালক","estimatedValue":"আনুমানিক বুকিং মূল্য","notActualRevenue":"প্রকৃত আয় নয়","popularRoutes":"জনপ্রিয় রুট","bookingCount":"বুকিং","noRouteData":"এখনও পর্যাপ্ত রুটের তথ্য নেই।","vehicleTypes":"গাড়ির ধরন","serviceTypes":"পরিষেবার ধরন","noInfo":"তথ্য নেই","driverOffline":"পরামর্শ দেখতে আগে Online হন।","noMatchingBookings":"আপনার গাড়ির সঙ্গে মেলে এমন অপেক্ষমাণ বুকিং নেই."}}[code]));

  function normalizeLanguage(tag) {
    const code = String(tag || '').toLowerCase().split(/[-_]/)[0];
    return LANGUAGES.some(item => item.code === code) ? code : 'mr';
  }

  function detectLanguage(preferred) {
    const candidates = Array.isArray(preferred) ? preferred : [preferred];
    for (const candidate of candidates) {
      const code = String(candidate || '').toLowerCase().split(/[-_]/)[0];
      if (LANGUAGES.some(item => item.code === code)) return code;
    }
    return 'mr';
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
    try {
      if (storage && typeof storage.setItem === 'function') storage.setItem(STORAGE_KEY, language);
    } catch (_) {
      // Keep the current session usable when browser storage is unavailable.
    }
    return language;
  }

  function translate(key, language) {
    const selected = LANGUAGES.some(item => item.code === language) ? language : 'mr';
    return (TEXT[selected] && TEXT[selected][key]) || (TEXT.mr && TEXT.mr[key]) || key;
  }

  function getLanguageOptions() {
    return LANGUAGES.map(item => ({ code: item.code, label: item.label }));
  }

  const translatedNodes = new WeakMap();
  const translatedAttributes = new WeakMap();
  let activeLanguage = 'mr';
  let domObserver = null;

  function uiDictionary(language) {
    const all = root.GoVehicleUiTranslations && root.GoVehicleUiTranslations.dictionaries;
    return all && all[language] ? all[language] : {};
  }

  function translateExact(source, language) {
    const dictionary = uiDictionary(language);
    if (Object.prototype.hasOwnProperty.call(dictionary, source)) return dictionary[source];
    const htmlEntitySource = source.replace(/\n/g, '&#10;');
    if (Object.prototype.hasOwnProperty.call(dictionary, htmlEntitySource)) return dictionary[htmlEntitySource].replace(/&#10;/g, '\n');
    // Translate known full phrases inside dynamic status strings while preserving IDs, names and numbers.
    let output = source;
    Object.keys(dictionary).filter(key => (key.length >= 8 || (key.endsWith(' ') && key.length >= 5)) && output.includes(key))
      .sort((a, b) => b.length - a.length)
      .forEach(key => { output = output.split(key).join(dictionary[key]); });
    return output;
  }

  function translateText(value, language) {
    const source = String(value == null ? '' : value);
    const match = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return source;
    return match[1] + translateExact(match[2], language) + match[3];
  }

  function translateTextNode(node, language) {
    if (!node || node.nodeType !== 3 || !node.parentElement) return;
    if (node.parentElement.closest('script,style,textarea,noscript')) return;
    const current = node.nodeValue || '';
    const prior = translatedNodes.get(node);
    const source = prior && prior.last === current ? prior.source : current;
    const match = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return;
    const translated = translateText(source, language);
    translatedNodes.set(node, { source, last: translated });
    if (translated !== current) node.nodeValue = translated;
  }

  function translateAttributes(node, language) {
    if (!node || node.nodeType !== 1) return;
    const names = ['placeholder', 'title', 'aria-label', 'alt'];
    if (['button', 'submit', 'reset'].includes(String(node.type || '').toLowerCase())) names.push('value');
    names.forEach(name => {
      if (!node.hasAttribute(name)) return;
      let state = translatedAttributes.get(node);
      if (!state) { state = {}; translatedAttributes.set(node, state); }
      const current = node.getAttribute(name) || '';
      const prior = state[name];
      const source = prior && prior.last === current ? prior.source : current;
      const translated = translateExact(source, language);
      state[name] = { source, last: translated };
      if (translated !== current) node.setAttribute(name, translated);
    });
  }

  function translateSubtree(node, language) {
    if (!node) return;
    if (node.nodeType === 3) { translateTextNode(node, language); return; }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    if (node.nodeType === 1) translateAttributes(node, language);
    const doc = node.ownerDocument || (node.nodeType === 9 ? node : null);
    if (!doc || !doc.createTreeWalker) return;
    const walker = doc.createTreeWalker(node, 4);
    let textNode;
    while ((textNode = walker.nextNode())) translateTextNode(textNode, language);
    if (node.querySelectorAll) node.querySelectorAll('[placeholder],[title],[aria-label]').forEach(el => translateAttributes(el, language));
  }

  function observeTranslations(doc) {
    if (domObserver || !root.MutationObserver || !doc.documentElement) return;
    domObserver = new root.MutationObserver(records => {
      records.forEach(record => {
        if (record.type === 'characterData') translateTextNode(record.target, activeLanguage);
        if (record.type === 'attributes') translateAttributes(record.target, activeLanguage);
        if (record.type === 'childList') record.addedNodes.forEach(node => translateSubtree(node, activeLanguage));
      });
    });
    domObserver.observe(doc.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label', 'alt', 'value']
    });
  }

  function applyLanguage(language, doc) {
    if (!doc) return;
    const selected = LANGUAGES.some(item => item.code === language) ? language : 'mr';
    activeLanguage = selected;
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
    translateSubtree(doc, selected);
    observeTranslations(doc);
  }

  function init(doc, win) {
    if (!doc || !win) return;
    const storage = (() => { try { return win.localStorage; } catch (_) { return null; } })();
    let current = getPreferredLanguage(win.navigator && (win.navigator.languages && win.navigator.languages.length ? win.navigator.languages : [win.navigator.language]), storage);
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

  function translateUiText(value, language) { return translateExact(String(value == null ? '' : value), language); }

  const api = { detectLanguage, getPreferredLanguage, setPreferredLanguage, translate, translateText, translateUiText, getLanguageOptions, applyLanguage, init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GoVehicleLanguage = api;
  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => init(root.document, root));
    else init(root.document, root);
  }
})(typeof window !== 'undefined' ? window : globalThis);
