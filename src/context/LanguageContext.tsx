import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AppLanguage = 'en' | 'hi' | 'kn';

export interface LanguageOption {
  code: AppLanguage;
  shortLabel: string;
  nativeLabel: string;
  englishLabel: string;
  locale: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', shortLabel: 'EN', nativeLabel: 'English', englishLabel: 'English', locale: 'en-IN' },
  { code: 'hi', shortLabel: 'हिं', nativeLabel: 'हिन्दी', englishLabel: 'Hindi', locale: 'hi-IN' },
  { code: 'kn', shortLabel: 'ಕನ್ನ', nativeLabel: 'ಕನ್ನಡ', englishLabel: 'Kannada', locale: 'kn-IN' },
];

export interface FilterLabels {
  mealTypes: {
    breakfast: string;
    lunch: string;
    dinner: string;
    snacks: string;
    desserts: string;
    drinks: string;
  };
  dietary: {
    vegetarian: string;
    highProtein: string;
    lowCarb: string;
    glutenFree: string;
    vegan: string;
    dairyFree: string;
  };
  cuisines: {
    southIndian: string;
    northIndian: string;
    chinese: string;
    italian: string;
    thai: string;
    mexican: string;
    japanese: string;
    mediterranean: string;
  };
}

export interface UiStrings {
  brandTag: string;
  newChat: string;
  searchPlaceholder: string;
  navHome: string;
  navIngredients: string;
  navDashboard: string;
  navRecipes: string;
  navMealPlans: string;
  navNutrition: string;
  navGroceries: string;
  navScanDish: string;
  navSaved: string;
  navAdmin: string;
  mealTypes: string;
  dietaryPrefs: string;
  cuisines: string;
  chatHistory: string;
  today: string;
  yesterday: string;
  prev7Days: string;
  older: string;
  noChats: string;
  signIn: string;
  signOut: string;
  guestMode: string;
  signInPrompt: string;
  syncHistoryHint: string;
  heroTitle: string;
  heroSubtitle: string;
  composerPlaceholder: string;
  scanPhoto: string;
  webSearchBadge: string;
  recommendedTitle: string;
  recommendedSubtitle: string;
  popularTitle: string;
  browseCatalog: string;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerAction: string;
  copy: string;
  copied: string;
  tryAgain: string;
  sourcesLabel: string;
  exactPhotosLabel: string;
  searchingLabel: string;
  disclaimer: string;
  askChefGenie: string;
  uploadAttach: string;
  uploadShort: string;
  voiceInput: string;
  micShort: string;
  stopLabel: string;
  retryLabel: string;
  loadingThread: string;
  analyzingPhoto: string;
  listeningNow: string;
  showTrending: string;
  minUnit: string;
  kcalUnit: string;
  difficultyLabels: { Easy: string; Medium: string; Hard: string };
  trendingBadge: string;
  trendingLiveUpdated: string;
  trendingRefreshLabel: string;
  quickPrompts: string[];
  filters: FilterLabels;
  // My Ingredients page
  ingTitle: string;
  ingSubtitle: string;
  ingImportPantry: string;
  ingImporting: string;
  ingCustomPlaceholder: string;
  ingAddBtn: string;
  ingFindBtn: string;
  ingFindingBtn: string;
  ingSelectedLabel: string;
  ingClearAll: string;
  ingEmptyHint: string;
  ingDietaryLabel: string;
  ingMealTypeLabel: string;
  ingMaxTimeLabel: string;
  ingResultsTitle: string;
  ingResultsHint: string;
  ingMatchLabel: string;
  ingYouHave: string;
  ingOptionalExtra: string;
  ingQuickSteps: string;
  ingHideSteps: string;
  ingCategories: {
    vegetables: string;
    proteinsDairy: string;
    grainsNoodles: string;
    spicesAromatics: string;
  };
  // Vision / AI Image Recognition page
  visTitle: string;
  visSubtitle: string;
  visDropLabel: string;
  visCameraHint: string;
  visTakePhoto: string;
  visChoosePhoto: string;
  visAnalyzeBtn: string;
  visAnalyzing: string;
  visEmptyState: string;
  visConfidence: string;
  visPrepLabel: string;
  visCookLabel: string;
  visServingsLabel: string;
  visVisibleIng: string;
  visHiddenIng: string;
  visKeyAmounts: string;
  visEquipment: string;
  visCookingSteps: string;
  visChefTips: string;
  visUncertainty: string;
  visRelatedIdeas: string;
  visMatchingCatalog: string;
  visAskFullRecipe: string;
  // Dashboard page
  dashTitle: string;
  dashGuestHint: string;
  dashToolsTitle: string;
  dashRecentChats: string;
  dashRecentSubtitle: string;
  dashFeaturedTitle: string;
  dashFeaturedSubtitle: string;
  dashPantryItems: string;
  dashSyncedThreads: string;
  dashPersonalCookbook: string;
  dashWeeklySchedules: string;
  dashMsgsUnit: string;
}

