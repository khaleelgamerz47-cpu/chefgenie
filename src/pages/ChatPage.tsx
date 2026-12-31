import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Sparkles,
  Square,
  Utensils,
  X,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo.tsx';
import { useToast } from '../components/ToastContext.tsx';
import {
  TrendingIndiaBanner,
  type TrendingIndiaItem,
} from '../components/TrendingIndiaBanner.tsx';
import { useWaterWave } from '../components/WaterWaveOverlay.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useChat } from '../context/ChatContext.tsx';
import { LANGUAGE_OPTIONS, useLanguage } from '../context/LanguageContext.tsx';
import { apiRequest, streamChatMessage } from '../lib/api.ts';
import { isImageFile, prepareUploadImage } from '../lib/imageUpload.ts';
import type {
  ChatMessage,
  Conversation,
  RecipeCardSummary,
  WebSource,
} from '../types.ts';

interface DiscoverySuggestion {
  title: string;
  cuisine: string;
  kcal: string;
  time: string;
  difficulty: 'Easy' | 'Medium';
  imageUrl: string;
  prompt: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const SPEECH_LANG_MAP: Record<'en' | 'hi' | 'kn', string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
};

interface LocalizedDiscovery {
  key: string;
  titles: { en: string; hi: string; kn: string };
  cuisines: { en: string; hi: string; kn: string };
  kcal: number;
  time: number;
  difficulty: 'Easy' | 'Medium';
  imageUrl: string;
  prompt: string;
}

const RECOMMENDED_CARDS: LocalizedDiscovery[] = [
  {
    key: 'pasta',
    titles: { en: 'Creamy Garlic Pasta', hi: 'क्रीमी गार्लिक पास्ता', kn: 'ಕ್ರೀಮಿ ಗಾರ್ಲಿಕ್ ಪಾಸ್ತಾ' },
    cuisines: { en: 'Italian', hi: 'इटैलियन', kn: 'ಇಟಾಲಿಯನ್' },
    kcal: 420,
    time: 20,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/discover_creamy_pasta_1798692665922.jpg',
    prompt: 'Give me the exact Creamy Garlic Parmesan Fettuccine recipe with ingredients, step-by-step instructions, and tips.',
  },
  {
    key: 'ramen',
    titles: { en: 'Shoyu Ramen Bowl', hi: 'शोयू रामेन बाउल', kn: 'ಶೋಯು ರಾಮೆನ್ ಬೌಲ್' },
    cuisines: { en: 'Japanese', hi: 'जापानी', kn: 'ಜಪಾನೀಸ್' },
    kcal: 480,
    time: 45,
    difficulty: 'Medium',
    imageUrl: '/assets/recipes/discover_ramen_bowl_1798692665886.jpg',
    prompt: 'Give me the authentic Japanese Shoyu Ramen recipe with soft-boiled egg and rich broth.',
  },
  {
    key: 'tacos',
    titles: { en: 'Mexican Street Tacos', hi: 'मैक्सिकन स्ट्रीट टैकोज़', kn: 'ಮೆಕ್ಸಿಕನ್ ಸ್ಟ್ರೀಟ್ ಟ್ಯಾಕೋಸ್' },
    cuisines: { en: 'Mexican', hi: 'मैक्सिकन', kn: 'ಮೆಕ್ಸಿಕನ್' },
    kcal: 360,
    time: 25,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/discover_street_tacos_1798692665866.jpg',
    prompt: 'Give me an authentic Mexican Street Tacos recipe with salsa, avocado crema, and lime.',
  },
  {
    key: 'curry',
    titles: { en: 'Thai Green Curry', hi: 'थाई ग्रीन करी', kn: 'ಥಾಯ್ ಗ್ರೀನ್ ಕರಿ' },
    cuisines: { en: 'Thai', hi: 'थाई', kn: 'ಥಾಯ್' },
    kcal: 410,
    time: 30,
    difficulty: 'Medium',
    imageUrl: '/assets/recipes/discover_thai_green_curry_1798692665631.jpg',
    prompt: 'Give me the fragrant Thai Green Curry recipe with coconut milk, vegetables, and jasmine rice.',
  },
];

