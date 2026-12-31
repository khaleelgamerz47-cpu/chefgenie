export type UserRole = 'student' | 'mentor' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  disabled?: boolean;
  createdAt: string;
  lastActiveAt: string;
}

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
  updatedAt: string;
}

export interface RecipeIngredient {
  name: string;
  quantity: string;
  unit?: string;
  category?: GroceryCategory;
  optional?: boolean;
}

export interface NutritionInfo {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodiumMg?: number;
  sugarG?: number;
  sourceLabel?: 'Reference Estimate' | 'AI Estimate';
}

export interface Recipe {
  id: string;
  slug: string;
  title: string;
  description: string;
  cuisine: string;
  category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Dessert' | 'Side';
  dietaryTags: string[];
  allergens: string[];
  prepTime: number;
  cookTime: number;
  totalTime: number;
  servings: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  estimatedCostPerServing: number;
  imageUrl?: string;
  accentTone?: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  nutrition: NutritionInfo;
  tips: string[];
  ratingAvg: number;
  ratingCount: number;
  source: string;
  createdAt: string;
}

export interface RecipeRating {
  id: string;
  recipeId: string;
  userId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface SavedRecipe {
  id: string;
  userId: string;
  recipeId: string;
  collection: string;
  notes: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  summary: string;
  lastInteractionId?: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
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

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  webSources?: WebSource[];
  followUps?: string[];
  recipeCards?: Array<{
    id: string;
    title: string;
    cuisine: string;
    totalTime: number;
    calories: number;
    dietaryTags: string[];
    imageUrl?: string;
    sourceUrl?: string;
    isWebRecipe?: boolean;
  }>;
  toolTraces?: ToolCallTrace[];
  agentUsed?: string;
  groundingLabel?:
    | 'Live Web Search'
    | 'Uploaded Documents'
    | 'Built-in Knowledge Base'
    | 'General AI Suggestion'
    | 'Mixed Sources';
  createdAt: string;
}

export interface PlannedMeal {
  name: string;
  recipeId?: string;
  preparationTime: number;
  estimatedCalories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  ingredients: string[];
  instructions: string[];
  estimatedCost?: number;
  dietaryNotes?: string;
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
  userId: string;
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

export type GroceryCategory =
  | 'Vegetables'
  | 'Fruits'
  | 'Dairy'
  | 'Grains'
  | 'Spices'
  | 'Meat and seafood'
  | 'Other groceries';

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
  userId: string;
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
  userId: string;
  name: string;
  quantity: string;
  unit: string;
  category: GroceryCategory;
  expiryDate?: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  userId: string | null; // null = public built-in knowledge
  scope: 'public' | 'user';
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  cuisine: string;
  recipeCategory: string;
  dietaryTags: string[];
  status: 'indexed' | 'processing' | 'error';
  ocrApplied: boolean;
  pageCount: number;
  chunkCount: number;
  trainedRecipeCount?: number;
  trainedRecipeTitles?: string[];
  embeddingModel: string;
  vectorDimension: number;
  errorMessage?: string;
  rawTextPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunkMetadata {
  chunkId: string;
  documentId: string;
  documentName: string;
  userId: string | null;
  scope: 'public' | 'user';
  pageNumber: number;
  section: string;
  cuisine: string;
  recipeCategory: string;
  dietaryTags: string[];
  text: string;
  tokenEstimate: number;
  createdAt: string;
}

export interface AgentExecutionLog {
  id: string;
  userId: string;
  agentName: string;
  intent: string;
  toolName?: string;
  argumentsSummary?: string;
  status: 'success' | 'error';
  durationMs: number;
  errorMessage?: string;
  createdAt: string;
}

export type CheckpointStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Pending Verification'
  | 'Verified'
  | 'Needs Improvement';

export interface CheckpointSubmission {
  id: string;
  checkpointNumber: 1 | 2 | 3 | 4 | 5;
  title: string;
  description: string;
  studentId: string;
  studentName: string;
  status: CheckpointStatus;
  deliverables: string[];
  evidenceNotes: string;
  testResultsSummary: string;
  updatedAt: string;
  submittedAt?: string;
}

export interface MentorReview {
  id: string;
  checkpointNumber: 1 | 2 | 3 | 4 | 5;
  submissionId: string;
  mentorId: string;
  mentorName: string;
  decision: 'Verified' | 'Needs Improvement';
  comments: string;
  improvementSuggestions: string;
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

export interface DatabaseSchema {
  users: User[];
  recipes: Recipe[];
  trainedRecipes?: TrainedRecipe[];
  conversations: Conversation[];
  messages: ChatMessage[];
  userPreferences: UserPreferences[];
  savedRecipes: SavedRecipe[];
  mealPlans: MealPlan[];
  groceryLists: GroceryList[];
  pantryIngredients: PantryIngredient[];
  documents: KnowledgeDocument[];
  documentChunksMetadata: DocumentChunkMetadata[];
  recipeRatings: RecipeRating[];
  agentExecutionLogs: AgentExecutionLog[];
  checkpointSubmissions: CheckpointSubmission[];
  mentorReviews: MentorReview[];
  systemConfig?: SystemConfig;
  supportTickets?: SupportTicket[];
  securityAuditLogs?: SecurityAuditLog[];
  adminBootstrap: {
    claimed: boolean;
    claimedAt?: string;
    adminEmail?: string;
  };
}
