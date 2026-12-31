export type UserRole = 'student' | 'mentor' | 'admin';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  disabled?: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface UserPreferences {
  userId: string;
  dietaryPreference: string;
  cuisinePreferences: string[];
  allergies: string[];
  fitnessGoal: string;
  dailyCalorieTarget: number;
  maxCookingTime: number;
  weeklyBudget: number;
  currency: string;
  defaultServings: number;
  skillLevel: 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional';
  strictDocumentOnly?: boolean;
  strictDocumentId?: string | null;
  strictDocumentLocked?: boolean;
  activeTrainingDocumentId?: string | null;
  updatedAt?: string;
}

export type GroceryCategory =
  | 'Vegetables'
  | 'Fruits'
  | 'Dairy'
  | 'Grains'
  | 'Spices'
  | 'Meat and seafood'
  | 'Other groceries';

export interface Recipe {
  id: string;
  slug: string;
  title: string;
  description: string;
  cuisine: string;
  category: string;
  dietaryTags: string[];
  allergens: string[];
  prepTime: number;
  cookTime: number;
  totalTime: number;
  servings: number;
  difficulty: string;
  estimatedCostPerServing: number;
  imageUrl?: string;
  accentTone?: string;
  ingredients: Array<{ name: string; quantity: string; category?: GroceryCategory; optional?: boolean }>;
  instructions: string[];
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sodiumMg?: number;
    sourceLabel?: string;
  };
  tips: string[];
  ratingAvg: number;
  ratingCount: number;
  source: string;
}

export interface RecommendedRecipe {
  recipe: Recipe;
  matchReasons: string[];
  pantryMatches: string[];
  missingCount: number;
  score: number;
}

export interface Citation {
  documentId: string;
  documentName: string;
  pageNumber: number;
  section: string;
  chunkId: string;
  excerpt: string;
  score: number;
  scope: 'public' | 'user';
}

export interface ToolCallTrace {
  toolName: string;
  agentName: string;
  args: Record<string, unknown>;
  summary: string;
  status: 'ok' | 'error';
  durationMs: number;
}

export interface WebSource {
  url: string;
  title?: string;
  domain?: string;
}

export interface RecipeCardSummary {
  id: string;
  title: string;
  cuisine: string;
  totalTime: number;
  calories: number;
  dietaryTags: string[];
  imageUrl?: string;
  sourceUrl?: string;
  isWebRecipe?: boolean;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  summary: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  webSources?: WebSource[];
  followUps?: string[];
  recipeCards?: RecipeCardSummary[];
  toolTraces?: ToolCallTrace[];
  agentUsed?: string;
  groundingLabel?: string;
  createdAt: string;
}

export interface PlannedMeal {
  name: string;
  preparationTime: number;
  estimatedCalories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  ingredients: string[];
  instructions: string[];
  estimatedCost?: number;
}

export interface DayPlan {
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  meals: {
    breakfast: PlannedMeal;
    lunch: PlannedMeal;
    snacks: PlannedMeal;
    dinner: PlannedMeal;
  };
}

export interface MealPlan {
  id: string;
  title: string;
  weekStart: string;
  dietaryPreference: string;
  cuisinePreference: string;
  allergies: string[];
  servings: number;
  weeklyBudget: number;
  fitnessGoal: string;
  dailyCalorieTarget: number;
  weeklyPlan: DayPlan[];
  summary: {
    totalDays: number;
    avgDailyCalories: number;
    estimatedWeeklyCost: number;
    dietaryPreference: string;
    proteinFocus?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface GroceryItem {
  id: string;
  name: string;
  quantity: string;
  category: GroceryCategory;
  estimatedCost: number;
  checked: boolean;
  sourceMeals: string[];
  inPantry?: boolean;
}

export interface GroceryList {
  id: string;
  mealPlanId?: string;
  title: string;
  items: GroceryItem[];
  estimatedTotalBudget: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface PantryIngredient {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  category: GroceryCategory;
  expiryDate?: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  scope: 'public' | 'user';
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  cuisine: string;
  recipeCategory: string;
  dietaryTags: string[];
  status: string;
  ocrApplied: boolean;
  pageCount: number;
  chunkCount: number;
  trainedRecipeCount?: number;
  trainedRecipeTitles?: string[];
  embeddingModel: string;
  vectorDimension: number;
  rawTextPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface CheckpointSubmission {
  id: string;
  checkpointNumber: 1 | 2 | 3 | 4 | 5;
  title: string;
  description: string;
  studentName: string;
  status: 'Not Started' | 'In Progress' | 'Pending Verification' | 'Verified' | 'Needs Improvement';
  deliverables: string[];
  evidenceNotes: string;
  testResultsSummary: string;
  updatedAt: string;
  submittedAt?: string;
}

export interface MentorReview {
  id: string;
  checkpointNumber: 1 | 2 | 3 | 4 | 5;
  mentorName: string;
  decision: 'Verified' | 'Needs Improvement';
  comments: string;
  improvementSuggestions: string;
  createdAt: string;
}

export interface AgentExecutionLog {
  id: string;
  agentName: string;
  intent: string;
  toolName?: string;
  argumentsSummary?: string;
  status: 'success' | 'error';
  durationMs: number;
  errorMessage?: string;
  createdAt: string;
}

export interface SystemConfig {
  allowRegistration: boolean;
  defaultStrictDocumentOnly: boolean;
  activeTrainingDocumentId?: string | null;
  maxUploadMb: number;
  aiModel: string;
  maintenanceNotice: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  userName: string;
  userEmail: string;
  subject: string;
  category: 'Recipe Question' | 'Account & Access' | 'Bug Report' | 'Feature Request' | 'Broadcast Notice';
  status: 'Open' | 'In Review' | 'Resolved';
  message: string;
  adminReply?: string;
  repliedBy?: string;
  repliedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrainedRecipe {
  id: string;
  title: string;
  cuisine: string;
  category: string;
  prepTime: number;
  cookTime: number;
  servings: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  dietaryTags: string[];
  ingredients: string[];
  instructions: string[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityAuditLog {
  id: string;
  actorId?: string;
  actorEmail: string;
  category: 'auth' | 'user_management' | 'content' | 'config' | 'data_tools' | 'security';
  action: string;
  target?: string;
  status: 'success' | 'blocked';
  detail: string;
  createdAt: string;
}
