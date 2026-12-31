import type { GroceryCategory, GroceryItem, MealPlan, PantryIngredient } from '../types.ts';
import { db } from './db.ts';

const CATEGORY_KEYWORDS: Array<{ category: GroceryCategory; words: string[] }> = [
  {
    category: 'Vegetables',
    words: [
      'onion', 'tomato', 'potato', 'carrot', 'pea', 'spinach', 'broccoli', 'zucchini',
      'cucumber', 'pepper', 'garlic', 'ginger', 'cilantro', 'coriander', 'mint', 'lettuce',
      'cabbage', 'cauliflower', 'mushroom', 'eggplant', 'beans', 'greens', 'celery', 'kale',
    ],
  },
  {
    category: 'Fruits',
    words: ['apple', 'banana', 'berry', 'berries', 'lemon', 'lime', 'avocado', 'mango', 'orange', 'pomegranate', 'grape'],
  },
  {
    category: 'Dairy',
    words: ['milk', 'paneer', 'cheese', 'yogurt', 'curd', 'butter', 'ghee', 'cream', 'feta', 'halloumi'],
  },
  {
    category: 'Meat and seafood',
    words: ['chicken', 'salmon', 'fish', 'shrimp', 'beef', 'lamb', 'turkey', 'prawn', 'tuna', 'egg'],
  },
  {
    category: 'Grains',
    words: ['rice', 'basmati', 'poha', 'quinoa', 'oat', 'pasta', 'penne', 'bread', 'tortilla', 'flatbread', 'flour', 'dal', 'lentil', 'chickpea', 'black bean', 'rajma', 'noodle'],
  },
  {
    category: 'Spices',
    words: ['cumin', 'turmeric', 'masala', 'chili', 'paprika', 'salt', 'pepper', 'cardamom', 'clove', 'bay leaf', 'saffron', 'dill', 'curry leaf', 'curry leaves', 'sumac', 'mustard', 'cinnamon', 'oregano', 'basil'],
  },
];

const UNIT_COST_ESTIMATES: Record<GroceryCategory, number> = {
  Vegetables: 1.6,
  Fruits: 2.1,
  Dairy: 3.1,
  Grains: 1.9,
  Spices: 0.75,
  'Meat and seafood': 5.4,
  'Other groceries': 2.2,
};

export function classifyIngredientCategory(name: string): GroceryCategory {
  const lower = name.toLowerCase();
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.words.some((w) => lower.includes(w))) {
      return rule.category;
    }
  }
  return 'Other groceries';
}

function normalizeIngredientKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/^\s*[\d./]+\s*(cups?|tbsp|tsp|g|kg|ml|l|oz|lb|cloves?|slices?|medium|large|small|whole|pinch)?\s+/i, '')
    .replace(/,.*$/, '')
    .replace(/\b(fresh|chopped|diced|minced|sliced|ripe|cooked|soaked|rinsed|drained|toasted|warm|cold)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSimpleLabel(raw: string): string {
  const cleaned = normalizeIngredientKey(raw);
  if (!cleaned) return raw.trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function generateGroceryItemsFromPlan(
  plan: MealPlan,
  pantry: PantryIngredient[]
): { items: GroceryItem[]; estimatedTotalBudget: number } {
  const map = new Map<
    string,
    { name: string; count: number; category: GroceryCategory; meals: Set<string>; inPantry: boolean }
  >();

  const pantryNames = pantry.map((p) => p.name.toLowerCase());

  for (const day of plan.weeklyPlan) {
    const mealEntries: Array<[string, { name: string; ingredients: string[] }]> = [
      ['Breakfast', day.meals.breakfast],
      ['Lunch', day.meals.lunch],
      ['Snacks', day.meals.snacks],
      ['Dinner', day.meals.dinner],
    ];
    for (const [slot, meal] of mealEntries) {
      if (!meal || !Array.isArray(meal.ingredients)) continue;
      for (const rawIng of meal.ingredients) {
        const key = normalizeIngredientKey(rawIng);
        if (!key || key.length < 2) continue;
        const label = extractSimpleLabel(rawIng);
        const existing = map.get(key);
        const mealLabel = `${day.day.slice(0, 3)} ${slot}: ${meal.name}`;
        if (existing) {
          existing.count += 1;
          existing.meals.add(mealLabel);
        } else {
          const category = classifyIngredientCategory(label);
          const inPantry = pantryNames.some((pn) => pn.includes(key) || key.includes(pn));
          map.set(key, {
            name: label,
            count: 1,
            category,
            meals: new Set([mealLabel]),
            inPantry,
          });
        }
      }
    }
  }

  const items: GroceryItem[] = [];
  let total = 0;

  for (const entry of map.values()) {
    const baseCost = UNIT_COST_ESTIMATES[entry.category];
    const scaledCost = entry.inPantry ? 0 : Number((baseCost * Math.max(1, Math.ceil(entry.count / 2))).toFixed(2));
    total += scaledCost;
    items.push({
      id: db.newId('gitem'),
      name: entry.name,
      quantity: entry.count === 1 ? '1 portion' : `${entry.count} meal portions`,
      category: entry.category,
      estimatedCost: scaledCost,
      checked: Boolean(entry.inPantry),
      sourceMeals: Array.from(entry.meals),
      inPantry: entry.inPantry,
    });
  }

  const categoryOrder: GroceryCategory[] = [
    'Vegetables',
    'Fruits',
    'Dairy',
    'Grains',
    'Spices',
    'Meat and seafood',
    'Other groceries',
  ];

  items.sort(
    (a, b) =>
      categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) ||
      a.name.localeCompare(b.name)
  );

  return {
    items,
    estimatedTotalBudget: Number(total.toFixed(2)),
  };
}
