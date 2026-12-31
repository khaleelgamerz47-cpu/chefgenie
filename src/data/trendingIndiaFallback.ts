export type TrendingLang = 'en' | 'hi' | 'kn';

export interface FallbackTrendingItem {
  id: string;
  rank: number;
  title: string;
  englishTitle: string;
  region: string;
  tagline: string;
  cookTime: number;
  calories: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  trendReason: string;
  imageUrl: string;
  fallbackImageUrl: string;
}

interface LocalizedEntry {
  englishTitle: string;
  titles: Record<TrendingLang, string>;
  regions: Record<TrendingLang, string>;
  taglines: Record<TrendingLang, string>;
  trendReasons: Record<TrendingLang, string>;
  cookTime: number;
  calories: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  image: string;
}

const ENTRIES: LocalizedEntry[] = [
  {
    englishTitle: 'Masala Dosa',
    titles: { en: 'Masala Dosa', hi: 'मसाला डोसा', kn: 'ಮಸಾಲಾ ದೋಸೆ' },
    regions: {
      en: 'Karnataka · South India',
      hi: 'कर्नाटक · दक्षिण भारत',
      kn: 'ಕರ್ನಾಟಕ · ದಕ್ಷಿಣ ಭಾರತ',
    },
    taglines: {
      en: 'Crisp golden fermented crepe layered with spiced potato masala, coconut chutney, and hot sambar.',
      hi: 'मसालेदार आलू भरकर बनी कुरकुरी सुनहरी डोसा, नारियल चटनी और गरमा-गरम सांभर के साथ।',
      kn: 'ಮಸಾಲೆಯುಕ್ತ ಆಲೂಗಡ್ಡೆ ಪಲ್ಯ, ತೆಂಗಿನಕಾಯಿ ಚಟ್ನಿ ಮತ್ತು ಬಿಸಿ ಸಾಂಬಾರ್‌ನೊಂದಿಗೆ ಗರಿಗರಿಯಾದ ದೋಸೆ.',
    },
    trendReasons: { en: 'Top Breakfast Search', hi: 'शीर्ष नाश्ता खोज', kn: 'ಟಾಪ್ ಉಪಾಹಾರ' },
    cookTime: 30,
    calories: 320,
    difficulty: 'Medium',
    image: '/assets/trending/masala-dosa.jpg',
  },
  {
    englishTitle: 'Butter Chicken',
    titles: { en: 'Butter Chicken', hi: 'बटर चिकन', kn: 'ಬಟರ್ ಚಿಕನ್' },
    regions: { en: 'Delhi · North India', hi: 'दिल्ली · उत्तर भारत', kn: 'ದೆಹಲಿ · ಉತ್ತರ ಭಾರತ' },
    taglines: {
      en: 'Tandoor-charred chicken simmered in a velvety tomato, butter, and kasuri methi gravy.',
      hi: 'तंदूर में भुना चिकन मखमली टमाटर, मक्खन और कसूरी मेथी की ग्रेवी में पकाया गया।',
      kn: 'ಕೆನೆಭರಿತ ಟೊಮ್ಯಾಟೊ, ಬೆಣ್ಣೆ ಮತ್ತು ಕಸೂರಿ ಮೇಥಿ ಗ್ರೇವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ತಂದೂರಿ ಚಿಕನ್.',
    },
    trendReasons: { en: 'Most Saved Classic', hi: 'सबसे पसंदीदा क्लासिक', kn: 'ಅತಿ ಹೆಚ್ಚು ಇಷ್ಟಪಟ್ಟ ಖಾದ್ಯ' },
    cookTime: 40,
    calories: 460,
    difficulty: 'Medium',
    image: '/assets/trending/butter-chicken.jpg',
  },
  {
    englishTitle: 'Paneer Butter Masala',
    titles: { en: 'Paneer Butter Masala', hi: 'पनीर बटर मसाला', kn: 'ಪನೀರ್ ಬಟರ್ ಮಸಾಲಾ' },
    regions: { en: 'Punjab · North India', hi: 'पंजाब · उत्तर भारत', kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ' },
    taglines: {
      en: 'Soft paneer cubes folded into rich, mildly spiced cashew-tomato makhani sauce.',
      hi: 'नरम पनीर के टुकड़े काजू-टमाटर की मलाईदार मखनी ग्रेवी में हल्के मसालों के साथ।',
      kn: 'ಮೃದುವಾದ ಪನೀರ್ ತುಂಡುಗಳನ್ನು ಗೋಡಂಬಿ-ಟೊಮ್ಯಾಟೊ ಮಖಾನಿ ಗ್ರೇವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ಜನಪ್ರಿಯ ಖಾದ್ಯ.',
    },
    trendReasons: { en: 'Vegetarian Favorite', hi: 'शाकाहारी पसंद', kn: 'ಸಸ್ಯಾಹಾರಿ ಪ್ರಿಯ' },
    cookTime: 30,
    calories: 410,
    difficulty: 'Easy',
    image: '/assets/trending/paneer-butter-masala.jpg',
  },
  {
    englishTitle: 'Hyderabadi Biryani',
    titles: { en: 'Hyderabadi Biryani', hi: 'हैदराबादी बिरयानी', kn: 'ಹೈದರಾಬಾದಿ ಬಿರಿಯಾನಿ' },
    regions: {
      en: 'Telangana · South India',
      hi: 'तेलंगाना · दक्षिण भारत',
      kn: 'ತೆಲಂಗಾಣ · ದಕ್ಷಿಣ ಭಾರತ',
    },
    taglines: {
      en: 'Fragrant saffron basmati layered with aromatic spices, caramelized onions, and tender meat.',
      hi: 'केसर वाले बासमती चावल, भुने प्याज़ और खड़े मसालों के साथ धीमी आंच पर बनी दम बिरयानी।',
      kn: 'ಕೇಸರಿ ಬಾಸ್ಮತಿ ಅಕ್ಕಿ, ಕರಿದ ಈರುಳ್ಳಿ ಮತ್ತು ಸುಗಂಧಿತ ಮಸಾಲೆಗಳೊಂದಿಗೆ ತಯಾರಿಸಿದ ದಮ್ ಬಿರಿಯಾನಿ.',
    },
    trendReasons: { en: 'Weekend Crowd-Pleaser', hi: 'वीकेंड स्पेशल', kn: 'ವೀಕೆಂಡ್ ವಿಶೇಷ' },
    cookTime: 60,
    calories: 520,
    difficulty: 'Hard',
    image: '/assets/trending/hyderabadi-biryani.jpg',
  },
  {
    englishTitle: 'Chole Bhature',
    titles: { en: 'Chole Bhature', hi: 'छोले भटूरे', kn: 'ಚೋಲೆ ಭಟೂರೆ' },
    regions: { en: 'Punjab · North India', hi: 'पंजाब · उत्तर भारत', kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ' },
    taglines: {
      en: 'Tangy, slow-simmered spiced chickpeas paired with puffy golden fried bhature.',
      hi: 'चटपटे मसालेदार छोले और फूले हुए सुनहरे भटूरों की लाजवाब जोड़ी।',
      kn: 'ಖಾರವಾದ ಮಸಾಲೆಯುಕ್ತ ಕಡಲೆಕಾಳು ಗ್ರೇವಿ ಮತ್ತು ಉಬ್ಬಿದ ಗರಿಗರಿ ಭಟೂರೆಯ ರುಚಿಕರ ಜೋಡಿ.',
    },
    trendReasons: { en: 'Trending Brunch Pick', hi: 'ट्रेंडिंग ब्रंच', kn: 'ಟ್ರೆಂಡಿಂಗ್ ಬ್ರಂಚ್' },
    cookTime: 45,
    calories: 540,
    difficulty: 'Medium',
    image: '/assets/trending/chole-bhature.jpg',
  },
  {
    englishTitle: 'Pav Bhaji',
    titles: { en: 'Pav Bhaji', hi: 'पाव भाजी', kn: 'ಪಾವ್ ಭಾಜಿ' },
    regions: { en: 'Maharashtra · West India', hi: 'महाराष्ट्र · पश्चिम भारत', kn: 'ಮಹಾರಾಷ್ಟ್ರ · ಪಶ್ಚಿಮ ಭಾರತ' },
    taglines: {
      en: 'Buttery mashed spiced vegetables served sizzling with toasted pav, lime, and crunchy onions.',
      hi: 'मक्खन में सिकी मसालेदार सब्ज़ियों की भाजी, टोस्टेड पाव, नींबू और प्याज़ के साथ।',
      kn: 'ಬೆಣ್ಣೆಯಲ್ಲಿ ಹುರಿದ ಪಾವ್, ನಿಂಬೆಹಣ್ಣು ಮತ್ತು ಈರುಳ್ಳಿಯೊಂದಿಗೆ ಬಿಸಿ ಮಸಾಲೆ ತರಕಾರಿ ಭಾಜಿ.',
    },
    trendReasons: { en: 'Street Food Icon', hi: 'स्ट्रीट फ़ूड स्टार', kn: 'ಸ್ಟ್ರೀಟ್ ಫುಡ್ ಐಕಾನ್' },
    cookTime: 35,
    calories: 390,
    difficulty: 'Easy',
    image: '/assets/trending/pav-bhaji.jpg',
  },
  {
    englishTitle: 'Palak Paneer',
    titles: { en: 'Palak Paneer', hi: 'पालक पनीर', kn: 'ಪಾಲಕ್ ಪನೀರ್' },
    regions: { en: 'North India', hi: 'उत्तर भारत', kn: 'ಉತ್ತರ ಭಾರತ' },
    taglines: {
      en: 'Fresh spinach puree gently spiced with garlic and cumin, studded with warm paneer cubes.',
      hi: 'ताज़े पालक, लहसुन और जीरे के तड़के के साथ सेहतमंद और स्वादिष्ट पनीर करी।',
      kn: 'ತಾಜಾ ಪಾಲಕ್, ಬೆಳ್ಳುಳ್ಳಿ ಮತ್ತು ಜೀರಿಗೆ ಒಗ್ಗರಣೆಯೊಂದಿಗೆ ಆರೋಗ್ಯಕರ ಪನೀರ್ ಗ್ರೇವಿ.',
    },
    trendReasons: { en: 'High-Protein Comfort', hi: 'हाई-प्रोटीन पसंद', kn: 'ಪ್ರೋಟೀನ್ ಭರಿತ' },
    cookTime: 30,
    calories: 330,
    difficulty: 'Easy',
    image: '/assets/trending/palak-paneer.jpg',
  },
  {
    englishTitle: 'Dal Makhani',
    titles: { en: 'Dal Makhani', hi: 'दाल मखनी', kn: 'ದಾಲ್ ಮಖಾನಿ' },
    regions: { en: 'Punjab · North India', hi: 'पंजाब · उत्तर भारत', kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ' },
    taglines: {
      en: 'Slow-cooked black urad lentils finished with cream, butter, and smoky charcoal aroma.',
      hi: 'धीमी आंच पर पकी काली उड़द दाल, मक्खन और क्रीम के भरपूर स्वाद के साथ।',
      kn: 'ನಿಧಾನವಾಗಿ ಬೇಯಿಸಿದ ಕಪ್ಪು ಉದ್ದಿನ ಬೇಳೆ, ಬೆಣ್ಣೆ ಮತ್ತು ಕ್ರೀಮ್‌ನೊಂದಿಗೆ ಸಮೃದ್ಧ ರುಚಿ.',
    },
    trendReasons: { en: 'Dinner Table Staple', hi: 'डिनर स्पेशल', kn: 'ರಾತ್ರಿ ಊಟದ ವಿಶೇಷ' },
    cookTime: 55,
    calories: 380,
    difficulty: 'Medium',
    image: '/assets/trending/dal-makhani.jpg',
  },
  {
    englishTitle: 'Pani Puri',
    titles: { en: 'Pani Puri', hi: 'पानी पूरी', kn: 'ಪಾನಿ ಪೂರಿ' },
    regions: { en: 'Pan-India Street Favorite', hi: 'पूरे भारत की पसंद', kn: 'ಭಾರತದ ಜನಪ್ರಿಯ ಚಾಟ್' },
    taglines: {
      en: 'Crisp hollow puris bursting with chilled mint-tamarind water, spiced potato, and chickpeas.',
      hi: 'ठंडे पुदीना-इमली के पानी और मसालेदार आलू से भरी कुरकुरी गोलगप्पे पूरी।',
      kn: 'ತಂಪಾದ ಪುದೀನ-ಹುಣಸೆ ನೀರು ಮತ್ತು ಮಸಾಲೆ ಆಲೂಗಡ್ಡೆ ತುಂಬಿದ ಗರಿಗರಿಯಾದ ಪೂರಿಗಳು.',
    },
    trendReasons: { en: 'Evening Craving #1', hi: 'शाम की पहली पसंद', kn: 'ಸಂಜೆಯ ನೆಚ್ಚಿನ ಚಾಟ್' },
    cookTime: 25,
    calories: 210,
    difficulty: 'Easy',
    image: '/assets/trending/pani-puri.jpg',
  },
  {
    englishTitle: 'Samosa',
    titles: { en: 'Samosa', hi: 'समोसा', kn: 'ಸಮೋಸಾ' },
    regions: { en: 'North & West India', hi: 'उत्तर और पश्चिम भारत', kn: 'ಉತ್ತರ ಮತ್ತು ಪಶ್ಚಿಮ ಭಾರತ' },
    taglines: {
      en: 'Flaky golden pastry triangles filled with cumin-spiced potatoes, peas, and green chilies.',
      hi: 'जीरे और मटर वाले चटपटे आलू से भरे खस्ता और सुनहरे त्रिकोणीय समोसे।',
      kn: 'ಜೀರಿಗೆ, ಬಟಾಣಿ ಮತ್ತು ಮಸಾಲೆಯುಕ್ತ ಆಲೂಗಡ್ಡೆ ತುಂಬಿದ ಗರಿಗರಿಯಾದ ಸಮೋಸಾಗಳು.',
    },
    trendReasons: { en: 'Chai-Time Classic', hi: 'चाय के साथ बेस्ट', kn: 'ಚಹಾ ಸಮಯದ ಕ್ಲಾಸಿಕ್' },
    cookTime: 40,
    calories: 280,
    difficulty: 'Medium',
    image: '/assets/trending/samosa.jpg',
  },
  {
    englishTitle: 'Vada Pav',
    titles: { en: 'Vada Pav', hi: 'वड़ा पाव', kn: 'ವಡಾ ಪಾವ್' },
    regions: { en: 'Mumbai · Maharashtra', hi: 'मुंबई · महाराष्ट्र', kn: 'ಮುಂಬೈ · ಮಹಾರಾಷ್ಟ್ರ' },
    taglines: {
      en: 'Golden spiced potato fritter tucked inside soft pav with fiery garlic chutney and green chili.',
      hi: 'गरमा-गरम आलू वड़ा नरम पाव, तीखी लहसुन चटनी और हरी मिर्च के साथ।',
      kn: 'ಬಿಸಿ ಮಸಾಲೆ ಆಲೂಗಡ್ಡೆ ವಡಾ, ಮೃದು ಪಾವ್, ಬೆಳ್ಳುಳ್ಳಿ ಚಟ್ನಿ ಮತ್ತು ಹಸಿಮೆಣಸಿನಕಾಯಿ ಜೊತೆ.',
    },
    trendReasons: { en: 'Mumbai Street Icon', hi: 'मुंबई स्ट्रीट स्टार', kn: 'ಮುಂಬೈ ಸ್ಟ್ರೀಟ್ ಫುಡ್' },
    cookTime: 25,
    calories: 290,
    difficulty: 'Easy',
    image: '/assets/trending/vada-pav.jpg',
  },
  {
    englishTitle: 'Idli',
    titles: { en: 'Idli', hi: 'इडली', kn: 'ಇಡ್ಲಿ' },
    regions: { en: 'Tamil Nadu & Karnataka', hi: 'तमिलनाडु और कर्नाटक', kn: 'ತಮಿಳುನಾಡು ಮತ್ತು ಕರ್ನಾಟಕ' },
    taglines: {
      en: 'Pillow-soft steamed fermented rice cakes served warm with coconut chutney and lentil sambar.',
      hi: 'नरम फूली हुई भाप में पकी इडली, ताज़ी नारियल चटनी और गरम सांभर के साथ।',
      kn: 'ಮೃದುವಾದ ಆವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ಇಡ್ಲಿ, ತೆಂಗಿನಕಾಯಿ ಚಟ್ನಿ ಮತ್ತು ಬಿಸಿ ಸಾಂಬಾರ್‌ನೊಂದಿಗೆ.',
    },
    trendReasons: { en: 'Light Healthy Classic', hi: 'हल्का और सेहतमंद', kn: 'ಆರೋಗ್ಯಕರ ಉಪಾಹಾರ' },
    cookTime: 20,
    calories: 180,
    difficulty: 'Easy',
    image: '/assets/trending/idli.jpg',
  },
];

export function getCuratedTrendingFallback(language: TrendingLang = 'en'): FallbackTrendingItem[] {
  const now = new Date();
  const shift = now.getUTCHours() % ENTRIES.length;
  const rotated = [...ENTRIES.slice(shift), ...ENTRIES.slice(0, shift)];
  return rotated.map((e, idx) => ({
    id: `fallback-${idx + 1}-${e.englishTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    rank: idx + 1,
    title: e.titles[language],
    englishTitle: e.englishTitle,
    region: e.regions[language],
    tagline: e.taglines[language],
    cookTime: e.cookTime,
    calories: e.calories,
    difficulty: e.difficulty,
    trendReason: e.trendReasons[language],
    imageUrl: e.image,
    fallbackImageUrl: e.image,
  }));
}
