/**
 * YatraGuard — Offline Emergency Phrase Cards & Speech Helper
 * Languages: English, Kannada (ಕನ್ನಡ), Hindi (हिन्दी), Tamil (தமிழ்), Malayalam (മലയാളം)
 */

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', bcp47: 'en-IN' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം', bcp47: 'ml-IN' }
];

export const EMERGENCY_PHRASES = [
  {
    id: 'help',
    icon: '🆘',
    en: 'Please help me! This is an emergency.',
    kn: 'ದಯವಿಟ್ಟು ನನಗೆ ಸಹಾಯ ಮಾಡಿ! ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿ.',
    hi: 'कृपया मेरी मदद करें! यह एक आपात स्थिति है।',
    ta: 'தயவுசெய்து எனக்கு உதவுங்கள்! இது அவசரநிலை.',
    ml: 'ദയവായി എന്നെ സഹായിക്കൂ! ഇത് അടിയന്തരാവസ്ഥയാണ്.',
    pron: {
      kn: 'Dayavittu nanage sahaaya maadi! Idu turtu paristhiti.',
      hi: 'Kripaya meri madad karein! Yeh ek aapaat sthiti hai.',
      ta: 'Dayavuseydu enakku udavungal! Idu avasaranilai.',
      ml: 'Dayavaayi enne sahaayikkoo! Ithu adiyantharaavasthayaanu.'
    }
  },
  {
    id: 'hospital',
    icon: '🏥',
    en: 'I need a hospital / ambulance urgently.',
    kn: 'ನನಗೆ ತಕ್ಷಣ ಆಸ್ಪತ್ರೆ / ಆಂಬ್ಯುಲೆನ್ಸ್ ಬೇಕು.',
    hi: 'मुझे तुरंत अस्पताल / एम्बुलेंस चाहिए।',
    ta: 'எனக்கு உடனடியாக மருத்துவமனை / ஆம்புலன்ஸ் தேவை.',
    ml: 'എനിക്ക് ഉടൻ ആശുപത്രി / ആംബുലൻസ് ആവശ്യമാണ്.',
    pron: {
      kn: 'Nanage takshana aaspatre / ambulance beku.',
      hi: 'Mujhe turant aspataal / ambulance chahiye.',
      ta: 'Enakku udanadiyaaga maruthuvamanai / ambulance thevai.',
      ml: 'Enikku udan aashupathri / ambulance aavashyamaanu.'
    }
  },
  {
    id: 'police',
    icon: '🚓',
    en: 'Please call the police (112).',
    kn: 'ದಯವಿಟ್ಟು ಪೊಲೀಸರಿಗೆ (112) ಕರೆ ಮಾಡಿ.',
    hi: 'कृपया पुलिस (112) को कॉल करें।',
    ta: 'தயவுசெய்து காவல்துறையை (112) அழைக்கவும்.',
    ml: 'ദയവായി പോലീസിനെ (112) വിളിക്കൂ.',
    pron: {
      kn: 'Dayavittu police-arige (112) kare maadi.',
      hi: 'Kripaya police (112) ko call karein.',
      ta: 'Dayavuseydu kaavalthuraiyai (112) azhaikkavum.',
      ml: 'Dayavaayi police-ine (112) vilikkoo.'
    }
  },
  {
    id: 'lost',
    icon: '🧭',
    en: 'I am lost. Can you show me the main road?',
    kn: 'ನಾನು ದಾರಿ ತಪ್ಪಿದ್ದೇನೆ. ಮುಖ್ಯ ರಸ್ತೆ ತೋರಿಸುತ್ತೀರಾ?',
    hi: 'मैं रास्ता भटक गया/गई हूँ। क्या आप मुख्य सड़क दिखा सकते हैं?',
    ta: 'நான் வழி தவறிவிட்டேன். பிரதான சாலையை காட்டுவீர்களா?',
    ml: 'എനിക്ക് വഴി തെറ്റി. പ്രധാന റോഡ് കാണിച്ചുതരാമോ?',
    pron: {
      kn: 'Naanu daari tappiddene. Mukhya raste torisuttira?',
      hi: 'Main raasta bhatak gaya hoon. Kya aap mukhya sadak dikha sakte hain?',
      ta: 'Naan vazhi thavarivitten. Pradhaana saalaiyai kaattuveergalaa?',
      ml: 'Enikku vazhi thetti. Pradhaana road kaanichutharaamo?'
    }
  },
  {
    id: 'injured',
    icon: '🩹',
    en: 'I am injured and cannot walk.',
    kn: 'ನನಗೆ ಗಾಯವಾಗಿದೆ, ನಡೆಯಲು ಆಗುತ್ತಿಲ್ಲ.',
    hi: 'मुझे चोट लगी है और मैं चल नहीं सकता/सकती।',
    ta: 'எனக்கு காயம் ஏற்பட்டுள்ளது, என்னால் நடக்க முடியவில்லை.',
    ml: 'എനിക്ക് പരിക്കേറ്റു, നടക്കാൻ കഴിയുന്നില്ല.',
    pron: {
      kn: 'Nanage gaayavaagide, nadeyalu aaguttilla.',
      hi: 'Mujhe chot lagi hai aur main chal nahi sakta.',
      ta: 'Enakku kaayam erpattulladhu, ennaal nadakka mudiyavillai.',
      ml: 'Enikku parikketttu, nadakkaan kazhiyunnilla.'
    }
  },
  {
    id: 'water',
    icon: '💧',
    en: 'Please give me clean drinking water.',
    kn: 'ದಯವಿಟ್ಟು ಕುಡಿಯಲು ಶುದ್ಧ ನೀರು ಕೊಡಿ.',
    hi: 'कृपया मुझे पीने का साफ पानी दीजिए।',
    ta: 'தயவுசெய்து குடிக்க சுத்தமான தண்ணீர் கொடுங்கள்.',
    ml: 'ദയവായി കുടിക്കാൻ ശുദ്ധജലം തരൂ.',
    pron: {
      kn: 'Dayavittu kudiyalu shuddha neeru kodi.',
      hi: 'Kripaya mujhe peene ka saaf paani dijiye.',
      ta: 'Dayavuseydu kudikka suththamaana thanneer kodungal.',
      ml: 'Dayavaayi kudikkaan shuddhajalam tharoo.'
    }
  },
  {
    id: 'phone',
    icon: '📱',
    en: 'My phone battery is low. May I make an emergency call?',
    kn: 'ನನ್ನ ಫೋನ್ ಬ್ಯಾಟರಿ ಕಡಿಮೆಯಿದೆ. ತುರ್ತು ಕರೆ ಮಾಡಬಹುದೇ?',
    hi: 'मेरे फोन की बैटरी कम है। क्या मैं आपातकालीन कॉल कर सकता/सकती हूँ?',
    ta: 'என் போன் பேட்டரி குறைவாக உள்ளது. அவசர அழைப்பு செய்யலாமா?',
    ml: 'എന്റെ ഫോൺ ബാറ്ററി കുറവാണ്. അടിയന്തര കോൾ ചെയ്യാമോ?',
    pron: {
      kn: 'Nanna phone battery kadimeyide. Turtu kare maadabahude?',
      hi: 'Mere phone ki battery kam hai. Kya main call kar sakta hoon?',
      ta: 'En phone battery kuraivaaga ulladhu. Avasara azhaippu seyyaalamaa?',
      ml: 'Ente phone battery kuravaanu. Adiyanthara call cheyyaamo?'
    }
  },
  {
    id: 'family',
    icon: '👨‍👩‍👧',
    en: 'Please contact my family using my YatraGuard Safety Passport.',
    kn: 'ನನ್ನ ಯಾತ್ರಾಗಾರ್ಡ್ ಸೇಫ್ಟಿ ಪಾಸ್‌ಪೋರ್ಟ್ ಬಳಸಿ ನನ್ನ ಕುಟುಂಬವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    hi: 'कृपया मेरे यात्रागार्ड सेफ्टी पासपोर्ट से मेरे परिवार से संपर्क करें।',
    ta: 'என் யாத்ராகார்ட் பாதுகாப்பு பாஸ்போர்ட் மூலம் என் குடும்பத்தைத் தொடர்பு கொள்ளவும்.',
    ml: 'എന്റെ യാത്രാഗാർഡ് സേഫ്റ്റി പാസ്പോർട്ട് വഴി എന്റെ കുടുംബത്തെ ബന്ധപ്പെടൂ.',
    pron: {
      kn: 'Nanna YatraGuard Safety Passport balasi kutumbavannu samparkisi.',
      hi: 'Kripaya mere YatraGuard Safety Passport se parivaar se sampark karein.',
      ta: 'En YatraGuard Safety Passport moolam kudumbathai thodarbu kollavum.',
      ml: 'Ente YatraGuard Safety Passport vazhi kudumbathe bandhappedoo.'
    }
  }
];

export function speakText(text, langCode = 'en') {
  if (!('speechSynthesis' in window)) return { ok: false, reason: 'Speech output is not supported on this browser.' };
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const meta = SUPPORTED_LANGUAGES.find((l) => l.code === langCode) || SUPPORTED_LANGUAGES[0];
    utter.lang = meta.bcp47;
    utter.rate = 0.92;
    const voices = window.speechSynthesis.getVoices() || [];
    const matched = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(langCode));
    if (matched) utter.voice = matched;
    window.speechSynthesis.speak(utter);
    return { ok: true, usedVoice: matched ? matched.name : 'Default' };
  } catch (e) {
    return { ok: false, reason: e.message || 'Unable to speak text.' };
  }
}
