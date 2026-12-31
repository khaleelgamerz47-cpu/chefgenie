import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  FileText,
  FileUp,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type {
  AgentExecutionLog,
  CheckpointSubmission,
  KnowledgeDocument,
  MentorReview,
  Recipe,
  SafeUser,
  SecurityAuditLog,
  SupportTicket,
  SystemConfig,
  TrainedRecipe,
  UserRole,
} from '../types.ts';

type AdminSection = 'overview' | 'users' | 'content' | 'support' | 'config' | 'audit';

interface AdminStats {
  totalUsers: number;
  adminUsers: number;
  disabledUsers: number;
  totalRecipes: number;
  adminTrainedRecipes?: number;
  adminTrainedDocs?: number;
  totalConversations: number;
  totalMessages: number;
  totalMealPlans: number;
  totalGroceryLists: number;
  totalDocuments: number;
  publicDocuments: number;
  userDocuments: number;
  totalChunks: number;
  totalAgentRuns: number;
  agentErrors: number;
  openTickets: number;
  totalTickets: number;
  verifiedCheckpoints: number;
  storageMode: string;
  vectorMode: string;
  geminiConfigured?: boolean;
  activeModel?: string;
  embeddingModel?: string;
}

interface AdminUserRow extends SafeUser {
  conversations: number;
  documents: number;
  mealPlans: number;
  savedRecipes: number;
}

interface ConversationMetaRow {
  id: string;
  title: string;
  userName: string;
  userEmail: string;
  messageCount: number;
  summary: string;
  updatedAt: string;
}

interface SecurityPosture {
  geminiKeyConfigured: boolean;
  geminiServerSideOnly: boolean;
  passwordHashing: string;
  sessionSigning: string;
  helmetSecurityHeaders: boolean;
  adminSetupLocked: boolean;
  allowRegistration: boolean;
  defaultStrictDocumentOnly: boolean;
  adminCount: number;
  disabledCount: number;
}

const SEED_DOC_IDS = new Set([
  'doc-indian-guide',
  'doc-traditional-rice',
  'doc-substitutions',
  'doc-nutrition-ref',
]);

