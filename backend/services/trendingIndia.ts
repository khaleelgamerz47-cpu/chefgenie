import { generateStructuredJson } from './gemini.ts';
import { isImageUrlTokenCached, resolveRecipeImage } from './recipeImages.ts';
import { hasGeminiKey } from '../config.ts';

export type TrendingLanguage = 'en' | 'hi' | 'kn';

export interface TrendingIndianRecipe {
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
  imageUrl: string | null;
  fallbackImageUrl?: string;
  sourceUrl?: string;
}

export interface TrendingIndiaResponse {
  refreshedAt: string;
  nextRefreshAt: string;
  ttlSeconds: number;
  language: TrendingLanguage;
  source: 'live-hourly' | 'curated-hourly';
  recipes: TrendingIndianRecipe[];
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const SHORT_RETRY_TTL_MS = 60 * 1000; // 1 min TTL if fewer than 10 verified images

const cacheByLang = new Map<
  TrendingLanguage,
  {
    expiresAt: number;
    data: TrendingIndiaResponse;
  }
>();
const inflightByLang = new Map<TrendingLanguage, Promise<TrendingIndiaResponse>>();
// Shared verified photo cache across EN / HI / KN so a resolved dish photo is instantly reused
const verifiedPhotoByDish = new Map<string, { imageUrl: string; sourceUrl?: string }>();

interface CuratedEntry {
  englishTitle: string;
  titles: Record<TrendingLanguage, string>;
  regions: Record<TrendingLanguage, string>;
  taglines: Record<TrendingLanguage, string>;
  trendReasons: Record<TrendingLanguage, string>;
  cookTime: number;
  calories: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  localFallback?: string;
}

// 12 authentic trending dishes across India with full EN/HI/KN copy & verified dish photos
const CURATED_INDIA_TRENDING: CuratedEntry[] = [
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
    trendReasons: {
      en: 'Top Breakfast Search',
      hi: 'शीर्ष नाश्ता खोज',
      kn: 'ಟಾಪ್ ಉಪಾಹಾರ',
    },
    cookTime: 30,
    calories: 320,
    difficulty: 'Medium',
    localFallback: '/assets/trending/masala-dosa.jpg',
  },
  {
    englishTitle: 'Butter Chicken',
    titles: { en: 'Butter Chicken', hi: 'बटर चिकन', kn: 'ಬಟರ್ ಚಿಕನ್' },
    regions: {
      en: 'Delhi · North India',
      hi: 'दिल्ली · उत्तर भारत',
      kn: 'ದೆಹಲಿ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Tandoor-charred chicken simmered in a velvety tomato, butter, and kasuri methi gravy.',
      hi: 'तंदूर में भुना चिकन मखमली टमाटर, मक्खन और कसूरी मेथी की ग्रेवी में पकाया गया।',
      kn: 'ಕೆನೆಭರಿತ ಟೊಮ್ಯಾಟೊ, ಬೆಣ್ಣೆ ಮತ್ತು ಕಸೂರಿ ಮೇಥಿ ಗ್ರೇವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ತಂದೂರಿ ಚಿಕನ್.',
    },
    trendReasons: {
      en: 'Most Saved Classic',
      hi: 'सबसे पसंदीदा क्लासिक',
      kn: 'ಅತಿ ಹೆಚ್ಚು ಇಷ್ಟಪಟ್ಟ ಖಾದ್ಯ',
    },
    cookTime: 40,
    calories: 460,
    difficulty: 'Medium',
    localFallback: '/assets/trending/butter-chicken.jpg',
  },
  {
    englishTitle: 'Paneer Butter Masala',
    titles: {
      en: 'Paneer Butter Masala',
      hi: 'पनीर बटर मसाला',
      kn: 'ಪನೀರ್ ಬಟರ್ ಮಸಾಲಾ',
    },
    regions: {
      en: 'Punjab · North India',
      hi: 'पंजाब · उत्तर भारत',
      kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Soft paneer cubes folded into rich, mildly spiced cashew-tomato makhani sauce.',
      hi: 'नरम पनीर के टुकड़े काजू-टमाटर की मलाईदार मखनी ग्रेवी में हल्के मसालों के साथ।',
      kn: 'ಮೃದುವಾದ ಪನೀರ್ ತುಂಡುಗಳನ್ನು ಗೋಡಂಬಿ-ಟೊಮ್ಯಾಟೊ ಮಖಾನಿ ಗ್ರೇವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ಜನಪ್ರಿಯ ಖಾದ್ಯ.',
    },
    trendReasons: {
      en: 'Vegetarian Favorite',
      hi: 'शाकाहारी पसंद',
      kn: 'ಸಸ್ಯಾಹಾರಿ ಪ್ರಿಯ',
    },
    cookTime: 30,
    calories: 410,
    difficulty: 'Easy',
    localFallback: '/assets/trending/paneer-butter-masala.jpg',
  },
  {
    englishTitle: 'Hyderabadi Biryani',
    titles: {
      en: 'Hyderabadi Biryani',
      hi: 'हैदराबादी बिरयानी',
      kn: 'ಹೈದರಾಬಾದಿ ಬಿರಿಯಾನಿ',
    },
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
    trendReasons: {
      en: 'Weekend Crowd-Pleaser',
      hi: 'वीकेंड स्पेशल',
      kn: 'ವೀಕೆಂಡ್ ವಿಶೇಷ',
    },
    cookTime: 60,
    calories: 520,
    difficulty: 'Hard',
    localFallback: '/assets/trending/hyderabadi-biryani.jpg',
  },
  {
    englishTitle: 'Chole Bhature',
    titles: { en: 'Chole Bhature', hi: 'छोले भटूरे', kn: 'ಚೋಲೆ ಭಟೂರೆ' },
    regions: {
      en: 'Punjab · North India',
      hi: 'पंजाब · उत्तर भारत',
      kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Tangy, slow-simmered spiced chickpeas paired with puffy golden fried bhature.',
      hi: 'चटपटे मसालेदार छोले और फूले हुए सुनहरे भटूरों की लाजवाब जोड़ी।',
      kn: 'ಖಾರವಾದ ಮಸಾಲೆಯುಕ್ತ ಕಡಲೆಕಾಳು ಗ್ರೇವಿ ಮತ್ತು ಉಬ್ಬಿದ ಗರಿಗರಿ ಭಟೂರೆಯ ರುಚಿಕರ ಜೋಡಿ.',
    },
    trendReasons: {
      en: 'Trending Brunch Pick',
      hi: 'ट्रेंडिंग ब्रंच',
      kn: 'ಟ್ರೆಂಡಿಂಗ್ ಬ್ರಂಚ್',
    },
    cookTime: 45,
    calories: 540,
    difficulty: 'Medium',
    localFallback: '/assets/trending/chole-bhature.jpg',
  },
  {
    englishTitle: 'Pav Bhaji',
    titles: { en: 'Pav Bhaji', hi: 'पाव भाजी', kn: 'ಪಾವ್ ಭಾಜಿ' },
    regions: {
      en: 'Maharashtra · West India',
      hi: 'महाराष्ट्र · पश्चिम भारत',
      kn: 'ಮಹಾರಾಷ್ಟ್ರ · ಪಶ್ಚಿಮ ಭಾರತ',
    },
    taglines: {
      en: 'Buttery mashed spiced vegetables served sizzling with toasted pav, lime, and crunchy onions.',
      hi: 'मक्खन में सिकी मसालेदार सब्ज़ियों की भाजी, टोस्टेड पाव, नींबू और प्याज़ के साथ।',
      kn: 'ಬೆಣ್ಣೆಯಲ್ಲಿ ಹುರಿದ ಪಾವ್, ನಿಂಬೆಹಣ್ಣು ಮತ್ತು ಈರುಳ್ಳಿಯೊಂದಿಗೆ ಬಿಸಿ ಮಸಾಲೆ ತರಕಾರಿ ಭಾಜಿ.',
    },
    trendReasons: {
      en: 'Street Food Icon',
      hi: 'स्ट्रीट फ़ूड स्टार',
      kn: 'ಸ್ಟ್ರೀಟ್ ಫುಡ್ ಐಕಾನ್',
    },
    cookTime: 35,
    calories: 390,
    difficulty: 'Easy',
    localFallback: '/assets/trending/pav-bhaji.jpg',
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
    trendReasons: {
      en: 'High-Protein Comfort',
      hi: 'हाई-प्रोटीन पसंद',
      kn: 'ಪ್ರೋಟೀನ್ ಭರಿತ',
    },
    cookTime: 30,
    calories: 330,
    difficulty: 'Easy',
    localFallback: '/assets/trending/palak-paneer.jpg',
  },
  {
    englishTitle: 'Dal Makhani',
    titles: { en: 'Dal Makhani', hi: 'दाल मखनी', kn: 'ದಾಲ್ ಮಖಾನಿ' },
    regions: {
      en: 'Punjab · North India',
      hi: 'पंजाब · उत्तर भारत',
      kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Slow-cooked black urad lentils finished with cream, butter, and smoky charcoal aroma.',
      hi: 'धीमी आंच पर पकी काली उड़द दाल, मक्खन और क्रीम के भरपूर स्वाद के साथ।',
      kn: 'ನಿಧಾನವಾಗಿ ಬೇಯಿಸಿದ ಕಪ್ಪು ಉದ್ದಿನ ಬೇಳೆ, ಬೆಣ್ಣೆ ಮತ್ತು ಕ್ರೀಮ್‌ನೊಂದಿಗೆ ಸಮೃದ್ಧ ರುಚಿ.',
    },
    trendReasons: {
      en: 'Dinner Table Staple',
      hi: 'डिनर स्पेशल',
      kn: 'ರಾತ್ರಿ ಊಟದ ವಿಶೇಷ',
    },
    cookTime: 55,
    calories: 380,
    difficulty: 'Medium',
    localFallback: '/assets/trending/dal-makhani.jpg',
  },
  {
    englishTitle: 'Pani Puri',
    titles: { en: 'Pani Puri', hi: 'पानी पूरी', kn: 'ಪಾನಿ ಪೂರಿ' },
    regions: {
      en: 'Pan-India Street Favorite',
      hi: 'पूरे भारत की पसंद',
      kn: 'ಭಾರತದ ಜನಪ್ರಿಯ ಚಾಟ್',
    },
    taglines: {
      en: 'Crisp hollow puris bursting with chilled mint-tamarind water, spiced potato, and chickpeas.',
      hi: 'ठंडे पुदीना-इमली के पानी और मसालेदार आलू से भरी कुरकुरी गोलगप्पे पूरी।',
      kn: 'ತಂಪಾದ ಪುದೀನ-ಹುಣಸೆ ನೀರು ಮತ್ತು ಮಸಾಲೆ ಆಲೂಗಡ್ಡೆ ತುಂಬಿದ ಗರಿಗರಿಯಾದ ಪೂರಿಗಳು.',
    },
    trendReasons: {
      en: 'Evening Craving #1',
      hi: 'शाम की पहली पसंद',
      kn: 'ಸಂಜೆಯ ನೆಚ್ಚಿನ ಚಾಟ್',
    },
    cookTime: 25,
    calories: 210,
    difficulty: 'Easy',
    localFallback: '/assets/trending/pani-puri.jpg',
  },
  {
    englishTitle: 'Samosa',
    titles: { en: 'Samosa', hi: 'समोसा', kn: 'ಸಮೋಸಾ' },
    regions: {
      en: 'North & West India',
      hi: 'उत्तर और पश्चिम भारत',
      kn: 'ಉತ್ತರ ಮತ್ತು ಪಶ್ಚಿಮ ಭಾರತ',
    },
    taglines: {
      en: 'Flaky golden pastry triangles filled with cumin-spiced potatoes, peas, and green chilies.',
      hi: 'जीरे और मटर वाले चटपटे आलू से भरे खस्ता और सुनहरे त्रिकोणीय समोसे।',
      kn: 'ಜೀರಿಗೆ, ಬಟಾಣಿ ಮತ್ತು ಮಸಾಲೆಯುಕ್ತ ಆಲೂಗಡ್ಡೆ ತುಂಬಿದ ಗರಿಗರಿಯಾದ ಸಮೋಸಾಗಳು.',
    },
    trendReasons: {
      en: 'Chai-Time Classic',
      hi: 'चाय के साथ बेस्ट',
      kn: 'ಚಹಾ ಸಮಯದ ಕ್ಲಾಸಿಕ್',
    },
    cookTime: 40,
    calories: 280,
    difficulty: 'Medium',
    localFallback: '/assets/trending/samosa.jpg',
  },
  {
    englishTitle: 'Paneer Tikka',
    titles: { en: 'Paneer Tikka', hi: 'पनीर टिक्का', kn: 'ಪನೀರ್ ಟಿಕ್ಕಾ' },
    regions: {
      en: 'Punjab · North India',
      hi: 'पंजाब · उत्तर भारत',
      kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Smoky yogurt-marinated paneer and bell peppers roasted to charred perfection.',
      hi: 'दही और मसालों में मैरीनेट किया गया तंदूरी स्मोकी पनीर और शिमला मिर्च।',
      kn: 'ಮೊಸರು ಮತ್ತು ಮಸಾಲೆಯಲ್ಲಿ ನೆನೆಸಿ ಹುರಿದ ರುಚಿಕರ ಪನೀರ್ ಮತ್ತು ಕ್ಯಾಪ್ಸಿಕಂ.',
    },
    trendReasons: {
      en: 'Healthy Grill Pick',
      hi: 'हेल्दी ग्रिल पिक',
      kn: 'ಆರೋಗ್ಯಕರ ಗ್ರಿಲ್',
    },
    cookTime: 30,
    calories: 310,
    difficulty: 'Easy',
    localFallback: '/assets/recipes/recipe_paneer_tikka_1798520480296.jpg',
  },
  {
    englishTitle: 'Poha',
    titles: { en: 'Poha', hi: 'पोहा', kn: 'ಅವಲಕ್ಕಿ (ಪೋಹಾ)' },
    regions: {
      en: 'Madhya Pradesh · Maharashtra',
      hi: 'मध्य प्रदेश · महाराष्ट्र',
      kn: 'ಮಧ್ಯಪ್ರದೇಶ · ಮಹಾರಾಷ್ಟ್ರ',
    },
    taglines: {
      en: 'Light, fluffy flattened rice tempered with mustard seeds, turmeric, peanuts, and fresh lemon.',
      hi: 'राई, हल्दी, मूंगफली और ताज़े नींबू के तड़के के साथ हल्का और झटपट नाश्ता।',
      kn: 'ಸಾಸಿವೆ, ಅರಿಶಿನ, ಕಡಲೆಕಾಯಿ ಮತ್ತು ನಿಂಬೆರಸದೊಂದಿಗೆ ಹಗುರವಾದ ತ್ವರಿತ ಉಪಾಹಾರ.',
    },
    trendReasons: {
      en: 'Quick 15-Min Morning',
      hi: '15 मिनट का नाश्ता',
      kn: '15 ನಿಮಿಷದ ಉಪಾಹಾರ',
    },
    cookTime: 15,
    calories: 250,
    difficulty: 'Easy',
    localFallback: '/assets/recipes/recipe_vegetable_poha_1798520480209.jpg',
  },
  {
    englishTitle: 'Vegetable Pulao',
    titles: { en: 'Vegetable Pulao', hi: 'वेज पुलाव', kn: 'ತರಕಾರಿ ಪಲಾವ್' },
    regions: {
      en: 'Pan-India Home Classic',
      hi: 'पूरे भारत की पसंद',
      kn: 'ಭಾರತದ ಜನಪ್ರಿಯ ಊಟ',
    },
    taglines: {
      en: 'Fragrant basmati rice tossed with whole spices, sweet peas, carrots, and toasted cashews.',
      hi: 'खड़े मसालों, मटर, गाजर और काजू के साथ बना खुशबूदार बासमती वेज पुलाव।',
      kn: 'ಮಸಾಲೆ ಪದಾರ್ಥಗಳು, ಬಟಾಣಿ, ಕ್ಯಾರೆಟ್ ಮತ್ತು ಗೋಡಂಬಿಯೊಂದಿಗೆ ಸುಗಂಧಿತ ತರಕಾರಿ ಪಲಾವ್.',
    },
    trendReasons: {
      en: 'One-Pot Favorite',
      hi: 'वन-पॉट स्पेशल',
      kn: 'ಒನ್-ಪಾಟ್ ವಿಶೇಷ',
    },
    cookTime: 25,
    calories: 340,
    difficulty: 'Easy',
    localFallback: '/assets/recipes/recipe_vegetable_pulao_1798520477795.jpg',
  },
  {
    englishTitle: 'Idli',
    titles: { en: 'Idli', hi: 'इडली', kn: 'ಇಡ್ಲಿ' },
    regions: {
      en: 'Tamil Nadu & Karnataka',
      hi: 'तमिलनाडु और कर्नाटक',
      kn: 'ತಮಿಳುನಾಡು ಮತ್ತು ಕರ್ನಾಟಕ',
    },
    taglines: {
      en: 'Pillow-soft steamed fermented rice cakes served warm with coconut chutney and lentil sambar.',
      hi: 'नरम फूली हुई भाप में पकी इडली, ताज़ी नारियल चटनी और गरम सांभर के साथ।',
      kn: 'ಮೃದುವಾದ ಆವಿಯಲ್ಲಿ ಬೇಯಿಸಿದ ಇಡ್ಲಿ, ತೆಂಗಿನಕಾಯಿ ಚಟ್ನಿ ಮತ್ತು ಬಿಸಿ ಸಾಂಬಾರ್‌ನೊಂದಿಗೆ.',
    },
    trendReasons: {
      en: 'Light Healthy Classic',
      hi: 'हल्का और सेहतमंद',
      kn: 'ಆರೋಗ್ಯಕರ ಉಪಾಹಾರ',
    },
    cookTime: 20,
    calories: 180,
    difficulty: 'Easy',
    localFallback: '/assets/trending/idli.jpg',
  },
  {
    englishTitle: 'Vada Pav',
    titles: { en: 'Vada Pav', hi: 'वड़ा पाव', kn: 'ವಡಾ ಪಾವ್' },
    regions: {
      en: 'Mumbai · Maharashtra',
      hi: 'मुंबई · महाराष्ट्र',
      kn: 'ಮುಂಬೈ · ಮಹಾರಾಷ್ಟ್ರ',
    },
    taglines: {
      en: 'Golden spiced potato fritter tucked inside soft pav with fiery garlic chutney and green chili.',
      hi: 'गरमा-गरम आलू वड़ा नरम पाव, तीखी लहसुन चटनी और हरी मिर्च के साथ।',
      kn: 'ಬಿಸಿ ಮಸಾಲೆ ಆಲೂಗಡ್ಡೆ ವಡಾ, ಮೃದು ಪಾವ್, ಬೆಳ್ಳುಳ್ಳಿ ಚಟ್ನಿ ಮತ್ತು ಹಸಿಮೆಣಸಿನಕಾಯಿ ಜೊತೆ.',
    },
    trendReasons: {
      en: 'Mumbai Street Icon',
      hi: 'मुंबई स्ट्रीट स्टार',
      kn: 'ಮುಂಬೈ ಸ್ಟ್ರೀಟ್ ಫುಡ್',
    },
    cookTime: 25,
    calories: 290,
    difficulty: 'Easy',
    localFallback: '/assets/trending/vada-pav.jpg',
  },
  {
    englishTitle: 'Gulab Jamun',
    titles: { en: 'Gulab Jamun', hi: 'गुलाब जामुन', kn: 'ಗುಲಾಬ್ ಜಾಮೂನ್' },
    regions: {
      en: 'Pan-India Festive Sweet',
      hi: 'पूरे भारत की मिठाई',
      kn: 'ಭಾರತದ ಜನಪ್ರಿಯ ಸಿಹಿ',
    },
    taglines: {
      en: 'Warm melt-in-mouth khoya dumplings soaked in rose-cardamom saffron sugar syrup.',
      hi: 'इलायची, गुलाब जल और केसर की चाशनी में डूबे नरम-गरम खोया गुलाब जामुन।',
      kn: 'ಏಲಕ್ಕಿ, ಗುಲಾಬಿ ನೀರು ಮತ್ತು ಕೇಸರಿ ಸಕ್ಕರೆ ಪಾಕದಲ್ಲಿ ನೆನೆದ ಮೃದು ಗುಲಾಬ್ ಜಾಮೂನ್.',
    },
    trendReasons: {
      en: 'Most Loved Dessert',
      hi: 'सबसे पसंदीदा मिठाई',
      kn: 'ನೆಚ್ಚಿನ ಸಿಹಿ ತಿನಿಸು',
    },
    cookTime: 35,
    calories: 320,
    difficulty: 'Medium',
    localFallback: '/assets/trending/gulab-jamun.jpg',
  },
  {
    englishTitle: 'Aloo Paratha',
    titles: { en: 'Aloo Paratha', hi: 'आलू पराठा', kn: 'ಆಲೂ ಪರಾಠಾ' },
    regions: {
      en: 'Punjab · North India',
      hi: 'पंजाब · उत्तर भारत',
      kn: 'ಪಂಜಾಬ್ · ಉತ್ತರ ಭಾರತ',
    },
    taglines: {
      en: 'Whole-wheat flatbread stuffed with cumin-spiced mashed potato, roasted in ghee with curd.',
      hi: 'जीरे और मसालों वाले आलू से भरा घी में सिंका गरमा-गरम पराठा, दही के साथ।',
      kn: 'ಜೀರಿಗೆ ಮಸಾಲೆ ಆಲೂಗಡ್ಡೆ ತುಂಬಿ ತುಪ್ಪದಲ್ಲಿ ಬೇಯಿಸಿದ ಬಿಸಿ ಪರಾಠಾ ಮತ್ತು ಮೊಸರು.',
    },
    trendReasons: {
      en: 'Beloved Breakfast',
      hi: 'मनपसंद नाश्ता',
      kn: 'ನೆಚ್ಚಿನ ಉಪಾಹಾರ',
    },
    cookTime: 25,
    calories: 330,
    difficulty: 'Easy',
    localFallback: '/assets/trending/aloo-paratha.jpg',
  },
];

