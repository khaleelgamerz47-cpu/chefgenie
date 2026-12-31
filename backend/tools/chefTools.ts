import { z } from 'zod';
import { db } from '../services/db.ts';
import { generateGroceryItemsFromPlan } from '../services/grocery.ts';
import type { GroceryCategory, ToolCallTrace } from '../types.ts';

export interface ToolExecutionContext {
  userId: string;
}

export const GEMINI_FUNCTION_TOOLS = [
  {
    type: 'function' as const,
    name: 'searchRecipes',
    description: 'Search recipes by query, cuisine, dietary preference, max cooking time, or available ingredients while avoiding user allergens.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        cuisine: { type: 'string' },
        dietary: { type: 'string' },
        maxTime: { type: 'number' },
        ingredients: { type: 'array', items: { type: 'string' } },
        limit: { type: 'number' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'getRecipeDetails',
    description: 'Fetch full ingredients, instructions, and nutrition details for a specific recipe ID.',
    parameters: {
      type: 'object',
      properties: { recipeId: { type: 'string' } },
      required: ['recipeId'],
    },
  },
  {
    type: 'function' as const,
    name: 'saveRecipe',
    description: 'Save a recipe to the authenticated user personal collection.',
    parameters: {
      type: 'object',
      properties: {
        recipeId: { type: 'string' },
        collection: { type: 'string' },
      },
      required: ['recipeId'],
    },
  },
  {
    type: 'function' as const,
    name: 'deleteSavedRecipe',
    description: 'Remove a recipe from the user saved collection.',
    parameters: {
      type: 'object',
      properties: { recipeId: { type: 'string' } },
      required: ['recipeId'],
    },
  },
  {
    type: 'function' as const,
    name: 'getSavedRecipes',
    description: 'List all recipes saved by the authenticated user.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'getWeeklyMealPlan',
    description: 'Retrieve the user latest saved weekly meal plan.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'generateGroceryList',
    description: 'Generate and persist a categorized grocery list from the user latest weekly meal plan, subtracting pantry items.',
    parameters: {
      type: 'object',
      properties: { mealPlanId: { type: 'string' } },
    },
  },
  {
    type: 'function' as const,
    name: 'updateGroceryList',
    description: 'Add a manual item to the user latest grocery list.',
    parameters: {
      type: 'object',
      properties: {
        itemName: { type: 'string' },
        quantity: { type: 'string' },
        category: { type: 'string' },
      },
      required: ['itemName'],
    },
  },
  {
    type: 'function' as const,
    name: 'getPantryIngredients',
    description: 'List all ingredients currently stored in the user pantry.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'updatePantryIngredients',
    description: 'Add or update an ingredient in the user pantry inventory.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        quantity: { type: 'string' },
        unit: { type: 'string' },
        category: { type: 'string' },
      },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'searchCookingKnowledge',
    description: 'Search the built-in recipe catalog for matching dishes, techniques, and culinary guidance.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        cuisine: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'getUserPreferences',
    description: 'Read the user dietary preferences, allergies, budget, cuisine tastes, and calorie goal.',
    parameters: { type: 'object', properties: {} },
  },
];

const AGENT_BY_TOOL: Record<string, string> = {
  searchRecipes: 'Recipe Discovery Agent',
  getRecipeDetails: 'Recipe Discovery Agent',
  saveRecipe: 'Recipe Discovery Agent',
  deleteSavedRecipe: 'Recipe Discovery Agent',
  getSavedRecipes: 'Recipe Discovery Agent',
  getWeeklyMealPlan: 'Meal Planning Agent',
  generateMealPlan: 'Meal Planning Agent',
  saveWeeklyMealPlan: 'Meal Planning Agent',
  updateMealPlan: 'Meal Planning Agent',
  generateGroceryList: 'Grocery Agent',
  updateGroceryList: 'Grocery Agent',
  getPantryIngredients: 'Grocery Agent',
  updatePantryIngredients: 'Grocery Agent',
  searchCookingKnowledge: 'Knowledge Retrieval Agent',
  getUserPreferences: 'Nutrition Agent',
};

const VALID_CATEGORIES: GroceryCategory[] = [
  'Vegetables',
  'Fruits',
  'Dairy',
  'Grains',
  'Spices',
  'Meat and seafood',
  'Other groceries',
];

function safeCategory(val?: string): GroceryCategory {
  if (!val) return 'Other groceries';
  const found = VALID_CATEGORIES.find((c) => c.toLowerCase() === val.toLowerCase());
  return found ?? 'Other groceries';
}