const POPULAR_CARDS: LocalizedDiscovery[] = [
  {
    key: 'paneer-tikka',
    titles: { en: 'Smoky Paneer Tikka', hi: 'स्मोकी पनीर टिक्का', kn: 'ಸ್ಮೋಕಿ ಪನೀರ್ ಟಿಕ್ಕಾ' },
    cuisines: { en: 'North Indian', hi: 'उत्तर भारतीय', kn: 'ಉತ್ತರ ಭಾರತೀಯ' },
    kcal: 310,
    time: 35,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/recipe_paneer_tikka_1798520480296.jpg',
    prompt: 'Give me the authentic Smoky Paneer Tikka recipe with marinade ratios and cooking tips.',
  },
  {
    key: 'med-bowl',
    titles: { en: 'Mediterranean Grain Bowl', hi: 'मेडिटेरेनियन ग्रेन बाउल', kn: 'ಮೆಡಿಟರೇನಿಯನ್ ಗ್ರೇನ್ ಬೌಲ್' },
    cuisines: { en: 'Mediterranean', hi: 'भूमध्यसागरीय', kn: 'ಮೆಡಿಟರೇನಿಯನ್' },
    kcal: 390,
    time: 20,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/recipe_mediterranean_bowl_1798520478827.jpg',
    prompt: 'Give me a fresh Mediterranean Grain Bowl recipe with lemon tahini dressing and estimated macros.',
  },
  {
    key: 'poha',
    titles: { en: 'Vegetable Masala Poha', hi: 'वेज मसाला पोहा', kn: 'ತರಕಾರಿ ಮಸಾಲಾ ಅವಲಕ್ಕಿ' },
    cuisines: { en: 'Indian Breakfast', hi: 'भारतीय नाश्ता', kn: 'ಭಾರತೀಯ ಉಪಾಹಾರ' },
    kcal: 260,
    time: 15,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/recipe_vegetable_poha_1798520480209.jpg',
    prompt: 'Give me an easy, fluffy Vegetable Masala Poha breakfast recipe ready in 15 minutes.',
  },
  {
    key: 'pulao',
    titles: { en: 'Vegetable Basmati Pulao', hi: 'वेज बासमती पुलाव', kn: 'ತರಕಾರಿ ಬಾಸ್ಮತಿ ಪಲಾವ್' },
    cuisines: { en: 'Indian', hi: 'भारतीय', kn: 'ಭಾರತೀಯ' },
    kcal: 340,
    time: 30,
    difficulty: 'Easy',
    imageUrl: '/assets/recipes/recipe_vegetable_pulao_1798520477795.jpg',
    prompt: 'Give me the fragrant one-pot Vegetable Basmati Pulao recipe with whole spices.',
  },
];

function getDomainLabel(url: string, fallback?: string): string {
  if (fallback) return fallback;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Source';
  }
}

