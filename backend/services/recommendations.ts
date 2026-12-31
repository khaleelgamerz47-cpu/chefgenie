import type { Recipe } from '../types.ts';
import { db } from './db.ts';

export interface RecommendedRecipe {
  recipe: Recipe;
  matchReasons: string[];
  pantryMatches: string[];
  missingCount: number;
  score: number;
}

/**
 * Hybrid recommendation engine combining:
 * 1. Content-based preference alignment (dietary, cuisine, cooking time, budget)
 * 2. Pantry ingredient overlap score
 * 3. Collaborative/interaction boost from saved recipes & ratings
 * 4. Strict exclusion of any declared user allergens
 */
export function getPersonalizedRecommendations(userId: string, limit = 8): RecommendedRecipe[] {
  const prefs = db.getPreferences(userId);
  const pantry = db.getPantry(userId);
  const savedIds = new Set(db.getSavedRecipes(userId).map((s) => s.recipeId));
  const ratings = db.getUserRatings(userId);
  const likedCuisines = new Set<string>(prefs.cuisinePreferences.map((c) => c.toLowerCase()));

  for (const r of ratings) {
    if (r.rating >= 4) {
      const rec = db.getRecipeById(r.recipeId);
      if (rec) likedCuisines.add(rec.cuisine.toLowerCase());
    }
  }

  const allergensLower = prefs.allergies.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const dietLower = prefs.dietaryPreference.trim().toLowerCase();
  const pantryLower = pantry.map((p) => p.name.trim().toLowerCase()).filter(Boolean);

  const scored: RecommendedRecipe[] = [];

  for (const recipe of db.getRecipes()) {
    // Hard allergy exclusion rule
    if (allergensLower.length > 0) {
      const hasAllergen = recipe.allergens.some((a) => allergensLower.includes(a.toLowerCase()));
      if (hasAllergen) continue;
    }

    let score = recipe.ratingAvg * 10;
    const matchReasons: string[] = [];

    if (dietLower && dietLower !== 'none' && dietLower !== 'omnivore') {
      const fitsDiet = recipe.dietaryTags.some((t) => t.toLowerCase().includes(dietLower));
      if (fitsDiet) {
        score += 24;
        matchReasons.push(`Fits ${prefs.dietaryPreference} preference`);
      } else {
        score -= 22;
      }
    }

    if (likedCuisines.has(recipe.cuisine.toLowerCase())) {
      score += 18;
      matchReasons.push(`Preferred ${recipe.cuisine} cuisine`);
    }

    if (recipe.totalTime <= prefs.maxCookingTime) {
      score += 12;
      matchReasons.push(`Ready in ${recipe.totalTime} min`);
    }

    const dailyBudget = prefs.weeklyBudget / 14;
    if (recipe.estimatedCostPerServing <= dailyBudget) {
      score += 8;
      matchReasons.push('Within target meal budget');
    }

    const pantryMatches: string[] = [];
    for (const ing of recipe.ingredients) {
      const nameLower = ing.name.toLowerCase();
      if (pantryLower.some((pn) => nameLower.includes(pn) || pn.includes(nameLower))) {
        pantryMatches.push(ing.name);
      }
    }
    if (pantryMatches.length > 0) {
      score += Math.min(24, pantryMatches.length * 6);
      matchReasons.push(`${pantryMatches.length} pantry ingredient${pantryMatches.length > 1 ? 's' : ''} ready`);
    }

    if (savedIds.has(recipe.id)) {
      score += 6;
      matchReasons.push('Saved in your collection');
    }

    if (matchReasons.length === 0) {
      matchReasons.push(`Highly rated ${recipe.cuisine} dish`);
    }

    scored.push({
      recipe,
      matchReasons,
      pantryMatches,
      missingCount: Math.max(0, recipe.ingredients.length - pantryMatches.length),
      score: Number(score.toFixed(1)),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