const STRINGS: Record<AppLanguage, UiStrings> = {
  en: {
    brandTag: 'AI Kitchen',
    newChat: 'New Recipe Chat',
    searchPlaceholder: 'Search chats & recipes...',
    navHome: 'Chat Home',
    navIngredients: 'My Ingredients',
    navDashboard: 'Dashboard',
    navRecipes: 'Recipes',
    navMealPlans: 'Meal Plans',
    navNutrition: 'Nutrition',
    navGroceries: 'Groceries',
    navScanDish: 'Scan Dish',
    navSaved: 'Saved',
    navAdmin: 'Admin',
    mealTypes: 'Meal Type',
    dietaryPrefs: 'Dietary Preferences',
    cuisines: 'Cuisine',
    chatHistory: 'Chat History',
    today: 'Today',
    yesterday: 'Yesterday',
    prev7Days: 'Previous 7 days',
    older: 'Older',
    noChats: 'Your recipe chats will appear here.',
    signIn: 'Sign in',
    signOut: 'Sign out',
    guestMode: 'Guest mode',
    signInPrompt: 'Sign in to save your chat history, meal plans, and favorite recipes.',
    syncHistoryHint: 'Saved on this device · Sign in to sync across devices.',
    heroTitle: 'What would you like to cook today?',
    heroSubtitle: 'Ask for any global recipe in English, Hindi, or Kannada. Get clear steps and verified photos of that exact dish.',
    composerPlaceholder: 'Ask for any recipe (e.g., Masala Dosa, Paneer Butter Masala, Ramen)...',
    scanPhoto: 'Scan photo',
    webSearchBadge: 'Web + AI Chef',
    recommendedTitle: 'Recommended Recipes',
    recommendedSubtitle: 'Select any dish to get its exact recipe, nutrition estimate, and authentic photos.',
    popularTitle: 'Popular Across Cuisines',
    browseCatalog: 'Browse all →',
    bannerTitle: 'Ask Anything You Crave',
    bannerSubtitle: 'Instant step-by-step recipes in English, Hindi & Kannada with exact dish photography.',
    bannerAction: 'Plan Weekly Meals',
    copy: 'Copy',
    copied: 'Copied',
    tryAgain: 'Try again',
    sourcesLabel: 'Verified web sources',
    exactPhotosLabel: 'Photos of',
    searchingLabel: 'Preparing your recipe & matching dish photos...',
    disclaimer: 'Nutrition values are estimates. Please verify allergens and food safety before cooking.',
    askChefGenie: 'Ask ChefGenie',
    uploadAttach: 'Upload photo or file',
    uploadShort: 'Upload',
    voiceInput: 'Voice input',
    micShort: 'Mic',
    stopLabel: 'Stop',
    retryLabel: 'Retry',
    loadingThread: 'Loading conversation...',
    analyzingPhoto: 'Analyzing uploaded food photo...',
    listeningNow: 'Listening...',
    showTrending: 'Show trending & suggestions',
    minUnit: 'min',
    kcalUnit: 'kcal',
    difficultyLabels: { Easy: 'Easy', Medium: 'Medium', Hard: 'Hard' },
    trendingBadge: 'Trending in India',
    trendingLiveUpdated: 'Live · Updated',
    trendingRefreshLabel: 'Refresh trending recipes',
    quickPrompts: [
      'Authentic Masala Dosa recipe',
      'Restaurant-style Butter Chicken',
      'Quick 20-minute Garlic Pasta',
      'High-protein Vegetarian Bowl',
    ],
    filters: {
      mealTypes: {
        breakfast: 'Breakfast',
        lunch: 'Lunch',
        dinner: 'Dinner',
        snacks: 'Snacks',
        desserts: 'Desserts',
        drinks: 'Drinks',
      },
      dietary: {
        vegetarian: 'Vegetarian',
        highProtein: 'High-Protein',
        lowCarb: 'Low-Carb',
        glutenFree: 'Gluten-Free',
        vegan: 'Vegan',
        dairyFree: 'Dairy-Free',
      },
      cuisines: {
        southIndian: 'South Indian',
        northIndian: 'North Indian',
        chinese: 'Chinese',
        italian: 'Italian',
        thai: 'Thai',
        mexican: 'Mexican',
        japanese: 'Japanese',
        mediterranean: 'Mediterranean',
      },
    },
    ingTitle: 'Cook With What You Have',
    ingSubtitle: 'Pick or type the ingredients sitting in your kitchen right now. ChefGenie suggests the best possible dishes with match scores, missing items, quick steps, and verified photos.',
    ingImportPantry: 'Import My Pantry',
    ingImporting: 'Importing...',
    ingCustomPlaceholder: 'Type custom ingredients separated by commas (e.g., zucchini, methi, soy sauce)...',
    ingAddBtn: 'Add',
    ingFindBtn: 'Find Possible Recipes',
    ingFindingBtn: 'Finding Recipes...',
    ingSelectedLabel: 'Selected ingredients',
    ingClearAll: 'Clear all',
    ingEmptyHint: 'Select chips below or type what you have above to get started.',
    ingDietaryLabel: 'Dietary preference',
    ingMealTypeLabel: 'Meal type',
    ingMaxTimeLabel: 'Max cooking time',
    ingResultsTitle: 'Possible Recipes',
    ingResultsHint: 'Click any card to inspect steps or open full recipe in chat',
    ingMatchLabel: 'match',
    ingYouHave: 'You have:',
    ingOptionalExtra: 'Optional extra:',
    ingQuickSteps: 'Quick steps',
    ingHideSteps: 'Hide steps',
    ingCategories: {
      vegetables: 'Vegetables',
      proteinsDairy: 'Proteins & Dairy',
      grainsNoodles: 'Grains & Noodles',
      spicesAromatics: 'Spices & Aromatics',
    },
    visTitle: 'AI Recipe Image Recognition',
    visSubtitle: 'Upload or capture any food photo to identify the exact dish, inspect ingredients, and get full step-by-step cooking instructions.',
    visDropLabel: 'Drop a food photo here or click to browse',
    visCameraHint: 'PNG, JPG, or WEBP up to 10 MB',
    visTakePhoto: 'Take Photo',
    visChoosePhoto: 'Choose Image',
    visAnalyzeBtn: 'Identify Dish & Cooking Steps',
    visAnalyzing: 'Identifying dish & recipe...',
    visEmptyState: 'Upload or capture a food photo on the left to identify which recipe it is, see exact ingredients, prep/cook times, equipment, chef tips, and step-by-step instructions.',
    visConfidence: 'Confidence',
    visPrepLabel: 'Prep',
    visCookLabel: 'Cook',
    visServingsLabel: 'Servings',
    visVisibleIng: 'Clearly Visible Ingredients',
    visHiddenIng: 'Likely Hidden Ingredients / Spices',
    visKeyAmounts: 'Estimated Ingredients to Cook at Home',
    visEquipment: 'Equipment Needed',
    visCookingSteps: 'Step-by-Step Cooking Instructions',
    visChefTips: 'Chef Tips',
    visUncertainty: 'Visual Uncertainty Note',
    visRelatedIdeas: 'Related Dish Variations',
    visMatchingCatalog: 'Matching Recipes in ChefGenie',
    visAskFullRecipe: 'Ask ChefGenie for Full Recipe',
    dashTitle: 'Kitchen Dashboard',
    dashGuestHint: 'Guest overview · Sign in to sync your personal kitchen data',
    dashToolsTitle: 'Your kitchen tools',
    dashRecentChats: 'Recent chats',
    dashRecentSubtitle: 'Pick up any recipe conversation right where you left off.',
    dashFeaturedTitle: 'Featured catalog recipes',
    dashFeaturedSubtitle: 'Personalized using your dietary preferences, pantry items, and saved favorites.',
    dashPantryItems: 'Pantry items',
    dashSyncedThreads: 'Synced threads',
    dashPersonalCookbook: 'Personal cookbook',
    dashWeeklySchedules: '7-day schedules',
    dashMsgsUnit: 'msgs',
  },
  hi: {
    brandTag: 'एआई किचन',
    newChat: 'नई रेसिपी चैट',
    searchPlaceholder: 'चैट और रेसिपी खोजें...',
    navHome: 'चैट होम',
    navIngredients: 'मेरी सामग्री',
    navDashboard: 'डैशबोर्ड',
    navRecipes: 'रेसिपी',
    navMealPlans: 'मील प्लान',
    navNutrition: 'पोषण',
    navGroceries: 'राशन सूची',
    navScanDish: 'फोटो स्कैन',
    navSaved: 'सेव की गई',
    navAdmin: 'एडमिन',
    mealTypes: 'भोजन का प्रकार',
    dietaryPrefs: 'आहार पसंद',
    cuisines: 'व्यंजन शैली',
    chatHistory: 'चैट इतिहास',
    today: 'आज',
    yesterday: 'कल',
    prev7Days: 'पिछले 7 दिन',
    older: 'पुराने',
    noChats: 'आपकी रेसिपी चैट यहाँ दिखाई देंगी।',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    guestMode: 'गेस्ट मोड',
    signInPrompt: 'अपनी चैट हिस्ट्री, मील प्लान और पसंदीदा रेसिपी सेव करने के लिए साइन इन करें।',
    syncHistoryHint: 'इस डिवाइस पर सेव · सिंक के लिए साइन इन करें।',
    heroTitle: 'आज आप क्या बनाना चाहते हैं?',
    heroSubtitle: 'अंग्रेज़ी, हिन्दी या कन्नड़ में कोई भी रेसिपी पूछें। स्पष्ट विधि और उसी व्यंजन की असली फ़ोटो पाएं।',
    composerPlaceholder: 'कोई भी रेसिपी पूछें (जैसे मसाला डोसा, पनीर बटर मसाला, बिरयानी)...',
    scanPhoto: 'फोटो स्कैन',
    webSearchBadge: 'वेब + एआई शेफ़',
    recommendedTitle: 'सुझाई गई रेसिपी',
    recommendedSubtitle: 'पूरी विधि और असली फ़ोटो देखने के लिए किसी भी व्यंजन को चुनें।',
    popularTitle: 'लोकप्रिय व्यंजन',
    browseCatalog: 'सभी देखें →',
    bannerTitle: 'जो भी खाना हो, तुरंत पूछें',
    bannerSubtitle: 'हिन्दी, अंग्रेज़ी और कन्नड़ में आसान स्टेप-बाय-स्टेप रेसिपी और सही व्यंजन फ़ोटो।',
    bannerAction: 'साप्ताहिक मील प्लान',
    copy: 'कॉपी',
    copied: 'कॉपी हुआ',
    tryAgain: 'फिर से कोशिश',
    sourcesLabel: 'सत्यापित वेब स्रोत',
    exactPhotosLabel: 'व्यंजन की फ़ोटो:',
    searchingLabel: 'आपकी रेसिपी और सही फ़ोटो तैयार हो रही हैं...',
    disclaimer: 'पोषण मूल्य अनुमानित हैं। पकाने से पहले एलर्जी की जाँच करें।',
    askChefGenie: 'ChefGenie से पूछें',
    uploadAttach: 'फ़ोटो या फ़ाइल अपलोड करें',
    uploadShort: 'अपलोड',
    voiceInput: 'बोलकर पूछें',
    micShort: 'माइक',
    stopLabel: 'रोकें',
    retryLabel: 'पुनः प्रयास',
    loadingThread: 'बातचीत लोड हो रही है...',
    analyzingPhoto: 'अपलोड की गई फ़ोटो पहचानी जा रही है...',
    listeningNow: 'सुन रहे हैं...',
    showTrending: 'ट्रेंडिंग और सुझाव दिखाएं',
    minUnit: 'मिनट',
    kcalUnit: 'कैलोरी',
    difficultyLabels: { Easy: 'आसान', Medium: 'मध्यम', Hard: 'कठिन' },
    trendingBadge: 'भारत में ट्रेंडिंग',
    trendingLiveUpdated: 'लाइव · अपडेटेड',
    trendingRefreshLabel: 'ट्रेंडिंग रेसिपी ताज़ा करें',
    quickPrompts: [
      'असली मसाला डोसा बनाने की विधि',
      'रेस्टोरेंट स्टाइल बटर चिकन',
      'झटपट 20 मिनट में गार्लिक पास्ता',
      'प्रोटीन से भरपूर वेज बाउल',
    ],
    filters: {
      mealTypes: {
        breakfast: 'नाश्ता',
        lunch: 'दोपहर का भोजन',
        dinner: 'रात का भोजन',
        snacks: 'स्नैक्स',
        desserts: 'मिठाइयाँ',
        drinks: 'पेय',
      },
      dietary: {
        vegetarian: 'शाकाहारी',
        highProtein: 'हाई-प्रोटीन',
        lowCarb: 'लो-कार्ब',
        glutenFree: 'ग्लूटेन-फ्री',
        vegan: 'वीगन',
        dairyFree: 'डेयरी-फ्री',
      },
      cuisines: {
        southIndian: 'दक्षिण भारतीय',
        northIndian: 'उत्तर भारतीय',
        chinese: 'चाइनीज़',
        italian: 'इटैलियन',
        thai: 'थाई',
        mexican: 'मैक्सिकन',
        japanese: 'जापानी',
        mediterranean: 'भूमध्यसागरीय',
      },
    },
    ingTitle: 'उपलब्ध सामग्री से पकाएं',
    ingSubtitle: 'अपनी रसोई में मौजूद सामग्री चुनें या टाइप करें। ChefGenie आपको मैच स्कोर, छूटी हुई चीज़ें, त्वरित चरण और सही फ़ोटो के साथ बेहतरीन रेसिपी बताएगा।',
    ingImportPantry: 'मेरी पैंट्री से लाएं',
    ingImporting: 'लाया जा रहा है...',
    ingCustomPlaceholder: 'कॉमा लगाकर सामग्री टाइप करें (जैसे: लौकी, मेथी, सोया सॉस)...',
    ingAddBtn: 'जोड़ें',
    ingFindBtn: 'संभावित रेसिपी खोजें',
    ingFindingBtn: 'रेसिपी खोजी जा रही हैं...',
    ingSelectedLabel: 'चुनी गई सामग्री',
    ingClearAll: 'सभी हटाएं',
    ingEmptyHint: 'शुरू करने के लिए नीचे से चुनें या ऊपर सामग्री टाइप करें।',
    ingDietaryLabel: 'आहार पसंद',
    ingMealTypeLabel: 'भोजन का प्रकार',
    ingMaxTimeLabel: 'अधिकतम समय',
    ingResultsTitle: 'संभावित रेसिपी',
    ingResultsHint: 'चरण देखने या चैट में पूरी विधि खोलने के लिए कार्ड चुनें',
    ingMatchLabel: 'मैच',
    ingYouHave: 'आपके पास है:',
    ingOptionalExtra: 'वैकल्पिक अतिरिक्त:',
    ingQuickSteps: 'त्वरित विधि',
    ingHideSteps: 'विधि छिपाएं',
    ingCategories: {
      vegetables: 'सब्ज़ियाँ',
      proteinsDairy: 'प्रोटीन और डेयरी',
      grainsNoodles: 'अनाज और नूडल्स',
      spicesAromatics: 'मसाले और सुगंध',
    },
    visTitle: 'एआई रेसिपी फ़ोटो पहचान',
    visSubtitle: 'किसी भी खाने की फ़ोटो अपलोड या क्लिक करें — जानें यह कौन-सा व्यंजन है, सामग्री क्या है और इसे घर पर कैसे बनाएं।',
    visDropLabel: 'फ़ोटो यहाँ छोड़ें या चुनने के लिए क्लिक करें',
    visCameraHint: 'PNG, JPG या WEBP (अधिकतम 10 MB)',
    visTakePhoto: 'फ़ोटो खींचें',
    visChoosePhoto: 'फ़ोटो चुनें',
    visAnalyzeBtn: 'व्यंजन पहचानें और विधि जानें',
    visAnalyzing: 'व्यंजन और रेसिपी पहचानी जा रही है...',
    visEmptyState: 'व्यंजन का नाम, सामग्री, समय, बर्तन, शेफ़ टिप्स और पूरी स्टेप-बाय-स्टेप विधि जानने के लिए बाईं ओर फ़ोटो अपलोड करें।',
    visConfidence: 'सटीकता',
    visPrepLabel: 'तैयारी',
    visCookLabel: 'पकाने में',
    visServingsLabel: 'सर्विंग्स',
    visVisibleIng: 'दिखाई देने वाली सामग्री',
    visHiddenIng: 'संभावित छिपी सामग्री / मसाले',
    visKeyAmounts: 'अनुमानित सामग्री और माप',
    visEquipment: 'ज़रूरी बर्तन / उपकरण',
    visCookingSteps: 'बनाने की चरण-दर-चरण विधि',
    visChefTips: 'शेफ़ टिप्स',
    visUncertainty: 'दृश्य अनिश्चितता नोट',
    visRelatedIdeas: 'संबंधित व्यंजन विकल्प',
    visMatchingCatalog: 'ChefGenie में मिलती-जुलती रेसिपी',
    visAskFullRecipe: 'ChefGenie से पूरी रेसिपी पूछें',
    dashTitle: 'किचन डैशबोर्ड',
    dashGuestHint: 'गेस्ट ओवरव्यू · अपना किचन डेटा सेव करने के लिए साइन इन करें',
    dashToolsTitle: 'आपके किचन टूल्स',
    dashRecentChats: 'हाल की चैट',
    dashRecentSubtitle: 'जहाँ छोड़ा था वहीं से कोई भी रेसिपी चैट फिर शुरू करें।',
    dashFeaturedTitle: 'प्रमुख रेसिपी',
    dashFeaturedSubtitle: 'आपकी पसंद, पैंट्री सामग्री और पसंदीदा व्यंजनों के अनुसार।',
    dashPantryItems: 'पैंट्री आइटम',
    dashSyncedThreads: 'सेव की गई चैट',
    dashPersonalCookbook: 'व्यक्तिगत कुकबुक',
    dashWeeklySchedules: '7-दिन का प्लान',
    dashMsgsUnit: 'संदेश',
  },
  kn: {
    brandTag: 'ಎಐ ಕಿಚನ್',
    newChat: 'ಹೊಸ ರೆಸಿಪಿ ಚಾಟ್',
    searchPlaceholder: 'ಚಾಟ್ ಮತ್ತು ರೆಸಿಪಿ ಹುಡುಕಿ...',
    navHome: 'ಚಾಟ್ ಹೋಮ್',
    navIngredients: 'ನನ್ನ ಪದಾರ್ಥಗಳು',
    navDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    navRecipes: 'ರೆಸಿಪಿಗಳು',
    navMealPlans: 'ಮೀಲ್ ಪ್ಲಾನ್',
    navNutrition: 'ಪೋಷಣೆ',
    navGroceries: 'ದಿನಸಿ ಪಟ್ಟಿ',
    navScanDish: 'ಫೋಟೋ ಸ್ಕ್ಯಾನ್',
    navSaved: 'ಉಳಿಸಿದವು',
    navAdmin: 'ಅಡ್ಮಿನ್',
    mealTypes: 'ಊಟದ ಪ್ರಕಾರ',
    dietaryPrefs: 'ಆಹಾರ ಆದ್ಯತೆಗಳು',
    cuisines: 'ಅಡುಗೆ ಶೈಲಿ',
    chatHistory: 'ಚಾಟ್ ಇತಿಹಾಸ',
    today: 'ಇಂದು',
    yesterday: 'ನಿನ್ನೆ',
    prev7Days: 'ಕಳೆದ 7 ದಿನಗಳು',
    older: 'ಹಳೆಯವು',
    noChats: 'ನಿಮ್ಮ ರೆಸಿಪಿ ಚಾಟ್‌ಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.',
    signIn: 'ಸೈನ್ ಇನ್',
    signOut: 'ಸೈನ್ ಔಟ್',
    guestMode: 'ಗೆಸ್ಟ್ ಮೋಡ್',
    signInPrompt: 'ಚಾಟ್ ಇತಿಹಾಸ, ಮೀಲ್ ಪ್ಲಾನ್ ಮತ್ತು ಇಷ್ಟದ ರೆಸಿಪಿಗಳನ್ನು ಉಳಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
    syncHistoryHint: 'ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ · ಸಿಂಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
    heroTitle: 'ಇಂದು ನೀವು ಏನು ಅಡುಗೆ ಮಾಡಲು ಬಯಸುತ್ತೀರಿ?',
    heroSubtitle: 'ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ ಅಥವಾ ಕನ್ನಡದಲ್ಲಿ ಯಾವುದೇ ರೆಸಿಪಿ ಕೇಳಿ. ಸ್ಪಷ್ಟ ಹಂತಗಳು ಮತ್ತು ಅದೇ ಖಾದ್ಯದ ನಿಖರ ಫೋಟೋ ಪಡೆಯಿರಿ.',
    composerPlaceholder: 'ಯಾವುದೇ ರೆಸಿಪಿ ಕೇಳಿ (ಉದಾ: ಮಸಾಲಾ ದೋಸೆ, ಬಿಸಿ ಬೇಳೆ ಬಾತ್, ಪನೀರ್)...',
    scanPhoto: 'ಫೋಟೋ ಸ್ಕ್ಯಾನ್',
    webSearchBadge: 'ವೆಬ್ + ಎಐ ಶೆಫ್',
    recommendedTitle: 'ಶಿಫಾರಸು ಮಾಡಿದ ರೆಸಿಪಿಗಳು',
    recommendedSubtitle: 'ಸಂಪೂರ್ಣ ವಿಧಾನ ಮತ್ತು ನಿಖರ ಫೋಟೋಗಳಿಗಾಗಿ ಯಾವುದೇ ಖಾದ್ಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    popularTitle: 'ಜನಪ್ರಿಯ ಖಾದ್ಯಗಳು',
    browseCatalog: 'ಎಲ್ಲ ನೋಡಿ →',
    bannerTitle: 'ನಿಮಗೆ ಬೇಕಾದ ರೆಸಿಪಿ ತಕ್ಷಣ ಪಡೆಯಿರಿ',
    bannerSubtitle: 'ಕನ್ನಡ, ಹಿಂದಿ ಮತ್ತು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಸರಳ ವಿಧಾನ ಮತ್ತು ಅದೇ ಖಾದ್ಯದ ಫೋಟೋಗಳು.',
    bannerAction: 'ವಾರದ ಮೀಲ್ ಪ್ಲಾನ್',
    copy: 'ಕಾಪಿ',
    copied: 'ಕಾಪಿ ಆಯಿತು',
    tryAgain: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    sourcesLabel: 'ವೆಬ್ ಮೂಲಗಳು',
    exactPhotosLabel: 'ಖಾದ್ಯದ ಫೋಟೋ:',
    searchingLabel: 'ನಿಮ್ಮ ರೆಸಿಪಿ ಮತ್ತು ನಿಖರ ಫೋಟೋ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ...',
    disclaimer: 'ಪೋಷಣೆಯ ಮೌಲ್ಯಗಳು ಅಂದಾಜಾಗಿವೆ. ಅಡುಗೆ ಮಾಡುವ ಮೊದಲು ಅಲರ್ಜಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
    askChefGenie: 'ChefGenie ಕೇಳಿ',
    uploadAttach: 'ಫೋಟೋ ಅಥವಾ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
    uploadShort: 'ಅಪ್‌ಲೋಡ್',
    voiceInput: 'ಧ್ವನಿ ಇನ್‌ಪುಟ್',
    micShort: 'ಮೈಕ್',
    stopLabel: 'ನಿಲ್ಲಿಸಿ',
    retryLabel: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    loadingThread: 'ಚಾಟ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    analyzingPhoto: 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಫೋಟೋ ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...',
    listeningNow: 'ಕೇಳುತ್ತಿದೆ...',
    showTrending: 'ಟ್ರೆಂಡಿಂಗ್ ಮತ್ತು ಸಲಹೆಗಳನ್ನು ತೋರಿಸಿ',
    minUnit: 'ನಿಮಿಷ',
    kcalUnit: 'ಕ್ಯಾಲೋರಿ',
    difficultyLabels: { Easy: 'ಸುಲಭ', Medium: 'ಮಧ್ಯಮ', Hard: 'ಕಠಿಣ' },
    trendingBadge: 'ಭಾರತದಲ್ಲಿ ಟ್ರೆಂಡಿಂಗ್',
    trendingLiveUpdated: 'ಲೈವ್ · ಅಪ್‌ಡೇಟ್',
    trendingRefreshLabel: 'ಟ್ರೆಂಡಿಂಗ್ ರೆಸಿಪಿಗಳನ್ನು ನವೀಕರಿಸಿ',
    quickPrompts: [
      'ಮಸಾಲಾ ದೋಸೆ ಮಾಡುವ ವಿಧಾನ',
      'ಕರ್ನಾಟಕ ಶೈಲಿ ಬಿಸಿ ಬೇಳೆ ಬಾತ್',
      'ರೆಸ್ಟೋರೆಂಟ್ ಶೈಲಿ ಪನೀರ್ ಬಟರ್ ಮಸಾಲಾ',
      '20 ನಿಮಿಷದಲ್ಲಿ ಗಾರ್ಲಿಕ್ ಪಾಸ್ತಾ',
    ],
    filters: {
      mealTypes: {
        breakfast: 'ಉಪಾಹಾರ',
        lunch: 'ಮಧ್ಯಾಹ್ನದ ಊಟ',
        dinner: 'ರಾತ್ರಿ ಊಟ',
        snacks: 'ತಿಂಡಿ / ಸ್ನ್ಯಾಕ್ಸ್',
        desserts: 'ಸಿಹಿತಿಂಡಿ',
        drinks: 'ಪಾನೀಯ',
      },
      dietary: {
        vegetarian: 'ಸಸ್ಯಾಹಾರಿ',
        highProtein: 'ಹೆಚ್ಚು ಪ್ರೋಟೀನ್',
        lowCarb: 'ಕಡಿಮೆ ಕಾರ್ಬ್',
        glutenFree: 'ಗ್ಲುಟನ್-ಫ್ರೀ',
        vegan: 'ವೀಗನ್',
        dairyFree: 'ಡೈರಿ-ಫ್ರೀ',
      },
      cuisines: {
        southIndian: 'ದಕ್ಷಿಣ ಭಾರತೀಯ',
        northIndian: 'ಉತ್ತರ ಭಾರತೀಯ',
        chinese: 'ಚೈನೀಸ್',
        italian: 'ಇಟಾಲಿಯನ್',
        thai: 'ಥಾಯ್',
        mexican: 'ಮೆಕ್ಸಿಕನ್',
        japanese: 'ಜಪಾನೀಸ್',
        mediterranean: 'ಮೆಡಿಟರೇನಿಯನ್',
      },
    },
    ingTitle: 'ನಿಮ್ಮಲ್ಲಿರುವ ಪದಾರ್ಥಗಳಿಂದ ಅಡುಗೆ ಮಾಡಿ',
    ingSubtitle: 'ನಿಮ್ಮ ಅಡುಗೆಮನೆಯಲ್ಲಿರುವ ಪದಾರ್ಥಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ. ಹೊಂದಾಣಿಕೆ ಶೇಕಡಾವಾರು, ಬೇಕಿರುವ ಹೆಚ್ಚುವರಿ ಪದಾರ್ಥಗಳು ಮತ್ತು ಸುಲಭ ವಿಧಾನದೊಂದಿಗೆ ChefGenie ರೆಸಿಪಿಗಳನ್ನು ಸೂಚಿಸುತ್ತದೆ.',
    ingImportPantry: 'ನನ್ನ ಪ್ಯಾಂಟ್ರಿಯಿಂದ ತನ್ನಿ',
    ingImporting: 'ತರುತ್ತಿದೆ...',
    ingCustomPlaceholder: 'ಕಾಮಾ ಹಾಕಿ ಪದಾರ್ಥಗಳನ್ನು ಟೈಪ್ ಮಾಡಿ (ಉದಾ: ಮೆಂತೆ, ಸೋರೆಕಾಯಿ)...',
    ingAddBtn: 'ಸೇರಿಸಿ',
    ingFindBtn: 'ಸಾಧ್ಯವಿರುವ ರೆಸಿಪಿಗಳನ್ನು ಹುಡುಕಿ',
    ingFindingBtn: 'ರೆಸಿಪಿಗಳನ್ನು ಹುಡುಕುತ್ತಿದೆ...',
    ingSelectedLabel: 'ಆಯ್ಕೆಮಾಡಿದ ಪದಾರ್ಥಗಳು',
    ingClearAll: 'ಎಲ್ಲಾ ತೆರವುಗೊಳಿಸಿ',
    ingEmptyHint: 'ಪ್ರಾರಂಭಿಸಲು ಕೆಳಗಿನ ಚಿಪ್ಸ್ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಮೇಲೆ ಟೈಪ್ ಮಾಡಿ.',
    ingDietaryLabel: 'ಆಹಾರ ಆದ್ಯತೆ',
    ingMealTypeLabel: 'ಊಟದ ಪ್ರಕಾರ',
    ingMaxTimeLabel: 'ಗರಿಷ್ಠ ಸಮಯ',
    ingResultsTitle: 'ಸಾಧ್ಯವಿರುವ ರೆಸಿಪಿಗಳು',
    ingResultsHint: 'ಹಂತಗಳನ್ನು ನೋಡಲು ಅಥವಾ ಚಾಟ್‌ನಲ್ಲಿ ಪೂರ್ಣ ವಿಧಾನ ತೆರೆಯಲು ಕಾರ್ಡ್ ಕ್ಲಿಕ್ ಮಾಡಿ',
    ingMatchLabel: 'ಹೊಂದಾಣಿಕೆ',
    ingYouHave: 'ನಿಮ್ಮಲ್ಲಿದೆ:',
    ingOptionalExtra: 'ಐಚ್ಛಿಕ ಹೆಚ್ಚುವರಿ:',
    ingQuickSteps: 'ತ್ವರಿತ ಹಂತಗಳು',
    ingHideSteps: 'ಹಂತಗಳನ್ನು ಮರೆಮಾಡಿ',
    ingCategories: {
      vegetables: 'ತರಕಾರಿಗಳು',
      proteinsDairy: 'ಪ್ರೋಟೀನ್ ಮತ್ತು ಹಾಲು',
      grainsNoodles: 'ಧಾನ್ಯ ಮತ್ತು ನೂಡಲ್ಸ್',
      spicesAromatics: 'ಮಸಾಲೆಗಳು',
    },
    visTitle: 'ಎಐ ರೆಸಿಪಿ ಫೋಟೋ ಗುರುತಿಸುವಿಕೆ',
    visSubtitle: 'ಯಾವುದೇ ಆಹಾರದ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಕ್ಲಿಕ್ ಮಾಡಿ — ಅದು ಯಾವ ಖಾದ್ಯ, ಪದಾರ್ಥಗಳು ಮತ್ತು ಮನೆಯಲ್ಲಿ ತಯಾರಿಸುವ ವಿಧಾನವನ್ನು ತಕ್ಷಣ ತಿಳಿಯಿರಿ.',
    visDropLabel: 'ಆಹಾರದ ಫೋಟೋ ಇಲ್ಲಿ ಬಿಡಿ ಅಥವಾ ಆಯ್ಕೆಮಾಡಿ',
    visCameraHint: 'PNG, JPG ಅಥವಾ WEBP (ಗರಿಷ್ಠ 10 MB)',
    visTakePhoto: 'ಫೋಟೋ ತೆಗೆಯಿರಿ',
    visChoosePhoto: 'ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿ',
    visAnalyzeBtn: 'ಖಾದ್ಯ ಗುರುತಿಸಿ ಮತ್ತು ವಿಧಾನ ಪಡೆಯಿರಿ',
    visAnalyzing: 'ಖಾದ್ಯ ಮತ್ತು ರೆಸಿಪಿ ಗುರುತಿಸುತ್ತಿದೆ...',
    visEmptyState: 'ಖಾದ್ಯದ ಹೆಸರು, ಪದಾರ್ಥಗಳು, ಸಮಯ, ಪಾತ್ರೆಗಳು, ಶೆಫ್ ಸಲಹೆಗಳು ಮತ್ತು ಹಂತ-ಹಂತದ ವಿಧಾನ ಪಡೆಯಲು ಎಡಭಾಗದಲ್ಲಿ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
    visConfidence: 'ಖಚಿತತೆ',
    visPrepLabel: 'ಸಿದ್ಧತೆ',
    visCookLabel: 'ಬೇಯಿಸಲು',
    visServingsLabel: 'ಪ್ರಮಾಣ',
    visVisibleIng: 'ಸ್ಪಷ್ಟವಾಗಿ ಕಾಣುವ ಪದಾರ್ಥಗಳು',
    visHiddenIng: 'ಅಡಗಿರಬಹುದಾದ ಪದಾರ್ಥಗಳು / ಮಸಾಲೆಗಳು',
    visKeyAmounts: 'ಅಂದಾಜು ಪದಾರ್ಥಗಳು ಮತ್ತು ಅಳತೆಗಳು',
    visEquipment: 'ಬೇಕಿರುವ ಪಾತ್ರೆಗಳು / ಉಪಕರಣಗಳು',
    visCookingSteps: 'ಹಂತ-ಹಂತದ ಅಡುಗೆ ವಿಧಾನ',
    visChefTips: 'ಶೆಫ್ ಸಲಹೆಗಳು',
    visUncertainty: 'ದೃಶ್ಯ ಅನಿಶ್ಚಿತತೆ ಟಿಪ್ಪಣಿ',
    visRelatedIdeas: 'ಸಂಬಂಧಿತ ಖಾದ್ಯಗಳ ಕಲ್ಪನೆಗಳು',
    visMatchingCatalog: 'ChefGenie ನಲ್ಲಿ ಹೊಂದುವ ರೆಸಿಪಿಗಳು',
    visAskFullRecipe: 'ChefGenie ನಲ್ಲಿ ಪೂರ್ಣ ರೆಸಿಪಿ ಕೇಳಿ',
    dashTitle: 'ಕಿಚನ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    dashGuestHint: 'ಗೆಸ್ಟ್ ಅವಲೋಕನ · ನಿಮ್ಮ ಡೇಟಾ ಉಳಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ',
    dashToolsTitle: 'ನಿಮ್ಮ ಅಡುಗೆ ಪರಿಕರಗಳು',
    dashRecentChats: 'ಇತ್ತೀಚಿನ ಚಾಟ್‌ಗಳು',
    dashRecentSubtitle: 'ನೀವು ನಿಲ್ಲಿಸಿದಲ್ಲಿಂದಲೇ ಯಾವುದೇ ರೆಸಿಪಿ ಚಾಟ್ ಮುಂದುವರಿಸಿ.',
    dashFeaturedTitle: 'ಪ್ರಮುಖ ರೆಸಿಪಿಗಳು',
    dashFeaturedSubtitle: 'ನಿಮ್ಮ ಆಹಾರ ಆದ್ಯತೆಗಳು ಮತ್ತು ಪ್ಯಾಂಟ್ರಿ ಪದಾರ್ಥಗಳಿಗೆ ಅನುಗುಣವಾಗಿ.',
    dashPantryItems: 'ಪ್ಯಾಂಟ್ರಿ ವಸ್ತುಗಳು',
    dashSyncedThreads: 'ಉಳಿಸಿದ ಚಾಟ್‌ಗಳು',
    dashPersonalCookbook: 'ವೈಯಕ್ತಿಕ ಅಡುಗೆ ಪುಸ್ತಕ',
    dashWeeklySchedules: '7-ದಿನದ ಪ್ಲಾನ್',
    dashMsgsUnit: 'ಸಂದೇಶಗಳು',
  },
};

const STORAGE_KEY = 'chefgenie-lang';

function readStoredLang(): AppLanguage {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'hi' || val === 'kn' || val === 'en') return val;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: UiStrings;
  locale: string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLangState] = useState<AppLanguage>(readStoredLang);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLangState(lang);
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage access issues
    }
  }, []);

  const locale =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.locale ?? 'en-IN';

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t: STRINGS[language], locale }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