function getHourSeed(): number {
  const now = new Date();
  return (
    now.getUTCFullYear() * 100000 +
    now.getUTCMonth() * 1000 +
    now.getUTCDate() * 24 +
    now.getUTCHours()
  );
}

function rotateArray<T>(arr: T[], shift: number): T[] {
  const len = arr.length;
  if (len === 0) return [];
  const offset = ((shift % len) + len) % len;
  return [...arr.slice(offset), ...arr.slice(0, offset)];
}

function normalizeDishKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const STATIC_FALLBACK_BY_KEY = new Map<string, string>(
  CURATED_INDIA_TRENDING.filter((c) => c.localFallback).map((c) => [
    normalizeDishKey(c.englishTitle),
    c.localFallback!,
  ])
);

function getSharedVerifiedPhoto(
  englishTitle: string,
  localFallback?: string
): { imageUrl: string; fallbackImageUrl?: string; sourceUrl?: string } | null {
  const key = normalizeDishKey(englishTitle);
  const staticAsset = localFallback || STATIC_FALLBACK_BY_KEY.get(key);
  // On Vercel stateless lambdas, serve bundled CDN assets directly for known trending dishes
  // so <img> requests never hit empty lambda caches or rate-limit external APIs
  if (staticAsset && process.env.VERCEL) {
    return { imageUrl: staticAsset, fallbackImageUrl: staticAsset };
  }
  const existing = verifiedPhotoByDish.get(key);
  if (existing && isImageUrlTokenCached(existing.imageUrl)) {
    return { ...existing, fallbackImageUrl: staticAsset };
  }
  if (existing) {
    verifiedPhotoByDish.delete(key);
  }
  if (staticAsset) {
    return { imageUrl: staticAsset, fallbackImageUrl: staticAsset };
  }
  return null;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolvePhotosForTrending(
  items: Array<{
    title: string;
    englishTitle: string;
    region: string;
    tagline: string;
    cookTime: number;
    calories: number;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    trendReason: string;
    localFallback?: string;
  }>
): Promise<TrendingIndianRecipe[]> {
  const startMs = Date.now();
  const isVercel = Boolean(process.env.VERCEL);
  const batchSize = isVercel ? 4 : 2;
  const results: TrendingIndianRecipe[] = [];

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const elapsedMs = Date.now() - startMs;
    const withinBudget = !isVercel || elapsedMs < 4500;

    const resolved = await Promise.all(
      batch.map(async (item, bIdx) => {
        const idx = i + bIdx;
        const dishKey = normalizeDishKey(item.englishTitle);
        const staticAsset = item.localFallback || STATIC_FALLBACK_BY_KEY.get(dishKey);

        let picked = getSharedVerifiedPhoto(item.englishTitle, staticAsset);
        if (!picked && withinBudget) {
          let img = await resolveRecipeImage({ dishTitle: item.englishTitle }).catch(() => null);
          if (!img?.imageUrl && !isVercel) {
            await sleepMs(300);
            img = await resolveRecipeImage({ dishTitle: item.englishTitle }).catch(() => null);
          }
          if (img?.imageUrl) {
            picked = {
              imageUrl: img.imageUrl,
              fallbackImageUrl: staticAsset,
              sourceUrl: img.sourceUrl,
            };
            verifiedPhotoByDish.set(dishKey, picked);
          }
        }

        return {
          id: `trend-${idx + 1}-${item.englishTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          rank: idx + 1,
          title: item.title,
          englishTitle: item.englishTitle,
          region: item.region,
          tagline: item.tagline,
          cookTime: item.cookTime,
          calories: item.calories,
          difficulty: item.difficulty,
          trendReason: item.trendReason,
          imageUrl: picked?.imageUrl ?? staticAsset ?? null,
          fallbackImageUrl: picked?.fallbackImageUrl ?? staticAsset,
          sourceUrl: picked?.sourceUrl,
        } satisfies TrendingIndianRecipe;
      })
    );
    results.push(...resolved);
  }
  return results;
}

function curatedToCandidate(entry: CuratedEntry, language: TrendingLanguage) {
  return {
    title: entry.titles[language],
    englishTitle: entry.englishTitle,
    region: entry.regions[language],
    tagline: entry.taglines[language],
    cookTime: entry.cookTime,
    calories: entry.calories,
    difficulty: entry.difficulty,
    trendReason: entry.trendReasons[language],
    localFallback: entry.localFallback,
  };
}

async function buildFreshTrending(language: TrendingLanguage): Promise<TrendingIndiaResponse> {
  const now = Date.now();
  const hourSeed = getHourSeed();
  let source: 'live-hourly' | 'curated-hourly' = 'curated-hourly';

  let candidates = rotateArray(CURATED_INDIA_TRENDING, hourSeed).map((e) =>
    curatedToCandidate(e, language)
  );

  if (hasGeminiKey()) {
    try {
      const timeLabel = new Date(now).toISOString().slice(0, 13) + ':00 UTC';
      const langRule =
        language === 'hi'
          ? 'Write title, region, tagline, and trendReason in natural Hindi (Devanagari). Keep englishTitle in canonical English.'
          : language === 'kn'
            ? 'Write title, region, tagline, and trendReason in natural Kannada script. Keep englishTitle in canonical English.'
            : 'Write title, region, tagline, and trendReason in clear English. title should match englishTitle.';

      const aiRes = await generateStructuredJson<{
        dishes: Array<{
          title: string;
          englishTitle: string;
          region: string;
          tagline: string;
          cookTime: number;
          calories: number;
          difficulty: 'Easy' | 'Medium' | 'Hard';
          trendReason: string;
        }>;
      }>({
        prompt: `Return exactly 12 currently popular, trending Indian recipes across India right now (${timeLabel}).
${langRule}
Include a diverse mix of South Indian, North Indian, street food, vegetarian, comfort mains, and quick breakfasts.
Use well-known exact canonical English dish names that have real photographs (e.g. Masala Dosa, Butter Chicken, Paneer Butter Masala, Chole Bhature, Pav Bhaji, Palak Paneer, Dal Makhani, Hyderabadi Biryani, Samosa, Pani Puri, Idli, Tandoori Chicken, Rasam, Uttapam, Gulab Jamun, Rogan Josh, Dhokla, Vada Pav, Aloo Paratha, Chicken Tikka Masala).
Keep each tagline under 16 words and trendReason 2–4 words.`,
        thinkingLevel: 'minimal',
        schema: {
          type: 'object',
          properties: {
            dishes: {
              type: 'array',
              minItems: 10,
              maxItems: 12,
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  englishTitle: { type: 'string' },
                  region: { type: 'string' },
                  tagline: { type: 'string' },
                  cookTime: { type: 'integer' },
                  calories: { type: 'integer' },
                  difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
                  trendReason: { type: 'string' },
                },
                required: [
                  'title',
                  'englishTitle',
                  'region',
                  'tagline',
                  'cookTime',
                  'calories',
                  'difficulty',
                  'trendReason',
                ],
              },
            },
          },
          required: ['dishes'],
        },
      });

      if (Array.isArray(aiRes.dishes) && aiRes.dishes.length >= 10) {
        const localByName = new Map(
          CURATED_INDIA_TRENDING.filter((c) => c.localFallback).map((c) => [
            c.englishTitle.toLowerCase(),
            c.localFallback,
          ])
        );
        candidates = aiRes.dishes.slice(0, 12).map((d) => ({
          ...d,
          title: d.title?.trim() || d.englishTitle,
          cookTime: Math.max(10, Math.min(180, d.cookTime || 30)),
          calories: Math.max(80, Math.min(1200, d.calories || 350)),
          localFallback: localByName.get(d.englishTitle.toLowerCase()),
        }));
        source = 'live-hourly';
      }
    } catch {
      // gracefully retain localized rotated curated list
    }
  }

  const withPhotos = await resolvePhotosForTrending(candidates);
  const seenKeys = new Set<string>();
  const finalList: TrendingIndianRecipe[] = [];

  for (const r of withPhotos) {
    if (!r.imageUrl) continue;
    const key = normalizeDishKey(r.englishTitle);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    finalList.push(r);
  }

  // Strictly supplement from curated dishes until we have 10–12 dishes WITH verified images
  if (finalList.length < 12) {
    const extraCandidates = rotateArray(CURATED_INDIA_TRENDING, hourSeed)
      .filter((c) => !seenKeys.has(normalizeDishKey(c.englishTitle)))
      .map((e) => curatedToCandidate(e, language));

    if (extraCandidates.length > 0) {
      // First grab any curated dishes that already have local or verified shared photos (instant)
      const instantExtras = extraCandidates.filter((c) =>
        Boolean(getSharedVerifiedPhoto(c.englishTitle, c.localFallback))
      );
      for (const c of instantExtras) {
        if (finalList.length >= 12) break;
        const picked = getSharedVerifiedPhoto(c.englishTitle, c.localFallback);
        if (!picked) continue;
        const key = normalizeDishKey(c.englishTitle);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        finalList.push({
          id: `trend-extra-${finalList.length + 1}-${c.englishTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          rank: finalList.length + 1,
          title: c.title,
          englishTitle: c.englishTitle,
          region: c.region,
          tagline: c.tagline,
          cookTime: c.cookTime,
          calories: c.calories,
          difficulty: c.difficulty,
          trendReason: c.trendReason,
          imageUrl: picked.imageUrl,
          fallbackImageUrl: picked.fallbackImageUrl,
          sourceUrl: picked.sourceUrl,
        });
      }

      // If still below 12, fetch remaining curated dishes cleanly
      if (finalList.length < 12) {
        const remaining = extraCandidates.filter(
          (c) => !seenKeys.has(normalizeDishKey(c.englishTitle))
        );
        const fetchedExtras = await resolvePhotosForTrending(remaining);
        for (const ex of fetchedExtras) {
          if (finalList.length >= 12) break;
          if (!ex.imageUrl) continue;
          const key = normalizeDishKey(ex.englishTitle);
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          finalList.push(ex);
        }
      }
    }
  }

  // Strictly guarantee zero null-image slides ever leave the API
  const cleanFinal = finalList
    .filter((item) => Boolean(item.imageUrl))
    .slice(0, 12)
    .map((item, idx) => ({
      ...item,
      id: `trend-${idx + 1}-${item.englishTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      rank: idx + 1,
    }));

  return {
    refreshedAt: new Date(now).toISOString(),
    nextRefreshAt: new Date(now + ONE_HOUR_MS).toISOString(),
    ttlSeconds: ONE_HOUR_MS / 1000,
    language,
    source: cleanFinal.length >= 10 ? source : 'curated-hourly',
    recipes: cleanFinal,
  };
}

function isCacheHealthy(data: TrendingIndiaResponse): boolean {
  return (
    Array.isArray(data.recipes) &&
    data.recipes.length >= 10 &&
    data.recipes.every((r) => Boolean(r.imageUrl))
  );
}

export async function getTrendingIndiaRecipes(
  forceRefresh = false,
  language: TrendingLanguage = 'en'
): Promise<TrendingIndiaResponse> {
  const safeLang: TrendingLanguage =
    language === 'hi' || language === 'kn' ? language : 'en';
  const now = Date.now();
  const cached = cacheByLang.get(safeLang);
  if (!forceRefresh && cached && now < cached.expiresAt && isCacheHealthy(cached.data)) {
    return cached.data;
  }
  const existing = inflightByLang.get(safeLang);
  if (existing) return existing;

  const task = buildFreshTrending(safeLang)
    .then((data) => {
      const ttl = isCacheHealthy(data) ? ONE_HOUR_MS : SHORT_RETRY_TTL_MS;
      cacheByLang.set(safeLang, { data, expiresAt: Date.now() + ttl });
      return data;
    })
    .finally(() => {
      inflightByLang.delete(safeLang);
    });
  inflightByLang.set(safeLang, task);
  return task;
}