const SECTIONS: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users & Accounts', icon: Users },
  { id: 'content', label: 'Content & Catalog', icon: BookOpen },
  { id: 'support', label: 'Support & Messaging', icon: MessageSquare },
  { id: 'config', label: 'Config & Data Tools', icon: Settings },
  { id: 'audit', label: 'Audit & Security', icon: Lock },
];

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminMentorPage() {
  const { user } = useAuth();
  const { notify } = useToast();

  const isAdmin = user?.role === 'admin';
  const [section, setSection] = useState<AdminSection>('overview');

  // Overview + Checkpoints
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [checkpoints, setCheckpoints] = useState<CheckpointSubmission[]>([]);
  const [reviews, setReviews] = useState<MentorReview[]>([]);
  const [activeCp, setActiveCp] = useState<number | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'Verified' | 'Needs Improvement'>('Verified');
  const [reviewComments, setReviewComments] = useState('');
  const [reviewSuggestions, setReviewSuggestions] = useState('');

  // Users & Accounts
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Content & Catalog + Chatbot Recipe Training
  const [contentTab, setContentTab] = useState<'trained' | 'documents' | 'recipes'>('trained');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [trainedRecipes, setTrainedRecipes] = useState<TrainedRecipe[]>([]);
  const [trainingSummary, setTrainingSummary] = useState<{
    adminTrainedRecipes: number;
    adminTrainedDocs: number;
    activeTrainingDocNames: string[];
    trainedRecipeTitles: string[];
  }>({
    adminTrainedRecipes: 0,
    adminTrainedDocs: 0,
    activeTrainingDocNames: [],
    trainedRecipeTitles: [],
  });
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [contentSearch, setContentSearch] = useState('');
  const [showAddRecipe, setShowAddRecipe] = useState(false);
  const [confirmDeleteRecipeId, setConfirmDeleteRecipeId] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const [confirmDeleteTrainedId, setConfirmDeleteTrainedId] = useState<string | null>(null);
  const [editingTrainedId, setEditingTrainedId] = useState<string | null>(null);
  const [savingTrained, setSavingTrained] = useState(false);
  const [trainedForm, setTrainedForm] = useState({
    title: '',
    cuisine: 'Indian',
    category: 'Main Course',
    prepTime: 10,
    cookTime: 20,
    servings: 2,
    difficulty: 'Easy' as 'Easy' | 'Medium' | 'Hard',
    dietaryTags: 'Vegetarian',
    ingredientsText: '',
    instructionsText: '',
    notes: '',
  });
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteCuisine, setPasteCuisine] = useState('Custom');
  const [pasteRawText, setPasteRawText] = useState('');
  const [savingPaste, setSavingPaste] = useState(false);
  const [recipeForm, setRecipeForm] = useState({
    title: '',
    description: '',
    cuisine: 'Global',
    category: 'Dinner' as 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Dessert' | 'Side',
    dietaryTags: 'Vegetarian',
    prepTime: 15,
    cookTime: 25,
    servings: 2,
    difficulty: 'Easy' as 'Easy' | 'Medium' | 'Hard',
    calories: 420,
    ingredientsText: '',
    instructionsText: '',
    trainInChatbot: true,
  });
  const [docUploadTitle, setDocUploadTitle] = useState('');
  const [docUploadCuisine, setDocUploadCuisine] = useState('Global');
  const [docUploadFile, setDocUploadFile] = useState<File | null>(null);
  const [docUploading, setDocUploading] = useState(false);

  // Support & Messaging
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [conversations, setConversations] = useState<ConversationMetaRow[]>([]);
  const [ticketFilter, setTicketFilter] = useState<'All' | 'Open' | 'In Review' | 'Resolved'>('All');
  const [newMessageForm, setNewMessageForm] = useState({
    subject: '',
    category: 'Broadcast Notice' as SupportTicket['category'],
    message: '',
  });
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Config & Data Tools
  const [sysConfig, setSysConfig] = useState<SystemConfig>({
    allowRegistration: true,
    defaultStrictDocumentOnly: true,
    activeTrainingDocumentId: null,
    maxUploadMb: 12,
    aiModel: 'gemini-3.5-flash-lite',
    maintenanceNotice: '',
    updatedAt: '',
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [lastToolOutput, setLastToolOutput] = useState<string>('');

  // Audit Logs & Security
  const [securityLogs, setSecurityLogs] = useState<SecurityAuditLog[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentExecutionLog[]>([]);
  const [securityPosture, setSecurityPosture] = useState<SecurityPosture | null>(null);
  const [auditView, setAuditView] = useState<'security' | 'agent'>('security');
  const [auditSearch, setAuditSearch] = useState('');

  const loadOverview = async () => {
    if (!isAdmin) return;
    try {
      const [adminRes, cpRes] = await Promise.all([
        apiRequest<{
          stats: AdminStats;
          logs: AgentExecutionLog[];
          securityLogs: SecurityAuditLog[];
          config: SystemConfig;
        }>('/api/admin/stats'),
        apiRequest<{ checkpoints: CheckpointSubmission[]; reviews: MentorReview[] }>('/api/checkpoints'),
      ]);
      setStats(adminRes.stats);
      setAgentLogs(adminRes.logs);
      setSecurityLogs(adminRes.securityLogs);
      setSysConfig(adminRes.config);
      setCheckpoints(cpRes.checkpoints);
      setReviews(cpRes.reviews);
    } catch {
      // ignore initial auth race
    }
  };

  const loadUsers = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsersList(res.users);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load users', 'error');
    }
  };

  const loadContent = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<{
        recipes: Recipe[];
        trainedRecipes: TrainedRecipe[];
        documents: KnowledgeDocument[];
        trainingSummary: {
          adminTrainedRecipes: number;
          adminTrainedDocs: number;
          activeTrainingDocNames: string[];
          trainedRecipeTitles: string[];
        };
      }>('/api/admin/content');
      setRecipes(res.recipes);
      setTrainedRecipes(res.trainedRecipes ?? []);
      setDocuments(res.documents);
      if (res.trainingSummary) setTrainingSummary(res.trainingSummary);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load content catalog', 'error');
    }
  };

  const loadSupport = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<{ tickets: SupportTicket[]; conversations: ConversationMetaRow[] }>(
        '/api/admin/support'
      );
      setTickets(res.tickets);
      setConversations(res.conversations);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load support items', 'error');
    }
  };

  const loadAudit = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<{
        securityLogs: SecurityAuditLog[];
        agentLogs: AgentExecutionLog[];
        securityPosture: SecurityPosture;
      }>('/api/admin/audit');
      setSecurityLogs(res.securityLogs);
      setAgentLogs(res.agentLogs);
      setSecurityPosture(res.securityPosture);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load audit logs', 'error');
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    if (section === 'overview') loadOverview();
    else if (section === 'users') loadUsers();
    else if (section === 'content') loadContent();
    else if (section === 'support') loadSupport();
    else if (section === 'config') loadOverview();
    else if (section === 'audit') loadAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, isAdmin]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [usersList, userSearch, userRoleFilter]);

  const filteredRecipes = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
    );
  }, [recipes, contentSearch]);

  const filteredDocs = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        d.cuisine.toLowerCase().includes(q)
    );
  }, [documents, contentSearch]);

  const filteredTrainedRecipes = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return trainedRecipes;
    return trainedRecipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
    );
  }, [trainedRecipes, contentSearch]);

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'All') return tickets;
    return tickets.filter((t) => t.status === ticketFilter);
  }, [tickets, ticketFilter]);

  const filteredSecurityLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return securityLogs;
    return securityLogs.filter(
      (l) =>
        l.actorEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q) ||
        (l.target || '').toLowerCase().includes(q)
    );
  }, [securityLogs, auditSearch]);

  const filteredAgentLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return agentLogs;
    return agentLogs.filter(
      (l) =>
        l.agentName.toLowerCase().includes(q) ||
        (l.toolName || '').toLowerCase().includes(q) ||
        l.intent.toLowerCase().includes(q) ||
        (l.errorMessage || l.argumentsSummary || '').toLowerCase().includes(q)
    );
  }, [agentLogs, auditSearch]);

  // Handlers
  const handleMentorReview = async (cpNum: number) => {
    try {
      await apiRequest(`/api/checkpoints/${cpNum}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision: reviewDecision,
          comments: reviewComments,
          improvementSuggestions: reviewSuggestions,
        }),
      });
      setActiveCp(null);
      setReviewComments('');
      setReviewSuggestions('');
      loadOverview();
      notify(`Checkpoint ${cpNum} marked ${reviewDecision}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review failed', 'error');
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      notify('User role updated.', 'success');
      loadUsers();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Role update failed', 'error');
    }
  };

  const handleToggleUserStatus = async (u: AdminUserRow) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ disabled: !u.disabled }),
      });
      notify(u.disabled ? `Re-enabled ${u.email}.` : `Suspended ${u.email}.`, 'success');
      loadUsers();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      await apiRequest(`/api/admin/users/${userId}`, { method: 'DELETE' });
      setConfirmDeleteUserId(null);
      notify('Account deleted.', 'success');
      loadUsers();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleCreateRecipe = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const dietaryTags = recipeForm.dietaryTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await apiRequest('/api/admin/recipes', {
        method: 'POST',
        body: JSON.stringify({
          title: recipeForm.title,
          description: recipeForm.description,
          cuisine: recipeForm.cuisine,
          category: recipeForm.category,
          dietaryTags,
          prepTime: Number(recipeForm.prepTime),
          cookTime: Number(recipeForm.cookTime),
          servings: Number(recipeForm.servings),
          difficulty: recipeForm.difficulty,
          calories: Number(recipeForm.calories),
          ingredientsText: recipeForm.ingredientsText,
          instructionsText: recipeForm.instructionsText,
          trainInChatbot: recipeForm.trainInChatbot,
        }),
      });
      setShowAddRecipe(false);
      setRecipeForm({
        ...recipeForm,
        title: '',
        description: '',
        ingredientsText: '',
        instructionsText: '',
        trainInChatbot: true,
      });
      notify(
        recipeForm.trainInChatbot
          ? 'Catalog recipe added and trained in chatbot.'
          : 'Catalog recipe added.',
        'success'
      );
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create recipe', 'error');
    }
  };

  const handleDeleteRecipe = async (recipeId: string) => {
    try {
      await apiRequest(`/api/admin/recipes/${recipeId}`, { method: 'DELETE' });
      setConfirmDeleteRecipeId(null);
      notify('Recipe removed from catalog.', 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete recipe failed', 'error');
    }
  };

  const handleUploadPublicDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!docUploadFile) {
      notify('Choose a file first (TXT, MD, CSV, DOCX, PDF, or image).', 'error');
      return;
    }
    setDocUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', docUploadFile);
      fd.append('scope', 'public');
      if (docUploadTitle.trim()) fd.append('title', docUploadTitle.trim());
      if (docUploadCuisine.trim()) fd.append('cuisine', docUploadCuisine.trim());
      await apiRequest('/api/knowledge/upload', { method: 'POST', body: fd });
      setDocUploadFile(null);
      setDocUploadTitle('');
      notify('Public knowledge document uploaded and indexed.', 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Document upload failed', 'error');
    } finally {
      setDocUploading(false);
    }
  };

  const handleReindexDoc = async (docId: string) => {
    try {
      const res = await apiRequest<{ reindexedChunks: number }>(`/api/knowledge/documents/${docId}/reindex`, {
        method: 'POST',
      });
      notify(`Re-indexed ${res.reindexedChunks} chunks.`, 'success');
      loadContent();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Re-index failed', 'error');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await apiRequest(`/api/knowledge/documents/${docId}`, { method: 'DELETE' });
      setConfirmDeleteDocId(null);
      notify('Document removed.', 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete document failed', 'error');
    }
  };

  const resetTrainedForm = () => {
    setEditingTrainedId(null);
    setTrainedForm({
      title: '',
      cuisine: 'Indian',
      category: 'Main Course',
      prepTime: 10,
      cookTime: 20,
      servings: 2,
      difficulty: 'Easy',
      dietaryTags: 'Vegetarian',
      ingredientsText: '',
      instructionsText: '',
      notes: '',
    });
  };

  const handleSaveTrainedRecipe = async (e: FormEvent) => {
    e.preventDefault();
    setSavingTrained(true);
    try {
      const dietaryTags = trainedForm.dietaryTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const payload = {
        title: trainedForm.title,
        cuisine: trainedForm.cuisine,
        category: trainedForm.category,
        prepTime: Number(trainedForm.prepTime),
        cookTime: Number(trainedForm.cookTime),
        servings: Number(trainedForm.servings),
        difficulty: trainedForm.difficulty,
        dietaryTags,
        ingredientsText: trainedForm.ingredientsText,
        instructionsText: trainedForm.instructionsText,
        notes: trainedForm.notes,
      };
      if (editingTrainedId) {
        await apiRequest(`/api/admin/training/recipes/${editingTrainedId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify(`Updated & retrained "${trainedForm.title}" for all users.`, 'success');
      } else {
        await apiRequest('/api/admin/training/recipes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(`Trained chatbot with "${trainedForm.title}" for all users.`, 'success');
      }
      resetTrainedForm();
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not train recipe', 'error');
    } finally {
      setSavingTrained(false);
    }
  };

  const handleEditTrainedRecipe = (r: TrainedRecipe) => {
    setEditingTrainedId(r.id);
    setTrainedForm({
      title: r.title,
      cuisine: r.cuisine,
      category: r.category,
      prepTime: r.prepTime,
      cookTime: r.cookTime,
      servings: r.servings,
      difficulty: r.difficulty,
      dietaryTags: r.dietaryTags.join(', '),
      ingredientsText: r.ingredients.join('\n'),
      instructionsText: r.instructions.join('\n'),
      notes: r.notes || '',
    });
  };

  const handleDeleteTrainedRecipe = async (id: string) => {
    try {
      await apiRequest(`/api/admin/training/recipes/${id}`, { method: 'DELETE' });
      setConfirmDeleteTrainedId(null);
      if (editingTrainedId === id) resetTrainedForm();
      notify('Removed recipe from chatbot training.', 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove trained recipe', 'error');
    }
  };

  const handleTrainPastedText = async (e: FormEvent) => {
    e.preventDefault();
    if (!pasteTitle.trim() || pasteRawText.trim().length < 20) {
      notify('Enter a title and at least 20 characters of recipe or Q&A training text.', 'error');
      return;
    }
    setSavingPaste(true);
    try {
      await apiRequest('/api/admin/training/text', {
        method: 'POST',
        body: JSON.stringify({
          title: pasteTitle.trim(),
          cuisine: pasteCuisine.trim() || 'Custom',
          rawText: pasteRawText.trim(),
        }),
      });
      setPasteTitle('');
      setPasteRawText('');
      notify('Indexed training text and shared it with all users.', 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not index training text', 'error');
    } finally {
      setSavingPaste(false);
    }
  };

  const handlePromoteCatalogRecipe = async (r: Recipe) => {
    try {
      await apiRequest('/api/admin/training/recipes', {
        method: 'POST',
        body: JSON.stringify({
          title: r.title,
          cuisine: r.cuisine,
          category: r.category,
          prepTime: r.prepTime,
          cookTime: r.cookTime,
          servings: r.servings,
          difficulty: (r.difficulty === 'Medium' || r.difficulty === 'Hard' ? r.difficulty : 'Easy'),
          dietaryTags: r.dietaryTags,
          ingredientsText: r.ingredients.map((i) => `${i.quantity} ${i.name}`.trim()).join('\n'),
          instructionsText: r.instructions.join('\n'),
          notes: r.description,
        }),
      });
      notify(`Trained chatbot with "${r.title}".`, 'success');
      loadContent();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not train catalog recipe', 'error');
    }
  };

  const handlePostSupport = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/support', {
        method: 'POST',
        body: JSON.stringify(newMessageForm),
      });
      setNewMessageForm({ subject: '', category: 'Broadcast Notice', message: '' });
      notify('Message published.', 'success');
      loadSupport();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to publish message', 'error');
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    patch: { status?: SupportTicket['status']; adminReply?: string }
  ) => {
    try {
      await apiRequest(`/api/admin/support/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (patch.adminReply !== undefined) {
        setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      }
      notify('Support ticket updated.', 'success');
      loadSupport();
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update ticket', 'error');
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await apiRequest<{ config: SystemConfig }>('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          allowRegistration: sysConfig.allowRegistration,
          defaultStrictDocumentOnly: sysConfig.defaultStrictDocumentOnly,
          activeTrainingDocumentId: sysConfig.activeTrainingDocumentId ?? null,
          maxUploadMb: Number(sysConfig.maxUploadMb),
          aiModel: sysConfig.aiModel,
          maintenanceNotice: sysConfig.maintenanceNotice,
        }),
      });
      setSysConfig(res.config);
      notify('System configuration saved.', 'success');
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save configuration', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePinTrainingDoc = async (docId: string | null) => {
    try {
      const res = await apiRequest<{ config: SystemConfig }>('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          allowRegistration: sysConfig.allowRegistration,
          defaultStrictDocumentOnly: sysConfig.defaultStrictDocumentOnly,
          activeTrainingDocumentId: docId,
          maxUploadMb: Number(sysConfig.maxUploadMb),
          aiModel: sysConfig.aiModel,
          maintenanceNotice: sysConfig.maintenanceNotice,
        }),
      });
      setSysConfig(res.config);
      notify(
        docId
          ? 'Pinned this document as the active chatbot source for all users.'
          : 'Unpinned single doc — chatbot now uses all Admin-uploaded training documents.',
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update active training document', 'error');
    }
  };

  const handleExportSnapshot = async () => {
    setRunningTool('export');
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/admin/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chefgenie-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setLastToolOutput('Exported sanitized workspace JSON snapshot (password hashes excluded).');
      notify('Backup JSON downloaded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setRunningTool(null);
    }
  };

  const handleRunTool = async (
    key: string,
    endpoint: string,
    formatMessage: (res: Record<string, unknown>) => string
  ) => {
    setRunningTool(key);
    try {
      const res = await apiRequest<Record<string, unknown>>(endpoint, { method: 'POST' });
      const msg = formatMessage(res);
      setLastToolOutput(msg);
      notify(msg, 'success');
      loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Tool action failed', 'error');
    } finally {
      setRunningTool(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-lg mx-auto mt-10">
        <ShieldCheck className="h-8 w-8 mx-auto text-slate-400 mb-3" />
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          Admin access required
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          This panel is restricted to administrator accounts only.
        </p>
        <Link
          to="/app"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + 6-section switcher */}
      <div className="space-y-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Admin Panel
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Platform operations, user governance, recipe catalog management, support, settings, and security logs.
            </p>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
            Signed in as {user?.email}
          </p>
        </div>

        <nav
          aria-label="Admin sections"
          className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1"
        >
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {s.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* 1. OVERVIEW / HOME DASHBOARD */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Users / Admins</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stats?.totalUsers ?? 0} / {stats?.adminUsers ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.disabledUsers ?? 0} suspended
              </p>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">Chatbot Trained Recipes</p>
                <button
                  type="button"
                  onClick={() => {
                    setSection('content');
                    setContentTab('trained');
                  }}
                  className="text-[11px] font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                >
                  Train Recipes →
                </button>
              </div>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stats?.adminTrainedRecipes ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.adminTrainedDocs ?? 0} active training doc(s) · {stats?.totalChunks ?? 0} chunks
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Chats / Open Tickets</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stats?.totalConversations ?? 0} / {stats?.openTickets ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.totalMessages ?? 0} messages · {stats?.totalMealPlans ?? 0} plans
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Agent Runs / Errors</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stats?.totalAgentRuns ?? 0} / {stats?.agentErrors ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.verifiedCheckpoints ?? 0}/5 checkpoints verified
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* System & Runtime Summary */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Platform Runtime & Engines
              </h3>
              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Active AI Model</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100">{stats?.activeModel || sysConfig.aiModel}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Embedding Model</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100">{stats?.embeddingModel || 'gemini-embedding-001'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Storage Backend</dt>
                  <dd className="text-slate-900 dark:text-slate-100">{stats?.storageMode || 'Persistent JSON DataStore'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Vector Search</dt>
                  <dd className="text-slate-900 dark:text-slate-100">{stats?.vectorMode || 'Hybrid BM25 + Cosine RRF'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Strict Document Chat Default</dt>
                  <dd className="text-slate-900 dark:text-slate-100">
                    {sysConfig.defaultStrictDocumentOnly ? 'Enabled' : 'Disabled'} · Public Registration:{' '}
                    {sysConfig.allowRegistration ? 'Open' : 'Paused'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Recent Security Events */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent Admin & Auth Activity
                </h3>
                <button
                  type="button"
                  onClick={() => setSection('audit')}
                  className="text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                >
                  Full audit log →
                </button>
              </div>
              {securityLogs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No security events recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {securityLogs.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {ev.action} · <span className="font-normal text-slate-500">{ev.actorEmail}</span>
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 truncate">{ev.detail}</p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] ${
                          ev.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Checkpoints Verification Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Milestone Verification Checkpoints
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {checkpoints.map((cp) => {
                const cpReviews = reviews.filter((r) => r.checkpointNumber === cp.checkpointNumber);
                const isOpen = activeCp === cp.checkpointNumber;
                const statusTone =
                  cp.status === 'Verified'
                    ? 'text-emerald-800 dark:text-emerald-400'
                    : cp.status === 'Needs Improvement'
                      ? 'text-red-700 dark:text-red-400'
                      : cp.status === 'Pending Verification'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400';
                return (
                  <div key={cp.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className={`text-xs font-medium ${statusTone}`}>
                          Checkpoint {cp.checkpointNumber} · {cp.status}
                        </p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cp.title.replace(/^Checkpoint \d+:\s*/, '')}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{cp.evidenceNotes}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveCp(isOpen ? null : cp.checkpointNumber)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start"
                      >
                        {isOpen ? 'Close' : 'Review'}
                      </button>
                    </div>
                    {cpReviews.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Latest review ({cpReviews[cpReviews.length - 1].mentorName}):{' '}
                        {cpReviews[cpReviews.length - 1].comments}
                      </p>
                    )}
                    {isOpen && (
                      <div className="pt-3 space-y-2 max-w-xl">
                        <select
                          value={reviewDecision}
                          onChange={(e) => setReviewDecision(e.target.value as 'Verified' | 'Needs Improvement')}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="Verified">Approve (Verified)</option>
                          <option value="Needs Improvement">Needs Improvement</option>
                        </select>
                        <textarea
                          rows={2}
                          value={reviewComments}
                          onChange={(e) => setReviewComments(e.target.value)}
                          placeholder="Review notes..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={reviewSuggestions}
                          onChange={(e) => setReviewSuggestions(e.target.value)}
                          placeholder="Optional suggestions..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleMentorReview(cp.checkpointNumber)}
                          className="rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
                        >
                          Save Decision
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. USERS & ACCOUNTS */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="all">All roles ({usersList.length})</option>
                <option value="admin">Admins</option>
                <option value="mentor">Mentors</option>
                <option value="student">Standard users</option>
              </select>
              <button
                type="button"
                onClick={loadUsers}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-5">User</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Activity</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Last Active</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === user?.id;
                    const confirming = confirmDeleteUserId === u.id;
                    return (
                      <tr key={u.id}>
                        <td className="py-3 px-5">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {u.name} {isSelf && <span className="text-emerald-700 dark:text-emerald-400">· You</span>}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 font-mono">{u.email}</p>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                            className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="student">User</option>
                            <option value="mentor">Mentor</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {u.conversations} chats · {u.documents} docs · {u.mealPlans} plans
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={
                              u.disabled
                                ? 'text-red-700 dark:text-red-400 font-medium'
                                : 'text-emerald-700 dark:text-emerald-400 font-medium'
                            }
                          >
                            {u.disabled ? 'Suspended' : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatShortDate(u.lastActiveAt)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u)}
                                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {u.disabled ? 'Enable' : 'Suspend'}
                              </button>
                              {confirming ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u.id)}
                                    className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUserId(null)}
                                    className="text-xs text-slate-500 hover:underline"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(u.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/50 px-2.5 py-1 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  Delete
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. CONTENT & CATALOG + CHATBOT TRAINING */}
      {section === 'content' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setContentTab('trained')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium border ${
                  contentTab === 'trained'
                    ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Train Chatbot Recipes ({trainingSummary.adminTrainedRecipes})
              </button>
              <button
                type="button"
                onClick={() => setContentTab('documents')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium border ${
                  contentTab === 'documents'
                    ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Training Documents ({documents.length})
              </button>
              <button
                type="button"
                onClick={() => setContentTab('recipes')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium border ${
                  contentTab === 'recipes'
                    ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                Browse Catalog ({recipes.length})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  placeholder="Filter..."
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              {contentTab === 'recipes' && (
                <button
                  type="button"
                  onClick={() => setShowAddRecipe((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {showAddRecipe ? 'Close Form' : 'Add Catalog Recipe'}
                </button>
              )}
            </div>
          </div>

          {contentTab === 'trained' && (
            <div className="space-y-5">
              {/* Live Chatbot Training Enforcement Summary */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-900 dark:text-emerald-300">
                    Chatbot Grounding: {sysConfig.defaultStrictDocumentOnly ? 'Trained-Content Only Enforced (All Users)' : 'Open AI Mode (Change in Config)'}
                  </p>
                  <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {trainingSummary.adminTrainedRecipes} Trained Recipe(s) Across {trainingSummary.adminTrainedDocs} Active Source(s)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    Every recipe you add here or upload via Training Documents is shared with all users. Anything not trained here is strictly refused by the chatbot.
                  </p>
                </div>
                <Link
                  to="/app/chat"
                  className="inline-flex items-center justify-center rounded-lg border border-emerald-700 dark:border-emerald-600 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap self-start"
                >
                  Test Chatbot →
                </Link>
              </div>

              {/* Train / Edit Recipe Form */}
              <form
                onSubmit={handleSaveTrainedRecipe}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {editingTrainedId ? `Edit Trained Recipe: ${trainedForm.title}` : 'Train New Recipe in Chatbot'}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Add exact ingredients and steps so the chatbot answers users only with what you teach it.
                    </p>
                  </div>
                  {editingTrainedId && (
                    <button
                      type="button"
                      onClick={resetTrainedForm}
                      className="text-xs text-slate-600 dark:text-slate-400 hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Recipe Title
                    <input
                      required
                      type="text"
                      value={trainedForm.title}
                      onChange={(e) => setTrainedForm({ ...trainedForm, title: e.target.value })}
                      placeholder="e.g. Veg Manchurian (Dry)"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Cuisine
                    <input
                      required
                      type="text"
                      value={trainedForm.cuisine}
                      onChange={(e) => setTrainedForm({ ...trainedForm, cuisine: e.target.value })}
                      placeholder="e.g. Indo-Chinese, Indian"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Category
                    <input
                      required
                      type="text"
                      value={trainedForm.category}
                      onChange={(e) => setTrainedForm({ ...trainedForm, category: e.target.value })}
                      placeholder="Starter, Main Course, Snacks..."
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Prep (min)
                    <input
                      type="number"
                      min={0}
                      value={trainedForm.prepTime}
                      onChange={(e) => setTrainedForm({ ...trainedForm, prepTime: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Cook (min)
                    <input
                      type="number"
                      min={0}
                      value={trainedForm.cookTime}
                      onChange={(e) => setTrainedForm({ ...trainedForm, cookTime: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Servings
                    <input
                      type="number"
                      min={1}
                      value={trainedForm.servings}
                      onChange={(e) => setTrainedForm({ ...trainedForm, servings: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Difficulty
                    <select
                      value={trainedForm.difficulty}
                      onChange={(e) =>
                        setTrainedForm({
                          ...trainedForm,
                          difficulty: e.target.value as 'Easy' | 'Medium' | 'Hard',
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Dietary Tags
                    <input
                      type="text"
                      value={trainedForm.dietaryTags}
                      onChange={(e) => setTrainedForm({ ...trainedForm, dietaryTags: e.target.value })}
                      placeholder="Vegetarian, Vegan"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Ingredients (one per line with quantities)
                    <textarea
                      required
                      rows={5}
                      value={trainedForm.ingredientsText}
                      onChange={(e) => setTrainedForm({ ...trainedForm, ingredientsText: e.target.value })}
                      placeholder={'1 cup finely chopped cabbage\n1/2 cup grated carrot\n2 tbsp cornflour\n1 tbsp soy sauce'}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Preparation & Cooking Steps (one step per line)
                    <textarea
                      required
                      rows={5}
                      value={trainedForm.instructionsText}
                      onChange={(e) => setTrainedForm({ ...trainedForm, instructionsText: e.target.value })}
                      placeholder={'Mix shredded vegetables with cornflour, salt, and pepper to form small balls.\nDeep-fry until crisp and golden brown.\nToss with garlic, ginger, soy sauce, and spring onions.'}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Chef Notes / Serving Tips (optional)
                  <input
                    type="text"
                    value={trainedForm.notes}
                    onChange={(e) => setTrainedForm({ ...trainedForm, notes: e.target.value })}
                    placeholder="e.g. Serve hot immediately to keep vegetable balls crisp."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingTrained}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50 dark:bg-emerald-700"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingTrained
                      ? 'Training Chatbot...'
                      : editingTrainedId
                        ? 'Update & Retrain Chatbot'
                        : 'Save & Train Chatbot'}
                  </button>
                </div>
              </form>

              {/* Directly Trained Recipes Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Directly Trained Recipes ({filteredTrainedRecipes.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Editable anytime · Live in chatbot for all users
                  </span>
                </div>
                {filteredTrainedRecipes.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    No individual recipes trained via the form yet. Use the form above to add a recipe directly, or view uploaded document recipes below.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-3 px-5">Recipe Title</th>
                          <th className="py-3 px-3">Cuisine · Category</th>
                          <th className="py-3 px-3 text-right">Time</th>
                          <th className="py-3 px-3 text-right">Ingredients / Steps</th>
                          <th className="py-3 px-3">Updated</th>
                          <th className="py-3 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredTrainedRecipes.map((r) => {
                          const confirming = confirmDeleteTrainedId === r.id;
                          return (
                            <tr key={r.id}>
                              <td className="py-3 px-5">
                                <p className="font-medium text-slate-900 dark:text-slate-100">{r.title}</p>
                                <p className="text-slate-500 dark:text-slate-400">
                                  {r.servings} servings · {r.difficulty} {r.dietaryTags.length ? `· ${r.dietaryTags.join(', ')}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                                {r.cuisine} · {r.category}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                {r.prepTime + r.cookTime}m
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                {r.ingredients.length} / {r.instructions.length}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatShortDate(r.updatedAt)}
                              </td>
                              <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                                <button
                                  type="button"
                                  onClick={() => handleEditTrainedRecipe(r)}
                                  className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 hover:underline"
                                >
                                  <Edit3 className="h-3 w-3" aria-hidden="true" />
                                  Edit
                                </button>
                                {confirming ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTrainedRecipe(r.id)}
                                      className="rounded bg-red-700 px-2 py-1 text-xs font-medium text-white"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteTrainedId(null)}
                                      className="text-xs text-slate-500 hover:underline"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTrainedId(r.id)}
                                    className="text-red-700 dark:text-red-400 hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recipes Extracted from Uploaded Documents */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recipes Indexed from Uploaded Training Documents
                  </h3>
                  <button
                    type="button"
                    onClick={() => setContentTab('documents')}
                    className="text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                  >
                    Manage Documents →
                  </button>
                </div>
                {documents.filter(
                  (d) =>
                    d.scope === 'public' &&
                    !SEED_DOC_IDS.has(d.id) &&
                    d.id !== 'doc-admin-trained-recipes'
                ).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No uploaded training documents found.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {documents
                      .filter(
                        (d) =>
                          d.scope === 'public' &&
                          !SEED_DOC_IDS.has(d.id) &&
                          d.id !== 'doc-admin-trained-recipes'
                      )
                      .map((doc) => (
                        <div key={doc.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {doc.title}{' '}
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                · {doc.trainedRecipeCount ?? 0} recipes · {doc.chunkCount} chunks
                              </span>
                            </p>
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              {!sysConfig.activeTrainingDocumentId || sysConfig.activeTrainingDocumentId === doc.id
                                ? 'Active in Chatbot'
                                : 'Inactive (another doc pinned)'}
                            </span>
                          </div>
                          {doc.trainedRecipeTitles && doc.trainedRecipeTitles.length > 0 && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              {doc.trainedRecipeTitles.join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {contentTab === 'recipes' && (
            <div className="space-y-4">
              {showAddRecipe && (
                <form
                  onSubmit={handleCreateRecipe}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                >
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Add New Browse Catalog Recipe
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <input
                      required
                      type="text"
                      value={recipeForm.title}
                      onChange={(e) => setRecipeForm({ ...recipeForm, title: e.target.value })}
                      placeholder="Recipe title"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <input
                      required
                      type="text"
                      value={recipeForm.cuisine}
                      onChange={(e) => setRecipeForm({ ...recipeForm, cuisine: e.target.value })}
                      placeholder="Cuisine (e.g. Indian, Italian)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={recipeForm.category}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          category: e.target.value as typeof recipeForm.category,
                        })
                      }
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Side'].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    required
                    type="text"
                    value={recipeForm.description}
                    onChange={(e) => setRecipeForm({ ...recipeForm, description: e.target.value })}
                    placeholder="Short description"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <label className="text-xs text-slate-600 dark:text-slate-400">
                      Prep (min)
                      <input
                        type="number"
                        min={1}
                        value={recipeForm.prepTime}
                        onChange={(e) => setRecipeForm({ ...recipeForm, prepTime: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-400">
                      Cook (min)
                      <input
                        type="number"
                        min={0}
                        value={recipeForm.cookTime}
                        onChange={(e) => setRecipeForm({ ...recipeForm, cookTime: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-400">
                      Calories
                      <input
                        type="number"
                        min={20}
                        value={recipeForm.calories}
                        onChange={(e) => setRecipeForm({ ...recipeForm, calories: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-400">
                      Servings
                      <input
                        type="number"
                        min={1}
                        value={recipeForm.servings}
                        onChange={(e) => setRecipeForm({ ...recipeForm, servings: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-400">
                      Dietary Tags
                      <input
                        type="text"
                        value={recipeForm.dietaryTags}
                        onChange={(e) => setRecipeForm({ ...recipeForm, dietaryTags: e.target.value })}
                        placeholder="Vegetarian, GF"
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <textarea
                      required
                      rows={3}
                      value={recipeForm.ingredientsText}
                      onChange={(e) => setRecipeForm({ ...recipeForm, ingredientsText: e.target.value })}
                      placeholder="Ingredients (one per line or comma-separated)..."
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      required
                      rows={3}
                      value={recipeForm.instructionsText}
                      onChange={(e) => setRecipeForm({ ...recipeForm, instructionsText: e.target.value })}
                      placeholder="Instructions (one step per line)..."
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={recipeForm.trainInChatbot}
                      onChange={(e) => setRecipeForm({ ...recipeForm, trainInChatbot: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    Also save &amp; train chatbot with this recipe (persists for all users)
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
                  >
                    Publish Recipe to Catalog
                  </button>
                </form>
              )}

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  Browse catalog recipes appear on the Recipes explorer page. Click &ldquo;Train in Chatbot&rdquo; to include any entry in Document-Only chatbot answers.
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-3 px-5">Recipe</th>
                        <th className="py-3 px-3">Cuisine · Category</th>
                        <th className="py-3 px-3 text-right">Time</th>
                        <th className="py-3 px-3 text-right">Calories</th>
                        <th className="py-3 px-3">Source</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredRecipes.map((r) => {
                        const confirming = confirmDeleteRecipeId === r.id;
                        return (
                          <tr key={r.id}>
                            <td className="py-3 px-5">
                              <Link
                                to={`/app/recipes/${r.id}`}
                                className="font-medium text-slate-900 dark:text-slate-100 hover:underline"
                              >
                                {r.title}
                              </Link>
                              <p className="text-slate-500 dark:text-slate-400 truncate max-w-xs">{r.dietaryTags.join(' · ') || 'General'}</p>
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                              {r.cuisine} · {r.category}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums">{r.totalTime}m</td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums">{r.nutrition.calories} kcal</td>
                            <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{r.source}</td>
                            <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                              <button
                                type="button"
                                onClick={() => handlePromoteCatalogRecipe(r)}
                                className="text-emerald-800 dark:text-emerald-400 hover:underline"
                              >
                                Train in Chatbot
                              </button>
                              {confirming ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecipe(r.id)}
                                    className="rounded bg-red-700 px-2 py-1 text-xs font-medium text-white"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRecipeId(null)}
                                    className="text-xs text-slate-500 hover:underline"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRecipeId(r.id)}
                                  className="text-red-700 dark:text-red-400 hover:underline"
                                >
                                  Remove
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {contentTab === 'documents' && (
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#f9f9f9] dark:bg-[#171717] p-6 space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Web Search Active
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                RAG document training and strict document-only answers have been replaced with live internet recipe search powered by Gemini Google Search grounding. Every user can ask for any recipe worldwide and receive grounded answers with web source citations and dish photography. Use the Recipe Catalog tab to manage featured dishes.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 4. SUPPORT & MESSAGING */}
      {section === 'support' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handlePostSupport}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 lg:col-span-1 self-start"
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Publish Notice or Ticket
              </h3>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Type</label>
                <select
                  value={newMessageForm.category}
                  onChange={(e) =>
                    setNewMessageForm({
                      ...newMessageForm,
                      category: e.target.value as SupportTicket['category'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="Broadcast Notice">Broadcast Notice (All Users)</option>
                  <option value="Recipe Question">Recipe Question</option>
                  <option value="Account & Access">Account & Access</option>
                  <option value="Bug Report">Bug Report</option>
                  <option value="Feature Request">Feature Request</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Subject</label>
                <input
                  required
                  type="text"
                  value={newMessageForm.subject}
                  onChange={(e) => setNewMessageForm({ ...newMessageForm, subject: e.target.value })}
                  placeholder="e.g. New recipe collection uploaded"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Message</label>
                <textarea
                  required
                  rows={4}
                  value={newMessageForm.message}
                  onChange={(e) => setNewMessageForm({ ...newMessageForm, message: e.target.value })}
                  placeholder="Write announcement or support note..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 dark:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Send Message
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 lg:col-span-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Support Queue & Notices ({filteredTickets.length})
                </h3>
                <div className="flex items-center gap-1">
                  {(['All', 'Open', 'In Review', 'Resolved'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTicketFilter(st)}
                      className={`rounded-md px-2.5 py-1 text-xs ${
                        ticketFilter === st
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTickets.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No support tickets or notices match this filter.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTickets.map((t) => (
                    <div key={t.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.subject}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.userName} ({t.userEmail}) · {t.category} · {formatShortDate(t.createdAt)}
                          </p>
                        </div>
                        <select
                          aria-label={`Status for ${t.subject}`}
                          value={t.status}
                          onChange={(e) =>
                            handleUpdateTicket(t.id, { status: e.target.value as SupportTicket['status'] })
                          }
                          className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 self-start"
                        >
                          <option value="Open">Open</option>
                          <option value="In Review">In Review</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{t.message}</p>
                      {t.adminReply && (
                        <p className="text-xs text-emerald-800 dark:text-emerald-400">
                          Reply ({t.repliedBy || 'Admin'}): {t.adminReply}
                        </p>
                      )}
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={replyDrafts[t.id] || ''}
                          onChange={(e) => setReplyDrafts({ ...replyDrafts, [t.id]: e.target.value })}
                          placeholder="Write admin reply..."
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const reply = (replyDrafts[t.id] || '').trim();
                            if (!reply) return;
                            handleUpdateTicket(t.id, { adminReply: reply, status: 'Resolved' });
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Reply & Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent User Chat Sessions ({conversations.length})
              </h3>
            </div>
            {conversations.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No conversations recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 px-5">User</th>
                      <th className="py-2.5 px-3">Session Title</th>
                      <th className="py-2.5 px-3 text-right">Messages</th>
                      <th className="py-2.5 px-5 text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {conversations.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-5">
                          <span className="font-medium text-slate-900 dark:text-slate-100">{c.userName}</span>{' '}
                          <span className="text-slate-500 font-mono">{c.userEmail}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 truncate max-w-sm">{c.title}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.messageCount}</td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-500">
                          {formatShortDate(c.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. SYSTEM CONFIGURATION & DATA TOOLS */}
      {section === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveConfig}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                System Configuration
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Control sign-ups, default document-only grounding, upload limits, and workspace banner notices.
              </p>
            </div>

            <div className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sysConfig.allowRegistration}
                  onChange={(e) => setSysConfig({ ...sysConfig, allowRegistration: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                    Allow New User Registration
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Uncheck to restrict sign-in to existing accounts only.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sysConfig.defaultStrictDocumentOnly}
                  onChange={(e) => setSysConfig({ ...sysConfig, defaultStrictDocumentOnly: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                    Enforce Document-Only Chatbot for All Users
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Locks chat for all regular users so answers come strictly from Admin-uploaded documents.
                  </span>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Active Gemini Model
                </label>
                <select
                  value={sysConfig.aiModel}
                  onChange={(e) => setSysConfig({ ...sysConfig, aiModel: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="gemini-helium">gemini-helium</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Max Document Upload (MB)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={sysConfig.maxUploadMb}
                  onChange={(e) => setSysConfig({ ...sysConfig, maxUploadMb: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Dashboard Notice Banner (optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={sysConfig.maintenanceNotice}
                onChange={(e) => setSysConfig({ ...sysConfig, maintenanceNotice: e.target.value })}
                placeholder="Leave blank to hide notice banner..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sysConfig.updatedAt ? `Last saved ${formatShortDate(sysConfig.updatedAt)}` : 'Using defaults'}
              </p>
              <button
                type="submit"
                disabled={savingConfig}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50 dark:bg-emerald-700"
              >
                {savingConfig ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                <Database className="h-4 w-4 text-emerald-800 dark:text-emerald-400" aria-hidden="true" />
                Data & Maintenance Tools
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Export sanitized database backups, rebuild vector embeddings, flush storage, or remove temporary test accounts.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Export Sanitized JSON Backup</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Downloads users (without password hashes), recipes, docs, meal plans, and settings.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={runningTool === 'export'}
                  onClick={handleExportSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export JSON
                </button>
              </div>


              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Clean Up Smoke-Test Accounts</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Removes temporary automated verification accounts (never removes admin accounts).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={runningTool === 'cleanup'}
                  onClick={() =>
                    handleRunTool(
                      'cleanup',
                      '/api/admin/tools/cleanup-test-users',
                      (r) => `Removed ${r.removedUsers ?? 0} smoke-test user(s).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clean Up
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Flush DataStore to Disk</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Forces immediate synchronous persistence of all collections to JSON storage.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={runningTool === 'flush'}
                  onClick={() =>
                    handleRunTool('flush', '/api/admin/tools/flush-db', () => 'DataStore flushed cleanly to disk.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Flush Now
                </button>
              </div>
            </div>

            {lastToolOutput && (
              <p className="rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                {lastToolOutput}
              </p>
            )}
          </div>
        </div>
      )}

      {/* 6. AUDIT LOGS & SECURITY */}
      {section === 'audit' && (
        <div className="space-y-6">
          {securityPosture && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="h-4 w-4 text-emerald-800 dark:text-emerald-400" aria-hidden="true" />
                  Security Posture & Access Controls
                </h3>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {securityPosture.adminCount} active admin(s) · {securityPosture.disabledCount} suspended
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">Password Hashing</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{securityPosture.passwordHashing}</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">Session Token Signing</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{securityPosture.sessionSigning}</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">API Key Isolation</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {securityPosture.geminiServerSideOnly ? 'Server-side only' : 'Warning'}{' '}
                    {securityPosture.geminiKeyConfigured ? '· Key configured' : '· Key missing'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">HTTP Security Headers</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {securityPosture.helmetSecurityHeaders ? 'Helmet enabled' : 'Disabled'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">Admin Setup Claim</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {securityPosture.adminSetupLocked ? 'Locked (no setup secret active)' : 'Protected by setup secret'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500 dark:text-slate-400">Registration Policy</p>
                  <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                    {securityPosture.allowRegistration ? 'Open sign-up' : 'Closed (admin invite only)'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAuditView('security')}
                className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${
                  auditView === 'security'
                    ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                Security & Admin Events ({filteredSecurityLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditView('agent')}
                className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${
                  auditView === 'agent'
                    ? 'border-emerald-700 bg-emerald-800 text-white dark:bg-emerald-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                Agent & Tool Executions ({filteredAgentLogs.length})
              </button>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter logs..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {auditView === 'security' ? (
              filteredSecurityLogs.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No security events match your filter.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 px-5">Time</th>
                        <th className="py-2.5 px-3">Actor</th>
                        <th className="py-2.5 px-3">Category · Action</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-5">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSecurityLogs.map((ev) => (
                        <tr key={ev.id}>
                          <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatShortDate(ev.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200">{ev.actorEmail}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                            {ev.category} · {ev.action}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-medium capitalize ${
                              ev.status === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {ev.status === 'blocked' && (
                              <AlertTriangle className="h-3 w-3 inline mr-1" aria-hidden="true" />
                            )}
                            {ev.status}
                          </td>
                          <td className="py-2.5 px-5 text-slate-600 dark:text-slate-400">
                            {ev.target ? `${ev.target} — ` : ''}
                            {ev.detail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : filteredAgentLogs.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No agent execution logs match your filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 px-5">Time</th>
                      <th className="py-2.5 px-3">Agent</th>
                      <th className="py-2.5 px-3">Tool / Intent</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Duration</th>
                      <th className="py-2.5 px-5">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAgentLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortDate(log.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{log.agentName}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                          {log.toolName || log.intent}
                        </td>
                        <td
                          className={`py-2.5 px-3 capitalize font-medium ${
                            log.status === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {log.status}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{log.durationMs}ms</td>
                        <td className="py-2.5 px-5 text-slate-500 truncate max-w-xs">
                          {log.errorMessage || log.argumentsSummary || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