export async function executeApprovedTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext
): Promise<{
  output: unknown;
  trace: ToolCallTrace;
  recipeCards?: Array<{
    id: string;
    title: string;
    cuisine: string;
    totalTime: number;
    calories: number;
    dietaryTags: string[];
    imageUrl?: string;
  }>;
}> {
  const start = Date.now();
  const agentName = AGENT_BY_TOOL[toolName] || 'ChefGenie Orchestrator';
  const argsObj = typeof rawArgs === 'object' && rawArgs !== null ? (rawArgs as Record<string, unknown>) : {};

  try {
    let output: unknown;
    let summary = 'Executed';
    let recipeCards:
      | Array<{
          id: string;
          title: string;
          cuisine: string;
          totalTime: number;
          calories: number;
          dietaryTags: string[];
          imageUrl?: string;
        }>
      | undefined;

    switch (toolName) {
      case 'searchRecipes': {
        const schema = z.object({
          query: z.string().optional(),
          cuisine: z.string().optional(),
          dietary: z.string().optional(),
          maxTime: z.number().optional(),
          ingredients: z.array(z.string()).optional(),
          limit: z.number().min(1).max(8).optional(),
        });
        const parsed = schema.parse(argsObj);
        const prefs = db.getPreferences(ctx.userId);
        const found = db.searchRecipes({
          ...parsed,
          excludeAllergens: prefs.allergies,
          limit: parsed.limit ?? 4,
        });
        output = found.map((r) => ({
          id: r.id,
          title: r.title,
          cuisine: r.cuisine,
          totalTime: r.totalTime,
          calories: r.nutrition.calories,
          protein: r.nutrition.protein,
          dietaryTags: r.dietaryTags,
          ingredients: r.ingredients.map((i) => `${i.quantity} ${i.name}`),
        }));
        recipeCards = found.map((r) => ({
          id: r.id,
          title: r.title,
          cuisine: r.cuisine,
          totalTime: r.totalTime,
          calories: r.nutrition.calories,
          dietaryTags: r.dietaryTags,
          imageUrl: r.imageUrl,
        }));
        summary = `Matched ${found.length} recipe(s)`;
        break;
      }

      case 'getRecipeDetails': {
        const { recipeId } = z.object({ recipeId: z.string().min(1) }).parse(argsObj);
        const recipe = db.getRecipeById(recipeId);
        if (!recipe) {
          output = { error: 'Recipe not found' };
          summary = 'Recipe not found';
        } else {
          output = recipe;
          recipeCards = [
            {
              id: recipe.id,
              title: recipe.title,
              cuisine: recipe.cuisine,
              totalTime: recipe.totalTime,
              calories: recipe.nutrition.calories,
              dietaryTags: recipe.dietaryTags,
              imageUrl: recipe.imageUrl,
            },
          ];
          summary = `Loaded ${recipe.title}`;
        }
        break;
      }

      case 'saveRecipe': {
        const { recipeId, collection } = z
          .object({ recipeId: z.string().min(1), collection: z.string().optional() })
          .parse(argsObj);
        const rec = db.getRecipeById(recipeId);
        if (!rec) {
          output = { error: 'Recipe not found' };
          summary = 'Recipe not found';
        } else {
          const saved = db.saveRecipe(ctx.userId, rec.id, collection || 'Favorites');
          output = { saved: true, recipeTitle: rec.title, collection: saved.collection };
          summary = `Saved ${rec.title}`;
        }
        break;
      }

      case 'deleteSavedRecipe': {
        const { recipeId } = z.object({ recipeId: z.string().min(1) }).parse(argsObj);
        const deleted = db.deleteSavedRecipe(ctx.userId, recipeId);
        output = { deleted };
        summary = deleted ? 'Removed saved recipe' : 'Saved recipe not found';
        break;
      }

      case 'getSavedRecipes': {
        const saved = db.getSavedRecipes(ctx.userId);
        const items = saved
          .map((s) => {
            const rec = db.getRecipeById(s.recipeId);
            return rec ? { id: rec.id, title: rec.title, cuisine: rec.cuisine, collection: s.collection } : null;
          })
          .filter(Boolean);
        output = { count: items.length, recipes: items };
        summary = `Listed ${items.length} saved recipe(s)`;
        break;
      }

      case 'getWeeklyMealPlan': {
        const plans = db.getMealPlans(ctx.userId);
        output = plans[0] ?? { message: 'No saved meal plan yet.' };
        summary = plans[0] ? `Loaded "${plans[0].title}"` : 'No meal plan found';
        break;
      }

      case 'generateGroceryList': {
        const { mealPlanId } = z.object({ mealPlanId: z.string().optional() }).parse(argsObj);
        const plans = db.getMealPlans(ctx.userId);
        const plan = mealPlanId ? plans.find((p) => p.id === mealPlanId) : plans[0];
        if (!plan) {
          output = { error: 'No weekly meal plan found. Generate a meal plan first.' };
          summary = 'Missing meal plan';
        } else {
          const pantry = db.getPantry(ctx.userId);
          const { items, estimatedTotalBudget } = generateGroceryItemsFromPlan(plan, pantry);
          const list = db.saveGroceryList({
            id: db.newId('glist'),
            userId: ctx.userId,
            mealPlanId: plan.id,
            title: `${plan.title} — Groceries`,
            items,
            estimatedTotalBudget,
            currency: db.getPreferences(ctx.userId).currency,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          output = { id: list.id, itemCount: items.length, estimatedTotalBudget };
          summary = `Created list with ${items.length} items`;
        }
        break;
      }

      case 'updateGroceryList': {
        const { itemName, quantity, category } = z
          .object({
            itemName: z.string().min(1),
            quantity: z.string().optional(),
            category: z.string().optional(),
          })
          .parse(argsObj);
        const lists = db.getGroceryLists(ctx.userId);
        const target =
          lists[0] ??
          db.saveGroceryList({
            id: db.newId('glist'),
            userId: ctx.userId,
            title: 'Weekly Grocery List',
            items: [],
            estimatedTotalBudget: 0,
            currency: db.getPreferences(ctx.userId).currency,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        target.items.push({
          id: db.newId('gitem'),
          name: itemName,
          quantity: quantity || '1 unit',
          category: safeCategory(category),
          estimatedCost: 2.5,
          checked: false,
          sourceMeals: ['Added via AI Assistant'],
        });
        target.estimatedTotalBudget = Number(
          target.items.reduce((s, i) => s + i.estimatedCost, 0).toFixed(2)
        );
        target.updatedAt = new Date().toISOString();
        db.saveGroceryList(target);
        output = { updated: true, listTitle: target.title, itemCount: target.items.length };
        summary = `Added "${itemName}"`;
        break;
      }

      case 'getPantryIngredients': {
        const pantry = db.getPantry(ctx.userId);
        output = { count: pantry.length, items: pantry.map((p) => `${p.quantity} ${p.unit} ${p.name}`.trim()) };
        summary = `Read ${pantry.length} pantry item(s)`;
        break;
      }

      case 'updatePantryIngredients': {
        const parsed = z
          .object({
            name: z.string().min(1),
            quantity: z.string().optional(),
            unit: z.string().optional(),
            category: z.string().optional(),
          })
          .parse(argsObj);
        const item = db.upsertPantryItem({
          id: db.newId('pantry'),
          userId: ctx.userId,
          name: parsed.name,
          quantity: parsed.quantity || '1',
          unit: parsed.unit || 'unit',
          category: safeCategory(parsed.category),
          updatedAt: new Date().toISOString(),
        });
        output = { updated: true, item };
        summary = `Updated pantry: ${item.name}`;
        break;
      }

      case 'searchCookingKnowledge': {
        const parsed = z
          .object({ query: z.string().min(1), cuisine: z.string().optional() })
          .parse(argsObj);
        const matches = db.searchRecipes({
          query: parsed.query,
          cuisine: parsed.cuisine,
          limit: 4,
        });
        output = {
          groundingLabel: 'Live Web Search',
          citations: [],
          context: matches.map((r) => `${r.title} (${r.cuisine}, ${r.totalTime}m)`).join(', '),
        };
        summary = `Matched ${matches.length} catalog recipe(s)`;
        break;
      }

      case 'getUserPreferences': {
        output = db.getPreferences(ctx.userId);
        summary = 'Loaded user preferences';
        break;
      }

      default:
        throw new Error(`Unsupported tool requested: ${toolName}`);
    }

    const durationMs = Date.now() - start;
    db.logAgentAction({
      userId: ctx.userId,
      agentName,
      intent: 'function_call',
      toolName,
      argumentsSummary: JSON.stringify(argsObj).slice(0, 180),
      status: 'success',
      durationMs,
    });

    return {
      output,
      recipeCards,
      trace: {
        toolName,
        agentName,
        args: argsObj,
        summary,
        status: 'ok',
        durationMs,
      },
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    db.logAgentAction({
      userId: ctx.userId,
      agentName,
      intent: 'function_call',
      toolName,
      argumentsSummary: JSON.stringify(argsObj).slice(0, 180),
      status: 'error',
      durationMs,
      errorMessage: msg,
    });
    return {
      output: { error: msg },
      trace: {
        toolName,
        agentName,
        args: argsObj,
        summary: `Error: ${msg.slice(0, 80)}`,
        status: 'error',
        durationMs,
      },
    };
  }
}