function ExactRecipePhotos({
  cards,
  labelPrefix,
}: {
  cards: RecipeCardSummary[];
  labelPrefix: string;
}) {
  const [hiddenIndices, setHiddenIndices] = useState<Set<number>>(new Set());
  const [retryMap, setRetryMap] = useState<Record<number, number>>({});
  const validCards = cards.filter((c, i) => Boolean(c.imageUrl) && !hiddenIndices.has(i));
  if (validCards.length === 0) return null;

  const dishName = validCards[0]?.title;

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {labelPrefix} {dishName}
      </p>
      <div
        className={`grid gap-3 ${
          validCards.length === 1 ? 'grid-cols-1 max-w-md' : 'grid-cols-1 sm:grid-cols-2 max-w-2xl'
        }`}
      >
        {validCards.slice(0, 2).map((card, cIdx) => {
          const origIdx = cards.findIndex((x) => x.id === card.id);
          const attempt = retryMap[origIdx] ?? 0;
          const imgSrc =
            card.imageUrl && attempt > 0
              ? `${card.imageUrl}${card.imageUrl.includes('?') ? '&' : '?'}r=${attempt}`
              : card.imageUrl;
          return (
            <a
              key={`${card.id}-${cIdx}-${attempt}`}
              href={card.sourceUrl || '#'}
              target={card.sourceUrl ? '_blank' : undefined}
              rel={card.sourceUrl ? 'noopener noreferrer' : undefined}
              onClick={(e) => {
                if (!card.sourceUrl) e.preventDefault();
              }}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-100 dark:bg-slate-800 shadow-xs hover:shadow-md hover:border-[#635bff]/50 transition-all block"
            >
              <img
                src={imgSrc}
                alt={card.title}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (origIdx < 0) return;
                  if (attempt < 1) {
                    setRetryMap((prev) => ({ ...prev, [origIdx]: attempt + 1 }));
                    return;
                  }
                  setHiddenIndices((prev) => new Set(prev).add(origIdx));
                }}
                className="aspect-[16/10] w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
              />
              {card.sourceUrl && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-[#1e2230] border-t border-slate-100 dark:border-white/8 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="truncate font-medium">{card.title}</span>
                  <span className="inline-flex items-center gap-1 text-[#635bff] dark:text-[#a5a0ff] shrink-0 font-semibold">
                    {getDomainLabel(card.sourceUrl)}
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </div>
              )}
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function ChatPage() {
  const { conversationId: routeConvId } = useParams<{ conversationId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { setActiveConvId, loadConversations, saveGuestTurn, getGuestMessages, newChatTrigger } =
    useChat();
  const { language, t } = useLanguage();
  const { triggerWave } = useWaterWave();
  const { notify } = useToast();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamSources, setStreamSources] = useState<WebSource[]>([]);
  const [streamCards, setStreamCards] = useState<RecipeCardSummary[]>([]);
  const [lastError, setLastError] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeLocalConvId, setActiveLocalConvId] = useState<string | null>(routeConvId ?? null);
  const [chatEngaged, setChatEngaged] = useState(Boolean(routeConvId));

  // Upload & attachment state
  const [attachedImage, setAttachedImage] = useState<{ file: File; previewUrl: string } | null>(
    null
  );
  const [analyzingUpload, setAnalyzingUpload] = useState(false);

  // Voice input state
  const [listening, setListening] = useState(false);
  const [transcribingVoice, setTranscribingVoice] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recorderTimerRef = useRef<number | null>(null);
  const voiceBaseInputRef = useRef<string>('');
  const lastTriggerRef = useRef<number | null>(null);
  const shouldFocusOnEngageRef = useRef(false);

  const activeLangOption =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language) ?? LANGUAGE_OPTIONS[0];

  const stopMediaRecorderTracks = useCallback(() => {
    if (recorderTimerRef.current !== null) {
      window.clearTimeout(recorderTimerRef.current);
      recorderTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (chatEngaged && shouldFocusOnEngageRef.current && messages.length === 0) {
      shouldFocusOnEngageRef.current = false;
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [chatEngaged, messages.length]);

  // Clean up object URLs, speech recognition, and media recorder on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaRecorderTracks();
    };
  }, [stopMediaRecorderTracks]);

  useEffect(() => {
    return () => {
      if (attachedImage?.previewUrl) {
        URL.revokeObjectURL(attachedImage.previewUrl);
      }
    };
  }, [attachedImage]);

  // Sync with sidebar "New chat" trigger — restores Trending Banner & Suggestions
  useEffect(() => {
    if (newChatTrigger > 0 && !routeConvId) {
      abortRef.current?.abort();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaRecorderTracks();
      setListening(false);
      setTranscribingVoice(false);
      setActiveLocalConvId(null);
      setMessages([]);
      setInput('');
      setAttachedImage(null);
      setStreamText('');
      setStreamSources([]);
      setStreamCards([]);
      setLastError('');
      setStreaming(false);
      setChatEngaged(false);
    }
  }, [newChatTrigger, routeConvId, stopMediaRecorderTracks]);

  // Load conversation messages when routeConvId changes
  useEffect(() => {
    if (!routeConvId) {
      setActiveLocalConvId(null);
      setActiveConvId(null);
      setMessages([]);
      setLastError('');
      setChatEngaged(false);
      return;
    }
    setChatEngaged(true);
    if (!user || routeConvId.startsWith('local-')) {
      const localMsgs = getGuestMessages(routeConvId);
      setActiveLocalConvId(routeConvId);
      setActiveConvId(routeConvId);
      setLastError('');
      setMessages(localMsgs);
      if (localMsgs.length === 0) {
        navigate('/app', { replace: true });
      }
      return;
    }
    if (routeConvId === activeLocalConvId && messages.length > 0) return;

    let active = true;
    setLoadingThread(true);
    setActiveLocalConvId(routeConvId);
    setActiveConvId(routeConvId);
    setLastError('');
    apiRequest<{ conversation: Conversation; messages: ChatMessage[] }>(
      `/api/conversations/${routeConvId}/messages`
    )
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
      })
      .catch((err) => {
        if (!active) return;
        notify(err instanceof Error ? err.message : 'Could not load chat history', 'error');
        navigate('/app', { replace: true });
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeConvId, user?.id]);

  // Auto-send prompt when user clicks a sidebar filter chip
  useEffect(() => {
    const state = location.state as { autoPrompt?: string; triggerKey?: number } | null;
    if (state?.autoPrompt && state.triggerKey && state.triggerKey !== lastTriggerRef.current) {
      lastTriggerRef.current = state.triggerKey;
      sendMessage(state.autoPrompt);
      navigate('/app', { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  useEffect(() => {
    if (messages.length > 0 || streaming) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streamText, streaming]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const sendMessage = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || streaming || analyzingUpload) return;

    setChatEngaged(true);
    setLastError('');
    setLastPrompt(trimmed);
    setInput('');
    setStreaming(true);
    setStreamText('');
    setStreamSources([]);
    setStreamCards([]);

    const historySnapshot = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const currentConvId = activeLocalConvId;
    const tempUserMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      conversationId: currentConvId || (user ? 'pending' : 'guest'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    let resolvedConvId = currentConvId;
    try {
      await streamChatMessage(
        {
          conversationId: user ? (currentConvId ?? undefined) : undefined,
          message: trimmed,
          language,
          history: user ? undefined : historySnapshot,
        },
        {
          onSession: (s) => {
            if (user && s.conversationId && s.conversationId !== 'guest') {
              resolvedConvId = s.conversationId;
              setActiveLocalConvId(s.conversationId);
              setActiveConvId(s.conversationId);
              if (!routeConvId) {
                navigate(`/app/chat/${s.conversationId}`, { replace: true });
              }
            }
          },
          onDelta: (chunk) => setStreamText((prev) => prev + chunk),
          onSources: (payload) => {
            const p = payload as {
              webSources?: WebSource[];
              recipeCards?: RecipeCardSummary[];
            };
            if (p.webSources) setStreamSources(p.webSources);
            if (p.recipeCards) setStreamCards(p.recipeCards);
          },
          onDone: (d) => {
            const assistantMsg = d.message as ChatMessage;
            setMessages((prev) => [...prev, assistantMsg]);
            setStreamText('');
            setStreamSources([]);
            setStreamCards([]);
            if (user) {
              loadConversations();
              if (resolvedConvId) setActiveConvId(resolvedConvId);
            } else {
              const savedId = saveGuestTurn(currentConvId, tempUserMsg, assistantMsg);
              setActiveLocalConvId(savedId);
              setActiveConvId(savedId);
              if (routeConvId !== savedId) {
                navigate(`/app/chat/${savedId}`, { replace: true });
              }
            }
          },
          onError: (errMsg) => {
            setLastError(errMsg);
            notify(errMsg, 'error');
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg =
          err instanceof Error ? err.message : 'Something went wrong while fetching this recipe.';
        setLastError(msg);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setChatEngaged(true);

    try {
      if (isImageFile(file)) {
        const prepared = await prepareUploadImage(file);
        if (prepared.file.size > MAX_UPLOAD_BYTES) {
          if (prepared.previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prepared.previewUrl);
          }
          notify('Photo is too large even after compression. Please pick a smaller image.', 'error');
          return;
        }
        setAttachedImage({ file: prepared.file, previewUrl: prepared.previewUrl });
        textareaRef.current?.focus();
        return;
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        notify('File must be smaller than 6 MB.', 'error');
        return;
      }

      const lower = file.name.toLowerCase();
      if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
        try {
          const text = (await file.text()).trim().slice(0, 1500);
          if (!text) {
            notify('The selected file appears empty.', 'info');
            return;
          }
          setInput((prev) => (prev ? `${prev}\n\n${text}` : text));
          notify(`Loaded text from ${file.name}.`, 'success');
          textareaRef.current?.focus();
        } catch {
          notify('Could not read the uploaded file.', 'error');
        }
        return;
      }

      notify('Upload an image (JPG, PNG, WEBP, HEIC) or a .txt / .md recipe note.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const startMediaRecorderFallback = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('Microphone recording is not supported in this browser.', 'error');
      setListening(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported?.(type)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaRecorderTracks();
        setListening(false);
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        mediaRecorderRef.current = null;
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 300) return;

        setTranscribingVoice(true);
        try {
          const form = new FormData();
          form.append('audio', blob, 'voice-query.webm');
          form.append('language', language);
          const res = await apiRequest<{ text?: string }>('/api/voice/transcribe', {
            method: 'POST',
            body: form,
          });
          const spoken = (res.text ?? '').trim();
          if (spoken) {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
            requestAnimationFrame(() => textareaRef.current?.focus());
          } else {
            notify('No speech detected. Try speaking closer to the microphone.', 'info');
          }
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Could not transcribe voice audio.', 'error');
        } finally {
          setTranscribingVoice(false);
        }
      };

      recorder.start(250);
      setListening(true);
      // Safety stop after 20 seconds
      recorderTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      }, 20_000);
    } catch (err) {
      stopMediaRecorderTracks();
      setListening(false);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        notify('Microphone permission was denied. Please allow mic access in browser settings.', 'error');
      } else {
        notify('Could not access microphone on this device.', 'error');
      }
    }
  };

  const handleToggleVoice = () => {
    if (transcribingVoice) return;

    // Stop active recording / speech recognition cleanly
    if (listening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
        return;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setListening(false);
      return;
    }

    voiceBaseInputRef.current = input.trim();

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      void startMediaRecorderFallback();
      return;
    }

    let fellBackToRecorder = false;
    try {
      const recognition = new SpeechCtor();
      recognition.lang = SPEECH_LANG_MAP[language] || 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = true;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim();
          if (!text) continue;
          if (item.isFinal) {
            finalText = finalText ? `${finalText} ${text}` : text;
          } else {
            interimText = interimText ? `${interimText} ${text}` : text;
          }
        }
        const spoken = [finalText, interimText].filter(Boolean).join(' ').trim();
        const combined = [voiceBaseInputRef.current, spoken].filter(Boolean).join(' ');
        setInput(combined);
        requestAnimationFrame(() => textareaRef.current?.focus());
      };

      recognition.onerror = (ev: { error?: string }) => {
        const code = ev?.error || '';
        if (code === 'not-allowed' || code === 'permission-denied') {
          setListening(false);
          notify('Microphone permission was denied. Please allow mic access in browser settings.', 'error');
          return;
        }
        // Web Speech often returns 'network' or 'service-not-allowed' inside iframes/desktop browsers -> seamlessly fall back to MediaRecorder + Gemini audio transcription
        if (
          code === 'network' ||
          code === 'service-not-allowed' ||
          code === 'audio-capture' ||
          code === 'language-not-supported'
        ) {
          fellBackToRecorder = true;
          try {
            recognition.stop();
          } catch {
            // ignore
          }
          void startMediaRecorderFallback();
          return;
        }
        if (code === 'no-speech') {
          notify('No speech heard yet — try speaking clearly or tap Mic again.', 'info');
        }
        setListening(false);
      };

      recognition.onend = () => {
        if (!fellBackToRecorder) {
          setListening(false);
        }
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      void startMediaRecorderFallback();
    }
  };

  const submitWithOptionalAttachment = async () => {
    if (streaming || analyzingUpload) return;

    if (attachedImage) {
      const fileToSend = attachedImage.file;
      const userNote = input.trim();
      setChatEngaged(true);
      setAnalyzingUpload(true);
      try {
        const formData = new FormData();
        formData.append('image', fileToSend);
        const res = await apiRequest<{
          analysis: {
            dishName: string;
            foodCategory: string;
            visibleIngredients: string[];
            estimatedCaloriesRange: string;
          };
        }>('/api/vision/analyze', {
          method: 'POST',
          body: formData,
        });
        const a = res.analysis;
        const ingredientsList = a.visibleIngredients?.slice(0, 10).join(', ') || 'not clearly visible';
        const prompt =
          language === 'hi'
            ? `मैंने एक खाने की फ़ोटो अपलोड की है (पहचाना गया व्यंजन: ${a.dishName}, सामग्री: ${ingredientsList})। ${userNote || 'कृपया इस व्यंजन या इन सामग्रियों से पूरी रेसिपी स्टेप-बाय-स्टेप बताएं।'}`
            : language === 'kn'
              ? `ನಾನು ಆಹಾರದ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ್ದೇನೆ (ಗುರುತಿಸಿದ ಖಾದ್ಯ: ${a.dishName}, ಪದಾರ್ಥಗಳು: ${ingredientsList}). ${userNote || 'ದಯವಿಟ್ಟು ಈ ಖಾದ್ಯ ಅಥವಾ ಪದಾರ್ಥಗಳಿಂದ ಸಂಪೂರ್ಣ ರೆಸಿಪಿಯನ್ನು ಹಂತ-ಹಂತವಾಗಿ ತಿಳಿಸಿ.'}`
              : `I uploaded a photo of ${a.dishName} (${a.foodCategory}). Visible ingredients: ${ingredientsList}. ${userNote || 'Please share the full step-by-step recipe with exact measurements and tips.'}`;

        setAttachedImage(null);
        setAnalyzingUpload(false);
        await sendMessage(prompt);
      } catch (err) {
        setAnalyzingUpload(false);
        notify(err instanceof Error ? err.message : 'Could not analyze uploaded photo.', 'error');
      }
      return;
    }

    await sendMessage(input);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitWithOptionalAttachment();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitWithOptionalAttachment();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      notify('Could not copy text', 'error');
    }
  };

  const handleAskTrending = (dish: TrendingIndiaItem) => {
    const prompt =
      language === 'hi'
        ? `${dish.englishTitle} (${dish.title}) की पूरी पारंपरिक रेसिपी स्टेप-बाय-स्टेप बताएं। सामग्री, माप, खाना बनाने के टिप्स और परोसने के तरीके शामिल करें।`
        : language === 'kn'
          ? `${dish.englishTitle} (${dish.title}) ಸಂಪೂರ್ಣ ಸಾಂಪ್ರದಾಯಿಕ ರೆಸಿಪಿಯನ್ನು ಹಂತ-ಹಂತವಾಗಿ ತಿಳಿಸಿ. ಪದಾರ್ಥಗಳು, ಅಳತೆಗಳು ಮತ್ತು ಅಡುಗೆ ಸಲಹೆಗಳನ್ನು ಸೇರಿಸಿ.`
          : `Give me the authentic step-by-step recipe for ${dish.englishTitle} (${dish.region}). Include exact ingredient measurements, cooking tips, and serving ideas.`;
    void sendMessage(prompt);
  };

  const isEmptyState = messages.length === 0 && !streaming && !loadingThread;
  const showHeroSurface =
    isEmptyState && !chatEngaged && !input.trim() && !attachedImage && !routeConvId;

  const composer = (compact: boolean) => (
    <form onSubmit={handleSubmit} className="w-full">
      <input
        id="chat-file-input"
        ref={fileInputRef}
        type="file"
        accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif,.txt,.md"
        onChange={handleFileChange}
        className="sr-only"
      />
      <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#1e2230] px-4 py-3 shadow-[0_4px_20px_rgba(15,23,42,0.06)] transition-all focus-within:border-[#635bff] focus-within:ring-4 focus-within:ring-[#635bff]/10">
        {attachedImage && (
          <div className="mb-2.5 flex items-center gap-2.5 rounded-xl bg-slate-50 dark:bg-white/6 border border-slate-200/80 dark:border-white/10 p-2 w-fit max-w-full">
            <img
              src={attachedImage.previewUrl}
              alt="Attached upload preview"
              className="h-10 w-10 rounded-lg object-cover shrink-0"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px]">
              {attachedImage.file.name}
            </span>
            <button
              type="button"
              onClick={() => setAttachedImage(null)}
              aria-label="Remove attached image"
              className="rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/15 dark:hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {(listening || transcribingVoice) && (
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 px-3 py-1 text-xs font-semibold text-rose-700 dark:text-rose-200">
            <span className="h-2 w-2 rounded-full bg-rose-600 animate-ping" />
            <span>
              {transcribingVoice ? 'Transcribing speech...' : `${t.listeningNow} — tap Mic to stop`}
            </span>
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={compact ? 1 : 2}
          value={input}
          onFocus={() => {
            if (!chatEngaged && !listening && !transcribingVoice) {
              shouldFocusOnEngageRef.current = true;
              setChatEngaged(true);
            }
          }}
          onClick={() => {
            if (!chatEngaged && !listening && !transcribingVoice) {
              shouldFocusOnEngageRef.current = true;
              setChatEngaged(true);
            }
          }}
          onChange={(e) => {
            const val = e.target.value;
            setInput(val);
            if (val.length > 0 && !chatEngaged) {
              shouldFocusOnEngageRef.current = true;
              setChatEngaged(true);
            }
          }}
          onKeyDown={handleKeyDown}
          disabled={streaming || analyzingUpload}
          placeholder={
            listening
              ? t.listeningNow
              : analyzingUpload
                ? t.analyzingPhoto
                : t.composerPlaceholder
          }
          className="w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-36 disabled:opacity-60"
        />

        <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/8">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <label
              htmlFor={streaming || analyzingUpload ? undefined : 'chat-file-input'}
              title={t.uploadAttach}
              aria-label={t.uploadAttach}
              className={`inline-flex items-center gap-1.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 hover:bg-teal-700 hover:text-white hover:border-teal-700 dark:bg-teal-500/15 dark:text-teal-200 dark:border-teal-500/30 dark:hover:bg-teal-600 px-3 py-1.5 text-xs font-semibold transition-all select-none ${
                streaming || analyzingUpload ? 'opacity-40 pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <Paperclip className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.uploadShort}</span>
            </label>

            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={streaming || analyzingUpload || transcribingVoice}
              title={listening ? t.listeningNow : t.voiceInput}
              aria-label={listening ? 'Stop voice input' : t.voiceInput}
              aria-pressed={listening}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-40 ${
                listening
                  ? 'bg-rose-600 border-rose-600 text-white shadow-sm animate-pulse'
                  : 'bg-amber-50 border-amber-200/80 text-amber-900 hover:bg-amber-400 hover:text-slate-950 hover:border-amber-400 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-200'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {transcribingVoice ? '...' : listening ? t.listeningNow : t.micShort}
              </span>
            </button>

            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <Globe className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
              {activeLangOption.nativeLabel}
            </span>
          </div>

          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label={t.stopLabel}
              className="inline-flex h-9 px-3.5 items-center gap-1.5 rounded-full bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white transition-all shadow-sm"
            >
              <Square className="h-3 w-3 fill-current" />
              {t.stopLabel}
            </button>
          ) : (
            <button
              type="submit"
              disabled={analyzingUpload || (!input.trim() && !attachedImage)}
              aria-label="Send message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#2e3b35] hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-amber-400 text-white shadow-sm hover:shadow-md hover:scale-105 active:scale-95 disabled:opacity-30 disabled:hover:scale-100 transition-all shrink-0"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
      {compact && (
        <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
          {t.disclaimer}
        </p>
      )}
    </form>
  );

  const renderRecipeCard = (card: LocalizedDiscovery) => {
    const isEasy = card.difficulty === 'Easy';
    const title = card.titles[language];
    const cuisine = card.cuisines[language];
    return (
      <button
        key={card.key}
        type="button"
        onClick={() => sendMessage(card.prompt)}
        className="group text-left bg-white dark:bg-[#171a23] rounded-2xl border border-slate-200/80 dark:border-white/10 p-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] hover:shadow-[0_12px_28px_rgba(16,120,90,0.14)] hover:border-emerald-500/50 hover:-translate-y-1 transition-all duration-200 flex flex-col"
      >
        <div className="relative overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 aspect-[4/3] w-full">
          <img
            src={card.imageUrl}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </div>
        <div className="pt-3 px-1 pb-1 flex flex-col flex-1 justify-between gap-2.5">
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
              {title}
            </h4>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {cuisine}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/8 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              <Flame className="h-3 w-3 text-amber-500" />
              {card.kcal} {t.kcalUnit}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/8 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              <Clock className="h-3 w-3 text-teal-600" />
              {card.time} {t.minUnit}
            </span>
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                isEasy
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
              }`}
            >
              {t.difficultyLabels[card.difficulty]}
            </span>
          </div>
        </div>
      </button>
    );
  };

  if (loadingThread) {
    return (
      <div className="flex-1 flex items-center justify-center py-24 text-sm text-slate-500 dark:text-slate-400">
        {t.loadingThread}
      </div>
    );
  }

  if (showHeroSurface) {
    return (
      <div className="space-y-6 pb-8">
        {/* TOP LAYER: Live Hourly Trending Recipes in India Auto-Swipe Hero Banner */}
        <TrendingIndiaBanner
          onAskChefGenie={handleAskTrending}
          askButtonLabel={t.askChefGenie}
          language={language}
        />

        {/* Interactive Chat Composer Hub (with Upload, Mic & Ingredient Matcher CTA) */}
        <section className="rounded-2xl bg-white dark:bg-[#171a23] border border-slate-200/80 dark:border-white/10 p-5 sm:p-6 shadow-[0_2px_12px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.heroTitle}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t.heroSubtitle}
              </p>
            </div>
            <Link
              to="/app/ingredients"
              onClick={(e) => triggerWave('ingredients', e)}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-500 dark:text-slate-950 px-4 py-2 text-xs font-bold text-white shadow-xs hover:shadow-md transition-all whitespace-nowrap self-start sm:self-auto shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.navIngredients}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {composer(false)}

          {/* Color-coded quick prompt buttons with hover effects */}
          <div className="flex flex-wrap gap-2 pt-1">
            {t.quickPrompts.map((prompt, idx) => {
              const colorClasses = [
                'border-indigo-200 bg-indigo-50/70 text-indigo-800 hover:bg-[#635bff] hover:text-white hover:border-[#635bff] dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200 dark:hover:bg-[#635bff]',
                'border-amber-200 bg-amber-50/80 text-amber-900 hover:bg-amber-400 hover:text-slate-900 hover:border-amber-400 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-400 dark:hover:text-slate-900',
                'border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-600',
                'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:border-white/15 dark:bg-white/6 dark:text-slate-200 dark:hover:bg-white dark:hover:text-slate-900',
              ][idx % 4];
              return (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all hover:shadow-sm active:scale-[0.98] ${colorClasses}`}
                >
                  {prompt}
                </button>
              );
            })}
          </div>
        </section>

        {/* Recommended Recipes Grid (Interactive Photo Suggestions) */}
        <section className="space-y-3.5">
          <div className="flex items-end justify-between gap-3 px-1">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Utensils className="h-4.5 w-4.5 text-[#635bff]" />
                {t.recommendedTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.recommendedSubtitle}
              </p>
            </div>
            <Link
              to="/app/recipes"
              className="rounded-full bg-white dark:bg-[#171a23] border border-slate-200 dark:border-white/10 hover:border-[#635bff] hover:text-[#4f46e5] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap"
            >
              {t.browseCatalog}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {RECOMMENDED_CARDS.map(renderRecipeCard)}
          </div>
        </section>

        {/* Popular Across Cuisines Grid */}
        <section className="space-y-3.5">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white px-1 flex items-center gap-2">
            <Flame className="h-4.5 w-4.5 text-amber-500" />
            {t.popularTitle}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {POPULAR_CARDS.map(renderRecipeCard)}
          </div>
        </section>
      </div>
    );
  }

  // Focused chat view when user clicked/typed into chat OR conversation is active
  if (isEmptyState && !showHeroSurface) {
    return (
      <div className="flex-1 flex flex-col min-h-[calc(100vh-104px)] bg-white dark:bg-[#171a23] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-7 py-3 border-b border-slate-100 dark:border-white/8">
          <button
            type="button"
            onClick={() => {
              setChatEngaged(false);
              setInput('');
              setAttachedImage(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-[#635bff]/10 hover:text-[#4f46e5] dark:bg-white/8 dark:hover:bg-[#635bff]/20 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            {t.showTrending}
          </button>
          <Link
            to="/app/ingredients"
            onClick={(e) => triggerWave('ingredients', e)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.navIngredients}
          </Link>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-7 py-10">
          <div className="max-w-2xl w-full text-center space-y-5">
            <AppLogo className="mx-auto h-14 w-14" />
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.heroTitle}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t.heroSubtitle}
              </p>
            </div>
            <div className="text-left">{composer(true)}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-[calc(100vh-104px)] bg-white dark:bg-[#171a23] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Scrollable active chat thread */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 space-y-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.map((msg, idx) => (
            <div key={msg.id}>
              {msg.role === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#2e3b35] dark:bg-emerald-600 px-4 py-2.5 text-[14.5px] leading-relaxed text-white shadow-sm whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <AppLogo className="mt-0.5 h-8 w-8" />

                  <div className="min-w-0 flex-1 space-y-4 rounded-2xl rounded-tl-sm bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/8 p-4 sm:p-5">
                    {/* Strictly 1 or 2 exact photos of the requested dish */}
                    {msg.recipeCards && msg.recipeCards.length > 0 && (
                      <ExactRecipePhotos cards={msg.recipeCards} labelPrefix={t.exactPhotosLabel} />
                    )}

                    {/* Formatted Recipe Response */}
                    <div className="chat-markdown text-slate-800 dark:text-slate-100">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>

                    {/* Grounded Web Source Links */}
                    {msg.webSources && msg.webSources.length > 0 && (
                      <div className="pt-3 border-t border-slate-200/70 dark:border-white/10">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                          {t.sourcesLabel}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.webSources.slice(0, 5).map((src, sIdx) => (
                            <a
                              key={`${src.url}-${sIdx}`}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/12 bg-white dark:bg-[#1e2230] px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-[#635bff] hover:text-[#4f46e5] transition-colors max-w-[260px]"
                            >
                              <Globe className="h-3 w-3 shrink-0 text-[#635bff]" />
                              <span className="truncate">{getDomainLabel(src.url, src.domain)}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Interactive Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/12 bg-white dark:bg-[#1e2230] hover:bg-[#635bff] hover:text-white hover:border-[#635bff] px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 transition-all"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                            {t.copied}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            {t.copy}
                          </>
                        )}
                      </button>

                      {idx === messages.length - 1 && lastPrompt && (
                        <button
                          type="button"
                          onClick={() => sendMessage(lastPrompt)}
                          disabled={streaming}
                          className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-400 hover:text-slate-900 px-3 py-1 text-xs font-medium text-amber-900 dark:text-amber-200 transition-all disabled:opacity-40"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {t.tryAgain}
                        </button>
                      )}
                    </div>

                    {/* Follow-up prompt chips */}
                    {idx === messages.length - 1 &&
                      !streaming &&
                      msg.followUps &&
                      msg.followUps.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {msg.followUps.map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => sendMessage(f)}
                              className="rounded-full border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 hover:bg-[#635bff] hover:text-white hover:border-[#635bff] px-3 py-1.5 text-xs font-medium text-indigo-800 dark:text-indigo-200 transition-all"
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Active streaming response */}
          {streaming && (
            <div className="flex items-start gap-3">
              <AppLogo className="mt-0.5 h-8 w-8 animate-pulse" />
              <div className="min-w-0 flex-1 space-y-3 rounded-2xl rounded-tl-sm bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/8 p-4 sm:p-5">
                {streamCards.length > 0 && (
                  <ExactRecipePhotos cards={streamCards} labelPrefix={t.exactPhotosLabel} />
                )}

                <div className="chat-markdown text-slate-800 dark:text-slate-100">
                  {streamText ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
                  ) : (
                    <p className="text-sm text-slate-500 dark:text-slate-400 animate-pulse">
                      {t.searchingLabel}
                    </p>
                  )}
                </div>

                {streamSources.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {streamSources.slice(0, 4).map((src, sIdx) => (
                      <span
                        key={`${src.url}-${sIdx}`}
                        className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#1e2230] border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        <Globe className="h-3 w-3 text-[#635bff]" />
                        {getDomainLabel(src.url, src.domain)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {lastError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
              <span>{lastError}</span>
              {lastPrompt && (
                <button
                  type="button"
                  onClick={() => sendMessage(lastPrompt)}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 font-semibold shrink-0 transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  {t.retryLabel}
                </button>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Pinned bottom composer */}
      <div className="shrink-0 bg-slate-50/70 dark:bg-[#141720] px-4 sm:px-7 py-3.5 border-t border-slate-200/70 dark:border-white/8">
        <div className="max-w-3xl mx-auto">{composer(true)}</div>
      </div>
    </div>
  );
}
