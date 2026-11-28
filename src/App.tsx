/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Timer, 
  History as HistoryIcon, 
  BarChart3, 
  Settings, 
  Menu, 
  Play, 
  Square, 
  RotateCcw, 
  Mic, 
  ChevronRight, 
  ChevronLeft,
  Flame, 
  CheckCircle2, 
  Clock, 
  ArrowDown,
  TrendingUp,
  FunctionSquare,
  FlaskConical,
  Globe2,
  BookOpen,
  Languages,
  GanttChartSquare,
  Moon,
  User,
  Palette,
  Sun,
  Eye,
  EyeOff
} from 'lucide-react';
import { BarChart, Bar, XAxis, ResponsiveContainer, Cell, LabelList } from 'recharts';
import {
  VoiceActionCommand,
  VoiceEngineMode,
  VoskCacheState,
  isVoskModelCached,
  preloadCachedVoskModel,
  startVoskVoiceListening,
  stopVoskVoiceListening,
  subscribeVoskModelReady,
} from './utils/voiceCommands';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  subscribePwaUpdate,
} from './utils/pwaUpdate';

// --- Types ---
type View = 'TIMER' | 'HISTORY' | 'STATS' | 'GRADE_SELECT' | 'SUBJECT_SELECT' | 'USER_REGISTRATION';

interface HistoryItem {
  id: string;
  questionNumber: number;
  subject: string;
  topic: string;
  time: string;
  date: string;
  fullDate: string;
  timestamp: string;
  color: string;
}

interface UserProfile {
  name: string;
}

interface SessionLapItem {
  time: number;
  subject: string;
}

const parseDisplayDurationMs = (timeStr: string): number => {
  const parts = (timeStr || '00:00').split(':').map((part) => {
    const num = Number(part);
    return Number.isFinite(num) ? num : 0;
  });
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  return 0;
};

const formatSessionDuration = (ms: number): string => {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

interface CompletedSessionSummary {
  questions: SessionLapItem[];
  totalTimeMs: number;
  completedAt: string;
}

// --- Mock Data ---
const HISTORY_DATA: HistoryItem[] = [];

// --- Components ---

const ViewContainer = ({ children, isDarkMode }: { children: React.ReactNode, isDarkMode: boolean }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -10 }}
    className="w-full max-w-[480px] mx-auto px-6 pt-24 pb-32 min-h-screen"
  >
    {children}
  </motion.div>
);

// Fixed per-character slots eliminate horizontal digit jitter while the stopwatch runs.
const FixedStopwatchDigits = ({
  main,
  sub,
  mainClassName,
  subClassName,
  className = '',
}: {
  main: string;
  sub: string;
  mainClassName: string;
  subClassName: string;
  className?: string;
}) => {
  const renderChars = (text: string) =>
    Array.from(text).map((char, idx) => (
      <span
        key={idx}
        className={`inline-flex justify-center shrink-0 ${
          char === ':' ? 'w-[0.28em]' : char === '.' ? 'w-[0.24em]' : 'w-[1ch]'
        }`}
      >
        {char}
      </span>
    ));

  return (
    <div className={`flex items-baseline justify-center tabular-nums tracking-normal [font-kerning:none] select-none ${className}`}>
      <span className={`inline-flex items-baseline ${mainClassName}`}>
        {renderChars(main)}
      </span>
      <span className={`inline-flex items-baseline ${subClassName}`}>
        {renderChars(sub)}
      </span>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('studyflow_user');
    return saved ? JSON.parse(saved) : null;
  });
  
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('studyflow_darkmode');
    return saved === 'true';
  });

  const [dailyGoal, setDailyGoal] = useState<number>(() => {
    const saved = localStorage.getItem('studyflow_goal');
    return saved ? parseInt(saved, 10) : 20;
  });
  const [showMaxTime, setShowMaxTime] = useState(false);
  const [showQuestionCount, setShowQuestionCount] = useState<boolean>(() => {
    const saved = localStorage.getItem('studyflow_show_question_count');
    return saved !== null ? saved === 'true' : true;
  });

  useEffect(() => {
    localStorage.setItem('studyflow_show_question_count', showQuestionCount.toString());
  }, [showQuestionCount]);

  const [selectedGrade, setSelectedGrade] = useState<number | null>(() => {
    const saved = localStorage.getItem('studyflow_grade');
    return saved ? parseInt(saved, 10) : null;
  });

  const [currentView, setCurrentView] = useState<View>(() => {
    const savedUser = localStorage.getItem('studyflow_user');
    const savedGrade = localStorage.getItem('studyflow_grade');
    if (!savedUser) return 'USER_REGISTRATION';
    return savedGrade ? 'SUBJECT_SELECT' : 'GRADE_SELECT';
  });

  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [isVoiceMode, setIsVoiceMode] = useState(false);
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngineMode>('vosk');
  const [voiceStatus, setVoiceStatus] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [voskCacheState, setVoskCacheState] = useState<VoskCacheState>(() =>
    isVoskModelCached() ? 'ready' : 'checking'
  );

  // Warm up the offline Vosk model from IndexedDB on startup only if already downloaded once.
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeVoskModelReady(() => {
      if (active) setVoskCacheState('ready');
    });

    const startPreload = () => {
      if (!active) return;
      void preloadCachedVoskModel((nextState) => {
        if (active) setVoskCacheState(nextState);
      });
    };

    const idleWin = window as unknown as {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof idleWin.requestIdleCallback === 'function') {
      const idleId = idleWin.requestIdleCallback(startPreload, { timeout: 500 });
      return () => {
        active = false;
        unsubscribe();
        idleWin.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(startPreload, 250);
    return () => {
      active = false;
      unsubscribe();
      window.clearTimeout(timerId);
    };
  }, []);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [tempGoal, setTempGoal] = useState(dailyGoal);

  const [isDragging, setIsDragging] = useState(false);
  const [dragMoved, setDragMoved] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeftState, setScrollLeftState] = useState(0);
  const [wakeLock, setWakeLock] = useState<any>(null);
  const [isUpdateReady, setIsUpdateReady] = useState(false);

  useEffect(() => subscribePwaUpdate(setIsUpdateReady), []);

  // --- Persistence ---
  const saveStats = (history: HistoryItem[]) => {
    localStorage.setItem('studyflow_history', JSON.stringify(history));
  };

  // --- Stats Data ---

  const getSubjectWeeklyData = (subject: string) => {
    const today = new Date();
    const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    
    // Create last 7 days map
    const weeklyData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(today.getDate() - i);
      weeklyData.push({ 
        day: days[d.getDay()], 
        dateStr: d.toLocaleDateString('tr-TR'),
        questions: 0 
      });
    }

    if (subject === 'Hepsi') {
      historyList.forEach(item => {
        const itemDate = item.fullDate || '';
        const dataIndex = weeklyData.findIndex(d => d.dateStr === itemDate);
        if (dataIndex !== -1) {
          weeklyData[dataIndex].questions += item.questionNumber;
        }
      });
    } else {
      historyList.filter(item => item.subject === subject).forEach(item => {
        const itemDate = item.fullDate || '';
        const dataIndex = weeklyData.findIndex(d => d.dateStr === itemDate);
        if (dataIndex !== -1) {
          weeklyData[dataIndex].questions += item.questionNumber;
        }
      });
    }

    return weeklyData.map(({ day, questions }) => ({ day, questions }));
  };

  const [activeStatSubject, setActiveStatSubject] = useState<string | null>('Hepsi');

  useEffect(() => {
    if (selectedGrade && !activeStatSubject) {
      setActiveStatSubject('Hepsi');
    }
  }, [selectedGrade, activeStatSubject]);
  const [registrationName, setRegistrationName] = useState('');
  const [time, setTime] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [laps, setLaps] = useState<SessionLapItem[]>([]);
  const [lastCompletedSession, setLastCompletedSession] = useState<CompletedSessionSummary | null>(() => {
    try {
      const saved = localStorage.getItem('studyflow_last_session');
      return saved ? (JSON.parse(saved) as CompletedSessionSummary) : null;
    } catch {
      return null;
    }
  });
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);
  const [sessionTotalMs, setSessionTotalMs] = useState(0);

  useEffect(() => {
    try {
      if (lastCompletedSession) {
        localStorage.setItem('studyflow_last_session', JSON.stringify(lastCompletedSession));
      } else {
        localStorage.removeItem('studyflow_last_session');
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [lastCompletedSession]);
  
  // Refs
  const startTimeRef = useRef<number>(0);
  const stateRef = useRef({ isActive, time, laps, selectedSubject });
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    stateRef.current = { isActive, time, laps, selectedSubject };
  }, [isActive, time, laps, selectedSubject]);

  useEffect(() => {
    localStorage.setItem('studyflow_darkmode', isDarkMode.toString());
  }, [isDarkMode]);
  
  // Dynamic stats state
  const [historyList, setHistoryList] = useState<HistoryItem[]>(() => {
    const saved = localStorage.getItem('studyflow_history');
    return saved ? JSON.parse(saved) : HISTORY_DATA;
  });

  // Persistence effect
  useEffect(() => {
    localStorage.setItem('studyflow_history', JSON.stringify(historyList));
  }, [historyList]);
  
  const todayDateStr = new Date().toLocaleDateString('tr-TR');
  const todayHistoryItems = historyList.filter((item) => item.fullDate === todayDateStr);
  const todaySolved = todayHistoryItems.reduce((acc, curr) => acc + curr.questionNumber, 0);
  const todayTimeMs = todayHistoryItems.reduce(
    (acc, curr) => acc + parseDisplayDurationMs(curr.time),
    0
  );

  // Dynamic Subjects List based on Grade
  const getSubjects = () => {
    const base = [
      { id: 'tr', name: 'Türkçe', icon: <BookOpen size={24} />, color: 'blue' },
      { id: 'math', name: 'Matematik', icon: <FunctionSquare size={24} />, color: 'blue' },
    ];

    const isOrtaokul = selectedGrade && selectedGrade <= 8;
    const isLise = selectedGrade && selectedGrade >= 9;

    const subjects = [...base];

    if (isOrtaokul) {
      subjects.push({ id: 'sci', name: 'Fen Bilimleri', icon: <FlaskConical size={24} />, color: 'blue' });
      
      if (selectedGrade === 8) {
        subjects.push({ id: 'hist', name: 'T.C. İnkılap Tarihi', icon: <GanttChartSquare size={24} />, color: 'blue' });
        subjects.push({ id: 'din', name: 'Din Kültürü', icon: <Moon size={24} />, color: 'blue' });
      } else {
        subjects.push({ id: 'soc', name: 'Sosyal Bilgiler', icon: <Globe2 size={24} />, color: 'blue' });
        subjects.push({ id: 'din', name: 'Din Kültürü', icon: <Moon size={24} />, color: 'blue' });
      }
    } else if (isLise) {
      subjects.push({ id: 'fiz', name: 'Fizik', icon: <FlaskConical size={24} />, color: 'blue' });
      subjects.push({ id: 'kim', name: 'Kimya', icon: <FlaskConical size={24} />, color: 'blue' });
      subjects.push({ id: 'biy', name: 'Biyoloji', icon: <FlaskConical size={24} />, color: 'blue' });
    }

    subjects.push({ id: 'eng', name: 'İngilizce', icon: <Languages size={24} />, color: 'blue' });
    
    return subjects;
  };

  const currentSubjects = getSubjects();
  const lastVoiceTriggerRef = useRef<number>(0);

  const executeVoiceAction = (action: 'basla' | 'dur' | 'cozdum' | 'tamam') => {
    const now = Date.now();
    if (now - lastVoiceTriggerRef.current < 850) return;

    if (action === 'basla') {
      if (!stateRef.current.isActive) {
        lastVoiceTriggerRef.current = now;
        setIsActive(true);
      }
      return;
    }

    if (action === 'dur' || action === 'cozdum') {
      if (stateRef.current.isActive || stateRef.current.time > 0) {
        lastVoiceTriggerRef.current = now;
        const currentTime = stateRef.current.time;
        setIsActive(false);
        if (currentTime > 0) {
          setLaps((prev) => [{ time: currentTime, subject: stateRef.current.selectedSubject || 'Genel' }, ...prev]);
        }
        setTime(0);
      }
      return;
    }

    if (action === 'tamam') {
      lastVoiceTriggerRef.current = now;
      handleComplete();
    }
  };

  const matchSubjectFromText = (rawText: string): boolean => {
    const transcript = rawText.toLocaleLowerCase('tr-TR').trim();
    if (!transcript) return false;
    const words = transcript.split(/\s+/).filter(Boolean);
    const subjectsList = getSubjects();

    for (const sub of subjectsList) {
      const subName = sub.name.toLocaleLowerCase('tr-TR');
      const parts = subName.split(/\s+/).filter((part) => part.length >= 3 && !part.includes('.'));
      if (transcript === subName || parts.some((part) => words.includes(part))) {
        setSelectedSubject(sub.name);
        return true;
      }
    }
    return false;
  };

  const handleWebSpeechTranscript = (rawText: string): boolean => {
    const transcript = rawText
      .toLocaleLowerCase('tr-TR')
      .replace(/[.,!?;:'"()]/g, ' ')
      .trim();
    if (!transcript) return false;

    const words = transcript.split(/\s+/).filter(Boolean);
    let matched = false;
    if (words.some((w) => w === 'tamam' || w === 'bitir' || w === 'bitti')) {
      executeVoiceAction('tamam');
      matched = true;
    } else if (
      words.some(
        (w) =>
          w === 'dur' ||
          w === 'durdur' ||
          w === 'çözdüm' ||
          w === 'çözüldü' ||
          w === 'çözdü' ||
          w === 'çözdün'
      )
    ) {
      executeVoiceAction('cozdum');
      matched = true;
    } else if (words.some((w) => w === 'başla' || w === 'başlat')) {
      executeVoiceAction('basla');
      matched = true;
    }

    if (matchSubjectFromText(transcript)) {
      matched = true;
    }
    return matched;
  };

  // Voice Recognition Logic (Vosk open-vocabulary + confidence/RMS gate + Web Speech fallback)
  useEffect(() => {
    let cancelled = false;
    let recognition: any = null;
    let restartTimer: number | undefined;

    if (!isVoiceMode) {
      stopVoskVoiceListening();
      setVoiceStatus(null);
      return;
    }

    if (voiceEngine === 'vosk') {
      startVoskVoiceListening({
        onCommand: (command: VoiceActionCommand) => {
          if (cancelled) return;
          executeVoiceAction(command);
        },
        onSubjectText: (text) => {
          if (cancelled) return;
          matchSubjectFromText(text);
        },
        onStatus: (text) => {
          if (!cancelled) {
            setVoiceStatus({ type: 'info', text });
          }
        },
        onError: (errMessage) => {
          if (cancelled) return;
          setVoiceStatus({ type: 'error', text: errMessage });
          setIsVoiceMode(false);
        },
      }).catch(() => {
        // Handled by onError callback
      });

      return () => {
        cancelled = true;
        stopVoskVoiceListening();
      };
    }

    if (!('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)) {
      setVoiceStatus({
        type: 'error',
        text: 'Bu tarayıcı Web Speech API desteklemiyor. Çevrimdışı Vosk modunu seçebilirsiniz.',
      });
      setIsVoiceMode(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.lang = 'tr-TR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognition.onresult = (event: any) => {
      let combinedTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const result = event.results[i];
        for (let j = 0; j < result.length; j++) {
          combinedTranscript += ` ${result[j].transcript}`;
        }
      }
      handleWebSpeechTranscript(combinedTranscript);
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'no-speech') return;
      console.error('Speech Recognition Error:', event.error);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceStatus({ type: 'error', text: 'Mikrofon izni verilmedi.' });
        setIsVoiceMode(false);
      } else if (event.error === 'audio-capture') {
        setVoiceStatus({ type: 'error', text: 'Mikrofon bulunamadı veya kullanılamıyor.' });
        setIsVoiceMode(false);
      } else if (event.error === 'network') {
        setVoiceStatus({
          type: 'error',
          text: 'Tarayıcı ses servisine bağlanılamadı. Çevrimdışı Vosk modunu kullanın.',
        });
      }
    };

    recognition.onend = () => {
      if (!cancelled && isVoiceMode && recognition) {
        restartTimer = window.setTimeout(() => {
          if (cancelled) return;
          try {
            recognition.start();
          } catch {
            // Already started or stopped during unmount
          }
        }, 120);
      }
    };

    try {
      recognition.start();
      setVoiceStatus({ type: 'info', text: 'Tarayıcı ses tanıma aktif (İnternet gerektirir)' });
    } catch {
      setVoiceStatus({ type: 'error', text: 'Ses tanıma başlatılamadı.' });
      setIsVoiceMode(false);
    }

    return () => {
      cancelled = true;
      if (restartTimer !== undefined) window.clearTimeout(restartTimer);
      if (recognition) {
        try {
          recognition.stop();
        } catch {
          // Ignore stop errors during cleanup
        }
      }
    };
  }, [isVoiceMode, voiceEngine]);

  // Timer logic - Highly accurate using timestamps
  useEffect(() => {
    let interval: any = null;
    if (isActive) {
      const now = Date.now();
      // Set the logical start time by subtracting any accumulated time
      startTimeRef.current = now - time;
      // Start continuous session clock on the very first "Başla" until "Tamam"
      setSessionStartTime((prev) => prev ?? now);

      interval = setInterval(() => {
        // Calculate the actual elapsed time since start
        const currentNow = Date.now();
        const elapsed = currentNow - startTimeRef.current;
        setTime(elapsed);
      }, 10);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isActive]);

  // Continuous session elapsed timer (keeps counting while individual questions are paused)
  useEffect(() => {
    if (sessionStartTime === null) {
      setSessionTotalMs(0);
      return;
    }

    setSessionTotalMs(Date.now() - sessionStartTime);
    const interval = setInterval(() => {
      setSessionTotalMs(Date.now() - sessionStartTime);
    }, 250);

    return () => clearInterval(interval);
  }, [sessionStartTime]);

  // --- Wake Lock Management ---
  const requestWakeLock = async () => {
    if ('wakeLock' in navigator) {
      try {
        const lock = await (navigator as any).wakeLock.request('screen');
        setWakeLock(lock);
        console.log('Wake Lock is active');
      } catch (err: any) {
        console.error(`${err.name}, ${err.message}`);
      }
    }
  };

  const releaseWakeLock = () => {
    if (wakeLock !== null) {
      wakeLock.release().then(() => {
        setWakeLock(null);
        console.log('Wake Lock released');
      });
    }
  };

  useEffect(() => {
    if (isActive) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    return () => {
      releaseWakeLock();
    };
  }, [isActive]);

  const handleToggle = () => {
    if (isActive) {
      // Stopping: Save lap and reset
      const currentTime = time; // Capture current value
      if (currentTime > 0) {
        setLaps(prev => [{ time: currentTime, subject: selectedSubject || 'Genel' }, ...prev]);
      }
      setTime(0);
      setIsActive(false);
    } else {
      setIsActive(true);
    }
  };

  const handleComplete = () => {
    const { time: currentTime, laps: currentLaps, selectedSubject: currentSub } = stateRef.current;
    setIsActive(false);
    
    const finalLaps = currentTime > 0 
      ? [{ time: currentTime, subject: currentSub || 'Genel' }, ...currentLaps] 
      : currentLaps;
    
    if (finalLaps.length > 0) {
      const chronologicalQuestions = [...finalLaps].reverse();
      const totalQuestionsTimeMs = chronologicalQuestions.reduce((acc, lap) => acc + lap.time, 0);
      setLastCompletedSession({
        questions: chronologicalQuestions,
        totalTimeMs: totalQuestionsTimeMs,
        completedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      });

      // Group laps by subject
      const subjectGroups: { [key: string]: { totalTime: number, questions: number } } = {};
      
      finalLaps.forEach(lap => {
        if (!subjectGroups[lap.subject]) {
          subjectGroups[lap.subject] = { totalTime: 0, questions: 0 };
        }
        subjectGroups[lap.subject].totalTime += lap.time;
        subjectGroups[lap.subject].questions += 1;
      });

      const newHistoryItems: HistoryItem[] = Object.keys(subjectGroups).map(sub => ({
        id: (Date.now() + Math.random() * 1000).toString(),
        questionNumber: subjectGroups[sub].questions,
        subject: sub,
        topic: 'Çalışma Oturumu',
        time: formatSessionDuration(subjectGroups[sub].totalTime),
        date: 'Bugün',
        fullDate: new Date().toLocaleDateString('tr-TR'),
        timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        color: 'blue'
      }));

      setHistoryList(prev => [...newHistoryItems, ...prev]);
      setLaps([]);
      setTime(0);
    }

    setSessionStartTime(null);
    setSessionTotalMs(0);
    setCurrentView('STATS');
  };

  const formatTime = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    const centiseconds = Math.floor((ms % 1000) / 10);
    return {
      main: `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`,
      sub: `.${centiseconds.toString().padStart(2, '0')}`,
      full: `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${centiseconds.toString().padStart(2, '0')}`
    };
  };

  const timeDisplay = formatTime(time);
  const sessionTotalFormatted = formatSessionDuration(sessionTotalMs);
  const lastLap = laps[0]?.time;
  const secondLastLap = laps[1]?.time;
  const isBetterThanPrev = (lastLap !== undefined && secondLastLap !== undefined) ? lastLap < secondLastLap : true;
  const lastLapDisplay = lastLap !== undefined ? formatTime(lastLap) : null;

  const todayAvgSpeedSeconds = todaySolved > 0 ? todayTimeMs / todaySolved / 1000 : 0;
  const todayHours = Math.floor(todayTimeMs / (1000 * 60 * 60));
  const todayMinutes = Math.floor((todayTimeMs % (1000 * 60 * 60)) / (1000 * 60));
  const todaySeconds = Math.floor((todayTimeMs % (1000 * 60)) / 1000);
  const todayAvgMin = Math.floor(todayAvgSpeedSeconds / 60);
  const todayAvgSec = Math.floor(todayAvgSpeedSeconds % 60);

  // --- RENDERING VIEWS ---

  const renderUserRegistration = () => {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-6">
        <div className={`w-full max-w-[440px] rounded-[32px] p-8 shadow-timer border transition-colors ${
          isDarkMode ? 'bg-slate-900 border-slate-800 shadow-slate-900/50' : 'bg-white border-blue-50 shadow-timer'
        }`}>
          <div className="flex justify-center mb-6">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-blue-600 ${
              isDarkMode ? 'bg-slate-800' : 'bg-blue-50'
            }`}>
              <User size={32} />
            </div>
          </div>
          <h1 className={`text-3xl font-bold text-center mb-2 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>Hoş Geldin!</h1>
          <p className={`text-center mb-8 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Devam etmek için ismini yaz.</p>
          
          <input 
            type="text" 
            placeholder="İsmin"
            value={registrationName}
            onChange={(e) => setRegistrationName(e.target.value)}
            className={`w-full h-14 rounded-2xl px-6 font-bold focus:outline-none transition-all mb-6 border ${
              isDarkMode 
                ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500 focus:border-blue-500' 
                : 'bg-slate-50 border-slate-100 text-slate-900 placeholder-slate-400 focus:border-blue-300'
            }`}
          />

          <button 
            onClick={() => {
              if (registrationName.trim()) {
                const newUser = { name: registrationName.trim(), avatarSeed: registrationName.trim() };
                setUser(newUser);
                localStorage.setItem('studyflow_user', JSON.stringify(newUser));
                setCurrentView('GRADE_SELECT');
              }
            }}
            disabled={!registrationName.trim()}
            className={`w-full h-14 bg-blue-600 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition-all hover:bg-blue-700 active:scale-95 ${
              isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-200'
            }`}
          >
            Kaydol <ChevronRight size={20} />
          </button>
        </div>
      </div>
    );
  };

  const renderGradeSelect = () => (
    <div className="flex flex-col items-center justify-center min-h-screen p-6">
      <div className={`w-full max-w-[440px] rounded-[32px] p-8 transition-colors border shadow-timer ${
        isDarkMode ? 'bg-slate-900 border-slate-800 shadow-slate-900/50' : 'bg-white border-blue-50 shadow-timer'
      }`}>
        <div className="flex justify-center mb-6">
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-blue-600 ${
            isDarkMode ? 'bg-slate-800' : 'bg-blue-50'
          }`}>
            <BookOpen size={32} />
          </div>
        </div>
        <h1 className={`text-3xl font-bold text-center mb-2 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>Sınıfını Seç</h1>
        <p className={`text-center mb-8 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Çalışma planını kişiselleştirmek için sınıfını seç.</p>
        
        <div className="space-y-6">
          <div>
            <h2 className="text-xs font-bold text-blue-400 uppercase tracking-widest mb-3">ORTAOKUL</h2>
            <div className="grid grid-cols-2 gap-3">
              {[5, 6, 7, 8].map((grade) => (
                <button
                  key={grade}
                  onClick={() => {
                    setSelectedGrade(grade);
                    localStorage.setItem('studyflow_grade', grade.toString());
                  }}
                  className={`p-4 rounded-2xl border transition-all active:scale-95 flex flex-col items-center justify-center ${
                    selectedGrade === grade 
                      ? 'bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200' 
                      : isDarkMode 
                        ? 'bg-slate-800 border-slate-700 text-slate-500 hover:border-blue-500'
                        : 'bg-white border-slate-100 text-slate-400 hover:border-blue-200'
                  }`}
                >
                  <span className={`text-2xl font-bold ${selectedGrade === grade ? 'text-white' : 'text-blue-600'}`}>{grade}</span>
                  <span className="text-xs font-medium">Sınıf</span>
                </button>
              ))}
            </div>
          </div>
          
          <div>
            <h2 className="text-xs font-bold text-blue-400 uppercase tracking-widest mb-3">LİSE</h2>
            <div className="grid grid-cols-2 gap-3">
              {[9, 10, 11, 12].map((grade) => (
                <button
                  key={grade}
                  onClick={() => {
                    setSelectedGrade(grade);
                    localStorage.setItem('studyflow_grade', grade.toString());
                  }}
                  className={`p-4 rounded-2xl border transition-all active:scale-95 flex flex-col items-center justify-center ${
                    selectedGrade === grade 
                      ? 'bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200' 
                      : isDarkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-500 hover:border-blue-500'
                        : 'bg-white border-slate-100 text-slate-400 hover:border-blue-200'
                  }`}
                >
                  <span className={`text-2xl font-bold ${selectedGrade === grade ? 'text-white' : 'text-blue-600'}`}>{grade}</span>
                  <span className="text-xs font-medium">Sınıf</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <button 
          onClick={() => selectedGrade && setCurrentView('SUBJECT_SELECT')}
          disabled={!selectedGrade}
          className="w-full h-14 bg-blue-600 text-white font-bold rounded-2xl mt-8 flex items-center justify-center gap-2 shadow-lg shadow-blue-200 disabled:opacity-50 transition-all hover:bg-blue-700 active:scale-95"
        >
          Devam Et <ChevronRight size={20} />
        </button>
      </div>
      
      <div className={`mt-8 flex items-center gap-2 font-bold ${isDarkMode ? 'text-blue-600/50' : 'text-blue-600/30'}`}>
        <Flame size={18} /> STUDYFLOW
      </div>
    </div>
  );

  const renderSubjectSelect = () => {
    return (
      <ViewContainer isDarkMode={isDarkMode}>
        <div className="text-center mb-8">
          <h2 className={`text-3xl font-bold mb-2 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Dersini Seç</h2>
          <p className={isDarkMode ? 'text-slate-400' : 'text-slate-500'}>Hangi dersten soru çözeceksin?</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {currentSubjects.map((sub) => (
            <button
              key={sub.id}
              onClick={() => {
                setSelectedSubject(sub.name);
                setCurrentView('TIMER');
              }}
              className={`p-6 rounded-3xl border transition-all active:scale-95 flex flex-col items-center justify-center gap-4 ${
                selectedSubject === sub.name
                  ? `bg-blue-600 border-blue-600 text-white shadow-xl ${isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-200'}`
                  : isDarkMode
                    ? 'bg-slate-900 border-slate-800 text-slate-100 hover:border-blue-500 shadow-sm'
                    : 'bg-white border-slate-100 text-slate-900 hover:border-blue-200 shadow-sm'
              }`}
            >
              <div className={`p-3 rounded-full ${selectedSubject === sub.name ? 'bg-white/20' : isDarkMode ? 'bg-slate-800 text-blue-400' : 'bg-slate-50 text-blue-600'}`}>
                {sub.icon}
              </div>
              <span className="font-bold text-lg text-center leading-tight">{sub.name}</span>
            </button>
          ))}
        </div>
      </ViewContainer>
    );
  };

  const renderDialCounters = (variant: 'dial' | 'landscape') => {
    if (isActive) return null;

    const isLandscape = variant === 'landscape';
    const basePillClass = `pointer-events-none absolute flex items-center gap-1.5 rounded-full border tabular-nums ${
      isLandscape ? 'px-4 py-1.5 shadow-sm' : 'px-3 py-1'
    } ${
      isDarkMode
        ? isLandscape
          ? 'bg-slate-900/90 border-slate-800'
          : 'bg-slate-800 border-slate-700'
        : isLandscape
          ? 'bg-white border-slate-200/80'
          : 'bg-slate-50 border-slate-100'
    }`;

    return (
      <>
        <div
          aria-label="Toplam geçen süre"
          className={`${basePillClass} ${
            isLandscape ? 'top-[clamp(0.75rem,4.5dvh,1.75rem)]' : 'top-6'
          }`}
        >
          <span
            className={`font-bold uppercase tracking-wider ${
              isLandscape ? 'text-[11px]' : 'text-[9px]'
            } ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}
          >
            TOPLAM
          </span>
          <span
            className={`font-bold ${isLandscape ? 'text-xs' : 'text-[10px]'} ${
              isDarkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {sessionTotalFormatted}
          </span>
        </div>

        <div
          aria-label="Son tur süresi"
          className={`${basePillClass} ${
            isLandscape ? 'bottom-[clamp(0.75rem,4.5dvh,1.75rem)]' : 'bottom-6'
          }`}
        >
          <span className={`font-bold ${isLandscape ? 'text-xs' : 'text-[10px]'} text-slate-400`}>
            {lastLapDisplay ? lastLapDisplay.full : '00:00.00'}
          </span>
          {lastLap !== undefined && secondLastLap !== undefined && (
            isBetterThanPrev ? (
              <ArrowDown size={isLandscape ? 16 : 14} className="text-green-500 stroke-[3px]" />
            ) : (
              <motion.div animate={{ rotate: 180 }}>
                <ArrowDown size={isLandscape ? 16 : 14} className="text-red-500 stroke-[3px]" />
              </motion.div>
            )
          )}
        </div>
      </>
    );
  };

  const renderQuestionCountBadge = (variant: 'card' | 'landscape') => {
    if (isActive || !showQuestionCount) return null;
    const isLandscape = variant === 'landscape';

    return (
      <div
        aria-label={`Çözülen soru sayısı: ${laps.length}`}
        className={`pointer-events-none absolute z-20 flex items-baseline gap-1 tabular-nums select-none ${
          isLandscape
            ? 'top-[clamp(0.75rem,4.5dvh,1.75rem)] right-[clamp(1rem,4vw,2rem)]'
            : 'top-6 right-7'
        } ${isDarkMode ? 'text-slate-600' : 'text-slate-300'}`}
      >
        <span className={`font-bold leading-none ${isLandscape ? 'text-xl' : 'text-lg'}`}>
          {laps.length}
        </span>
        <span className={`font-bold uppercase tracking-wider leading-none ${isLandscape ? 'text-[10px]' : 'text-[9px]'}`}>
          Soru
        </span>
      </div>
    );
  };

  const renderTimer = () => (
    <>
      <div
        onClick={handleToggle}
        role="button"
        tabIndex={0}
        aria-label={isActive ? 'Kronometreyi durdur' : 'Kronometreyi başlat'}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggle();
          }
        }}
        className={`mobile-landscape-only fixed inset-0 z-50 w-screen h-dvh select-none cursor-pointer transition-colors ${
          isDarkMode ? 'bg-slate-950 text-white' : 'bg-surface-bg text-slate-900'
        }`}
      >
        {renderDialCounters('landscape')}
        {renderQuestionCountBadge('landscape')}
        <FixedStopwatchDigits
          main={timeDisplay.main}
          sub={timeDisplay.sub}
          className="px-4"
          mainClassName="landscape-stopwatch-main font-bold leading-none"
          subClassName={`landscape-stopwatch-sub font-bold ml-1.5 leading-none ${
            isDarkMode ? 'text-slate-500' : 'text-slate-400'
          }`}
        />
      </div>

      <div className="mobile-landscape-hide">
        <ViewContainer isDarkMode={isDarkMode}>
          <div className={`relative rounded-[40px] p-8 shadow-timer border flex flex-col items-center transition-colors ${
            isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-blue-50'
          }`}>
        {renderQuestionCountBadge('card')}
        <div className="relative w-64 h-64 flex items-center justify-center mb-10">
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              cx="128"
              cy="128"
              r="120"
              fill="none"
              stroke={isDarkMode ? '#1e293b' : '#f1f5f9'}
              strokeWidth="8"
            />
            <motion.circle
              cx="128"
              cy="128"
              r="120"
              fill="none"
              stroke="#2563eb"
              strokeWidth="8"
              strokeDasharray="754"
              initial={{ strokeDashoffset: 754 }}
              animate={{ strokeDashoffset: 754 - (754 * (isActive ? 0.75 : 0)) }}
              transition={{ duration: 1 }}
              strokeLinecap="round"
            />
          </svg>
          <FixedStopwatchDigits
            main={timeDisplay.main}
            sub={timeDisplay.sub}
            className="relative z-10"
            mainClassName={`text-6xl sm:text-7xl font-bold leading-none ${isDarkMode ? 'text-white' : 'text-slate-900'}`}
            subClassName={`text-xl sm:text-2xl font-bold ml-1 leading-none ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}
          />
          {renderDialCounters('dial')}
        </div>

        <div className="w-full space-y-4">
          <button 
            onClick={handleToggle}
            className={`w-full h-16 bg-blue-600 text-white rounded-full font-bold text-xl flex items-center justify-center gap-3 shadow-xl active:scale-[0.98] transition-all hover:bg-blue-700 ${
              isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-200'
            }`}
          >
            {isActive ? <Square size={24} fill="white" /> : <Play size={24} fill="white" />}
            {isActive ? 'Durdur' : 'Başlat'}
          </button>
          
          <div className="grid grid-cols-2 gap-4">
            <button 
              onClick={() => { setIsActive(false); setTime(0); }}
              className={`h-14 rounded-full font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                isDarkMode ? 'bg-slate-800 text-slate-100 hover:bg-slate-700' : 'bg-slate-50 text-slate-900 hover:bg-slate-100'
              }`}
            >
              <RotateCcw size={20} /> Sıfırla
            </button>
            <button 
              onClick={handleComplete}
              className={`h-14 rounded-full font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                isDarkMode ? 'bg-slate-800 text-slate-100 hover:bg-slate-700' : 'bg-slate-50 text-slate-900 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 size={20} /> Tamamla
            </button>
          </div>
        </div>
      </div>

      <div className={`mt-8 backdrop-blur-sm rounded-3xl p-6 border shadow-sm transition-colors ${
        isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white/50 border-white'
      }`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-blue-600 shadow-sm ${
              isDarkMode ? 'bg-slate-800' : 'bg-white'
            }`}>
              <Mic size={24} />
            </div>
            <div>
              <h3 className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Sesli Komut</h3>
              <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {voiceEngine === 'vosk'
                  ? voskCacheState === 'ready'
                    ? 'Vosk Türkçe • Çevrimdışı model cihazda hazır'
                    : voskCacheState === 'cached-loading'
                      ? 'Vosk Türkçe • Kayıtlı model önbellekten hazırlanıyor...'
                      : voskCacheState === 'not-cached'
                        ? 'Vosk Türkçe • Çevrimdışı (ilk kullanım ~35 MB)'
                        : 'Vosk Türkçe • Çevrimdışı & Akıllı Filtre'
                  : 'Tarayıcı Ses Tanıma • İnternetli'}
              </p>
            </div>
          </div>
          <button 
            onClick={() => setIsVoiceMode(!isVoiceMode)}
            className={`w-14 h-8 rounded-full transition-all relative ${isVoiceMode ? 'bg-blue-600' : 'bg-slate-200'}`}
          >
            <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${isVoiceMode ? 'left-7' : 'left-1'}`}></div>
          </button>
        </div>

        <div className={`mt-4 pt-4 border-t flex items-center justify-between gap-2 ${
          isDarkMode ? 'border-slate-800' : 'border-slate-100'
        }`}>
          <span className={`text-[11px] font-semibold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Ses Motoru
          </span>
          <button
            onClick={() => setVoiceEngine(voiceEngine === 'vosk' ? 'webspeech' : 'vosk')}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors ${
              isDarkMode
                ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {voiceEngine === 'vosk' ? 'Vosk (Çevrimdışı)' : 'Tarayıcı (Web)'}
          </button>
        </div>

        {voiceStatus && (
          <p className={`mt-3 text-[11px] font-semibold leading-snug ${
            voiceStatus.type === 'error'
              ? (isDarkMode ? 'text-red-400' : 'text-red-600')
              : (isDarkMode ? 'text-blue-400' : 'text-blue-600')
          }`}>
            {voiceStatus.text}
          </p>
        )}
      </div>

      <div className="mt-8 grid grid-cols-3 gap-4 text-center">
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>Başlat</p>
          <span className={`px-3 py-1 border rounded-lg text-xs font-bold shadow-sm ${
            isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-100 text-slate-600'
          }`}>"Başlat"</span>
        </div>
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>Duraklat</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            <span className={`px-3 py-1 border rounded-lg text-xs font-bold shadow-sm ${
              isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-100 text-slate-600'
            }`}>"Dur"</span>
            <span className={`px-3 py-1 border rounded-lg text-xs font-bold shadow-sm ${
              isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-100 text-slate-600'
            }`}>"Çözdüm"</span>
            <span className={`px-3 py-1 border rounded-lg text-xs font-bold shadow-sm ${
              isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-100 text-slate-600'
            }`}>"Çözüldü"</span>
          </div>
        </div>
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>Bitir</p>
          <span className={`px-3 py-1 border rounded-lg text-xs font-bold shadow-sm ${
            isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-100 text-slate-600'
          }`}>"Tamam"</span>
        </div>
      </div>
        </ViewContainer>
      </div>
    </>
  );

  const renderHistory = () => (
    <ViewContainer isDarkMode={isDarkMode}>
      <div className="mb-8">
        <h2 className={`text-4xl font-extrabold mb-2 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Geçmiş</h2>
        <p className={isDarkMode ? 'text-slate-400' : 'text-slate-500'}>Odaklanma yolculuğun ve çözülen sorular.</p>
      </div>

      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className={`h-[1px] flex-1 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}></div>
          <span className={`text-[10px] font-bold tracking-widest uppercase ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>BUGÜN</span>
          <div className={`h-[1px] flex-1 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}></div>
        </div>

        {historyList.map((item) => (
          <motion.div 
            key={item.id}
            whileHover={{ y: -2 }}
            className={`rounded-2xl p-5 border transition-colors ${
              isDarkMode 
                ? 'bg-slate-900 border-slate-800 shadow-none' 
                : 'bg-white border-slate-50 shadow-sm'
            } ${item.date !== 'Bugün' ? 'opacity-60' : ''}`}
          >
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                item.date !== 'Bugün' ? (isDarkMode ? 'bg-slate-800 text-slate-500' : 'bg-slate-100 text-slate-400') : 
                item.color === 'blue' ? (isDarkMode ? 'bg-blue-900/30 text-blue-400' : 'bg-blue-50 text-blue-600') : 
                (isDarkMode ? 'bg-purple-900/30 text-purple-400' : 'bg-purple-50 text-purple-600')
              }`}>
                <CheckCircle2 size={24} />
              </div>
              <div>
                <h4 className={`font-bold transition-colors ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                  {item.date === 'Bugün' ? `${item.questionNumber} Soru Çözüldü` : `Soru #${item.questionNumber}`}
                </h4>
                <p className={`text-xs font-bold uppercase tracking-wider transition-colors ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                  {item.subject} • {item.topic}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className={`flex items-center gap-1 font-bold mb-1 transition-colors ${
                item.date !== 'Bugün' ? (isDarkMode ? 'text-slate-500' : 'text-slate-500') : (isDarkMode ? 'text-blue-400' : 'text-blue-600')
              }`}>
                <Clock size={14} />
                <span>{item.time}</span>
              </div>
              <p className={`text-[10px] font-bold uppercase transition-colors ${isDarkMode ? 'text-slate-600' : 'text-slate-400'}`}>
                {item.date}, {item.timestamp}
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </ViewContainer>
  );

  const renderStats = () => {
    const subjects = getSubjects();
    const currentSubjects = [{ name: 'Hepsi' }, ...subjects];
    const statData = activeStatSubject ? getSubjectWeeklyData(activeStatSubject) : [];

    // Calculate subject-specific stats for the analysis card
    const filteredHistory = activeStatSubject === 'Hepsi' 
      ? historyList 
      : historyList.filter(item => item.subject === activeStatSubject);
      
    const subjectTotalSolved = filteredHistory.reduce((acc, curr) => acc + curr.questionNumber, 0);
    const subjectTotalTimeMs = filteredHistory.reduce(
      (acc, curr) => acc + parseDisplayDurationMs(curr.time),
      0
    );

    const subjectAvgSpeedSeconds = subjectTotalSolved > 0 ? (subjectTotalTimeMs / subjectTotalSolved / 1000) : 0;
    const sAvgMin = Math.floor(subjectAvgSpeedSeconds / 60);
    const sAvgSec = Math.floor(subjectAvgSpeedSeconds % 60);

    const dailyStats = Array.from(new Set(historyList.map(h => h.fullDate))).map(date => {
      const items = historyList.filter(h => h.fullDate === date);
      const questions = items.reduce((sum, item) => sum + item.questionNumber, 0);
      const timeMs = items.reduce((sum, item) => sum + parseDisplayDurationMs(item.time), 0);
      return { date, questions, timeMs };
    });

    const personalRecord = dailyStats.length > 0 ? Math.max(...dailyStats.map(s => s.questions)) : 0;
    const maxDailyTimeMs = dailyStats.length > 0 ? Math.max(...dailyStats.map(s => s.timeMs)) : 0;
    
    const formatMsToShort = (ms: number) => {
      const totalSeconds = Math.floor(ms / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      if (hours > 0) return `${hours}sa ${minutes}dk`;
      return `${minutes}dk`;
    };

    const handleCycleSubject = () => {
      const currentIndex = currentSubjects.findIndex(s => s.name === activeStatSubject);
      const nextIndex = (currentIndex + 1) % currentSubjects.length;
      setActiveStatSubject(currentSubjects[nextIndex].name);
      
      // Auto-scroll the subject tabs when cycling
      if (scrollRef.current) {
        const itemWidth = 100; // approximate
        scrollRef.current.scrollTo({ left: nextIndex * itemWidth, behavior: 'smooth' });
      }
    };

    const handleMouseDown = (e: React.MouseEvent) => {
      if (!scrollRef.current) return;
      setIsDragging(true);
      setDragMoved(false);
      setStartX(e.pageX - scrollRef.current.offsetLeft);
      setScrollLeftState(scrollRef.current.scrollLeft);
    };

    const handleMouseLeave = () => {
      setIsDragging(false);
    };

    const handleMouseUp = () => {
      // Small delay to ensure onClick doesn't see dragMoved as false instantly?
      // Actually onClick happens after mouseUp.
      // We'll reset dragging in a setTimeout to let the click handler use the state.
      setTimeout(() => {
        setIsDragging(false);
      }, 50);
    };

    const handleMouseMove = (e: React.MouseEvent) => {
      if (!isDragging || !scrollRef.current) return;
      
      const x = e.pageX - scrollRef.current.offsetLeft;
      const walk = (x - startX) * 2; // scroll speed
      
      if (Math.abs(x - startX) > 5) {
        setDragMoved(true);
      }
      
      if (dragMoved) {
        e.preventDefault();
        scrollRef.current.scrollLeft = scrollLeftState - walk;
      }
    };

    const safeGoal = Math.max(1, dailyGoal);
    const goalRatio = Math.min(1, todaySolved / safeGoal);
    const goalPercent = Math.min(100, Math.round((todaySolved / safeGoal) * 100));
    const compactRingRadius = 26;
    const compactRingCircumference = 2 * Math.PI * compactRingRadius;
    const todayTotalLabel =
      todayHours > 0
        ? `${todayHours}s ${todayMinutes}dk`
        : todayMinutes > 0
          ? `${todayMinutes}dk ${todaySeconds}sn`
          : `${todaySeconds}sn`;
    const todayAvgLabel =
      todayAvgMin > 0 ? `${todayAvgMin}dk ${todayAvgSec}sn` : `${todayAvgSec}sn`;

    return (
      <ViewContainer isDarkMode={isDarkMode}>
      <div className={`rounded-[36px] p-6 sm:p-7 border mb-4 transition-colors ${
        isDarkMode ? 'bg-slate-900 border-slate-800 shadow-slate-950/50' : 'bg-white border-blue-50 shadow-timer'
      }`}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <span className={`text-[10px] font-bold tracking-widest uppercase ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
              {lastCompletedSession ? `SON ÇALIŞMA • ${lastCompletedSession.completedAt}` : 'SON ÇALIŞMA'}
            </span>
            <h2 className={`text-xl font-extrabold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Soru Çözüm Süreleri
            </h2>
          </div>
          {lastCompletedSession && lastCompletedSession.questions.length > 0 && (
            <span className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
              isDarkMode ? 'bg-blue-950/60 text-blue-400' : 'bg-blue-50 text-blue-600'
            }`}>
              {lastCompletedSession.questions.length} Soru
            </span>
          )}
        </div>

        {lastCompletedSession && lastCompletedSession.questions.length > 0 ? (
          <>
            <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar mb-4">
              {lastCompletedSession.questions.map((question, idx) => {
                const duration = formatTime(question.time);
                return (
                  <div
                    key={`${idx}-${question.subject}`}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl border transition-colors ${
                      isDarkMode ? 'bg-slate-800/70 border-slate-700/70' : 'bg-slate-50/80 border-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        isDarkMode ? 'bg-blue-950 text-blue-400' : 'bg-blue-100/80 text-blue-600'
                      }`}>
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-sm font-bold leading-tight ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                          {idx + 1}. Soru
                        </p>
                        <p className={`text-[10px] font-bold uppercase tracking-wider truncate ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                          {question.subject}
                        </p>
                      </div>
                    </div>
                    <span className={`text-sm font-extrabold tabular-nums shrink-0 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                      {duration.full}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 w-full">
              <div className={`rounded-2xl p-3 text-center ${isDarkMode ? 'bg-slate-800' : 'bg-slate-50'}`}>
                <p className={`text-[10px] font-bold mb-0.5 uppercase tracking-wider ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>OTURUM TOPLAMI</p>
                <p className={`text-base font-extrabold tabular-nums ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                  {formatSessionDuration(lastCompletedSession.totalTimeMs)}
                </p>
              </div>
              <div className={`rounded-2xl p-3 text-center ${isDarkMode ? 'bg-slate-800' : 'bg-slate-50'}`}>
                <p className={`text-[10px] font-bold mb-0.5 uppercase tracking-wider ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>ORTALAMA SORU</p>
                <p className={`text-base font-extrabold tabular-nums ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                  {formatTime(Math.round(lastCompletedSession.totalTimeMs / lastCompletedSession.questions.length)).full}
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className={`rounded-2xl p-5 text-center border border-dashed ${
            isDarkMode ? 'border-slate-800 bg-slate-800/30 text-slate-400' : 'border-slate-200 bg-slate-50/60 text-slate-500'
          }`}>
            <p className="text-xs font-semibold leading-relaxed">
              Henüz tamamlanmış oturum yok. Çalışmayı tamamladığınızda her sorunun çözüm süresi burada listelenir.
            </p>
          </div>
        )}
      </div>

      {/* Compact Daily Goal Card below the question duration list */}
      <div className={`rounded-3xl p-4 sm:p-5 border flex items-center gap-4 mb-8 transition-colors ${
        isDarkMode ? 'bg-slate-900 border-slate-800 shadow-none' : 'bg-white border-blue-50 shadow-sm'
      }`}>
        <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
          <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 64 64">
            <circle cx="32" cy="32" r={compactRingRadius} fill="none" stroke={isDarkMode ? '#1e293b' : '#f1f5f9'} strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r={compactRingRadius}
              fill="none"
              stroke="#2563eb"
              strokeWidth="6"
              strokeDasharray={compactRingCircumference}
              strokeDashoffset={compactRingCircumference * (1 - goalRatio)}
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[11px] font-extrabold text-blue-600 leading-none">{goalPercent}%</span>
        </div>

        <div className="min-w-0 flex-1">
          <span className={`text-[10px] font-bold tracking-widest uppercase block ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
            GÜNLÜK HEDEF
          </span>
          <h3 className={`text-base font-extrabold leading-tight truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
            {todaySolved}/{dailyGoal} soru çözüldü
          </h3>
          <p className={`text-[11px] font-semibold mt-1 truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Bugün {todayTotalLabel} • Ort. {todayAvgLabel}
          </p>
        </div>
      </div>

      <div className="relative mb-8">
        <div 
          ref={scrollRef}
          onMouseDown={handleMouseDown}
          onMouseLeave={handleMouseLeave}
          onMouseUp={handleMouseUp}
          onMouseMove={handleMouseMove}
          className={`flex gap-3 overflow-x-auto no-scrollbar pb-2 px-6 ${isDragging ? 'cursor-grabbing select-none scroll-auto' : 'cursor-grab scroll-smooth'}`}
        >
          {currentSubjects.map((sub) => (
            <button 
              key={sub.name}
              onClick={() => {
                if (!dragMoved) setActiveStatSubject(sub.name);
              }}
              className={`px-6 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all border flex-shrink-0 pointer-events-auto ${
                activeStatSubject === sub.name 
                  ? `bg-blue-600 text-white border-blue-600 shadow-lg ${isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-100'}` 
                  : isDarkMode
                    ? 'bg-slate-900 border-slate-800 text-slate-500 shadow-none'
                    : 'bg-white border-slate-100 text-slate-400 shadow-sm'
              }`}
            >
              {sub.name}
            </button>
          ))}
        </div>
      </div>

      <div className={`rounded-3xl p-6 border mb-6 transition-colors ${
        isDarkMode ? 'bg-slate-900 border-slate-800 shadow-none' : 'bg-white border-slate-50 shadow-sm'
      }`}>
        <div className="flex justify-between items-center mb-6">
          <h3 className={`font-bold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>{activeStatSubject} Haftalık Dağılım</h3>
          <TrendingUp size={20} className="text-blue-600" />
        </div>
        
        <div className="h-48 w-full mt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statData} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
              <Bar dataKey="questions" radius={[6, 6, 0, 0]} barSize={32}>
                {statData.map((entry, index) => (
                  <Cell 
                    key={`cell-${index}`} 
                    fill={index === statData.length - 1 ? '#2563eb' : (isDarkMode ? '#1e293b' : '#e2e8f0')} 
                  />
                ))}
                <LabelList 
                  dataKey="questions" 
                  position="insideTop" 
                  fill={isDarkMode ? "#94a3b8" : "#475569"}
                  style={{ fontSize: '10px', fontWeight: 'bold' }}
                  dy={-15}
                />
              </Bar>
              <XAxis 
                dataKey="day" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: isDarkMode ? '#475569' : '#94a3b8', fontSize: 10, fontWeight: 700 }} 
                dy={10}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <h3 className={`font-bold flex items-center gap-2 mb-4 ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
        <BarChart3 size={20} className="text-blue-600" /> Ders Bazlı Analiz
      </h3>

      <div className="space-y-4">
        <motion.div 
          whileTap={{ scale: 0.98 }}
          onClick={handleCycleSubject}
          className={`rounded-3xl p-6 border gap-4 transition-all cursor-pointer select-none active:ring-2 active:ring-blue-500/20 ${
          isDarkMode ? 'bg-slate-900 border-slate-800 shadow-none hover:bg-slate-800/50' : 'bg-white border-slate-50 shadow-sm hover:bg-slate-50'
        }`}>
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-blue-600 ${
                isDarkMode ? 'bg-blue-900/30' : 'bg-blue-50'
              }`}>
                <BarChart3 size={24} />
              </div>
              <div>
                <h4 className={`font-bold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>{activeStatSubject}</h4>
                <p className={`text-[10px] font-bold uppercase ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>SON 7 GÜN ANALİZİ</p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-2xl font-extrabold text-blue-600">
                {subjectTotalSolved > 0 ? Math.min(100, Math.floor(subjectTotalSolved / (dailyGoal / 10) * 10)) : 0}%
              </span>
              <p className="text-[10px] font-bold text-slate-500 uppercase">Hedef Tamam.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className={`rounded-2xl p-4 border transition-colors ${
              isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50/50 border-slate-50'
            }`}>
              <p className={`text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>TOPLAM SORU</p>
              <p className={`text-xl font-extrabold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                {subjectTotalSolved} <span className="text-xs text-slate-400 font-medium whitespace-nowrap">çözülen</span>
              </p>
            </div>
            <div className={`rounded-2xl p-4 border transition-colors ${
              isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50/50 border-slate-50'
            }`}>
              <p className={`text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>ORTALAMA HIZ</p>
              <p className={`text-xl font-extrabold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                {sAvgMin > 0 ? `${sAvgMin}d ` : ''}{sAvgSec}sn <span className="text-xs text-slate-400 font-medium whitespace-nowrap">soru/baş</span>
              </p>
            </div>
          </div>
        </motion.div>

        <div className="grid grid-cols-2 gap-4">
          <div className={`bg-blue-600 p-6 rounded-3xl shadow-xl flex flex-col justify-between h-44 transition-transform active:scale-95 ${
            isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-100'
          }`}>
            <Flame size={24} className="text-white" fill="white" />
            <div>
              <p className="text-[10px] font-bold text-white/50 uppercase mb-1">ÇALIŞMA SERİSİ</p>
              <p className="text-2xl font-extrabold text-white">
                {Array.from(new Set(historyList.map(h => h.fullDate))).filter(date => {
                  const dayTotal = historyList
                    .filter(h => h.fullDate === date)
                    .reduce((sum, item) => sum + item.questionNumber, 0);
                  return dayTotal >= dailyGoal;
                }).length} Gün
              </p>
            </div>
          </div>
          <motion.div 
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowMaxTime(!showMaxTime)}
            className={`p-6 rounded-3xl border flex flex-col justify-between h-44 transition-all cursor-pointer select-none active:ring-2 active:ring-blue-500/20 ${
              isDarkMode ? 'bg-slate-900 border-slate-800 shadow-none hover:bg-slate-800' : 'bg-white border-slate-50 shadow-sm hover:bg-slate-100'
            }`}>
            <TrendingUp size={24} className="text-blue-600" />
            <div>
              <p className={`text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                {showMaxTime ? 'EN UZUN OTURUM' : 'KİŞİSEL REKOR'}
              </p>
              <p className={`text-2xl font-extrabold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                {showMaxTime ? formatMsToShort(maxDailyTimeMs) : `${personalRecord} Soru`}
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </ViewContainer>
  );
};

  // --- MAIN RENDER ---

  const handleLogout = () => {
    localStorage.removeItem('studyflow_user');
    localStorage.removeItem('studyflow_grade');
    localStorage.removeItem('studyflow_goal');
    localStorage.removeItem('studyflow_history');
    localStorage.removeItem('studyflow_last_session');
    setUser(null);
    setSelectedGrade(null);
    setSelectedSubject(null);
    setHistoryList([]);
    setLastCompletedSession(null);
    setLaps([]);
    setTime(0);
    setIsActive(false);
    setSessionStartTime(null);
    setSessionTotalMs(0);
    setRegistrationName('');
    setCurrentView('USER_REGISTRATION');
    setIsProfileMenuOpen(false);
  };

  const handleResetData = () => {
    localStorage.removeItem('studyflow_history');
    localStorage.removeItem('studyflow_last_session');
    setHistoryList([]);
    setLastCompletedSession(null);
    setLaps([]);
    setTime(0);
    setIsActive(false);
    setSessionStartTime(null);
    setSessionTotalMs(0);
    setIsProfileMenuOpen(false);
  };

  return (
    <div className={`relative min-h-screen transition-colors duration-500 ${currentView === 'TIMER' ? 'timer-active' : ''} ${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-surface-bg text-slate-900'}`}>
      <AnimatePresence mode="wait">
        {currentView === 'USER_REGISTRATION' && (
          <motion.div key="registration" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {renderUserRegistration()}
          </motion.div>
        )}
        {currentView === 'GRADE_SELECT' && (
          <motion.div key="grade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {renderGradeSelect()}
          </motion.div>
        )}
        {currentView === 'SUBJECT_SELECT' && (
          <motion.div key="subject" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {renderSubjectSelect()}
          </motion.div>
        )}
      </AnimatePresence>

      {['TIMER', 'HISTORY', 'STATS'].includes(currentView) && (
        <>
          {/* Side Menu Drawer */}
          <AnimatePresence>
            {isMenuOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[60]"
            />
            <motion.div 
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className={`fixed top-0 left-0 bottom-0 w-[300px] z-[70] shadow-2xl p-8 flex flex-col transition-colors ${
                isDarkMode ? 'bg-slate-900' : 'bg-white'
              }`}
            >
              <div className="flex items-center gap-3 mb-10">
                <Flame className="text-blue-600" fill="#2563eb" />
                <h2 className="text-xl font-black italic tracking-tighter text-blue-600">STUDYFLOW</h2>
              </div>
              
              <div className="flex-1 overflow-y-auto no-scrollbar">
                <p className={`text-[10px] font-bold uppercase tracking-widest mb-4 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>DERS DEĞİŞTİR</p>
                <div className="space-y-2">
                  {currentSubjects.map((sub) => (
                    <button
                      key={sub.id}
                      onClick={() => {
                        setSelectedSubject(sub.name);
                        setIsMenuOpen(false);
                        setCurrentView('TIMER');
                      }}
                      className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${
                        selectedSubject === sub.name 
                          ? (isDarkMode ? 'bg-blue-900/30 text-blue-400' : 'bg-blue-50 text-blue-600') 
                          : (isDarkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-50 text-slate-600')
                      }`}
                    >
                      <div className={`${selectedSubject === sub.name ? 'text-blue-600' : 'text-slate-400'}`}>
                        {React.cloneElement(sub.icon as React.ReactElement, { size: 20 })}
                      </div>
                      <span className="font-bold">{sub.name}</span>
                      {selectedSubject === sub.name && <CheckCircle2 size={16} className="ml-auto" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`mt-auto ${isDarkMode ? 'border-slate-800' : 'border-slate-50'}`}>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Top App Bar */}
      <header className={`mobile-landscape-hide fixed top-0 left-0 w-full h-20 backdrop-blur-md z-[55] px-6 flex items-center justify-between border-b transition-colors ${
        isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-white/80 border-slate-50'
      }`}>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsMenuOpen(true)}
            className={`p-2 -ml-2 active:scale-90 transition-all ${isDarkMode ? 'text-white' : 'text-slate-900'}`}
          >
            <Menu size={24} />
          </button>
          <div className="flex flex-col">
            <h1 className="text-xl font-black tracking-tighter text-blue-600 italic leading-none">STUDYFLOW</h1>
            <p className={`text-[10px] font-bold uppercase tracking-wider ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
              {selectedSubject || 'Ders Seçilmedi'}
            </p>
          </div>
        </div>
        <div className="relative">
          <button 
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className={`w-10 h-10 rounded-full border-2 overflow-hidden flex items-center justify-center transition-all active:scale-90 ${
              isDarkMode ? 'border-slate-800 bg-slate-800 text-blue-400' : 'border-blue-100 bg-white text-blue-600'
            }`}
          >
            <User size={20} />
          </button>

          <AnimatePresence>
            {isProfileMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setIsProfileMenuOpen(false)}></div>
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  className={`absolute right-0 mt-3 w-64 rounded-2xl shadow-2xl border p-2 z-20 transition-colors ${
                    isDarkMode ? 'bg-slate-900 border-slate-800 shadow-slate-950/50' : 'bg-white border-slate-100'
                  }`}
                >
                  <div className={`p-3 border-b mb-1 ${isDarkMode ? 'border-slate-800' : 'border-slate-50'}`}>
                    <p className={`text-xs font-bold uppercase tracking-widest ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>PROFİL VE AYARLAR</p>
                    <p className={`font-bold ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>{user?.name}</p>
                  </div>
                  <button
                    onClick={() => setShowQuestionCount((prev) => !prev)}
                    className={`w-full flex items-center justify-between gap-2 p-3 text-sm font-bold rounded-xl transition-all ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {showQuestionCount ? (
                        <Eye size={18} className="text-blue-500" />
                      ) : (
                        <EyeOff size={18} className="text-slate-400" />
                      )}
                      <span>Soru Sayısı</span>
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      showQuestionCount
                        ? (isDarkMode ? 'bg-blue-900/50 text-blue-300' : 'bg-blue-50 text-blue-600')
                        : (isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500')
                    }`}>
                      {showQuestionCount ? 'Göster' : 'Gizli'}
                    </span>
                  </button>
                  <button 
                    onClick={() => {
                      setIsGoalModalOpen(true);
                      setIsProfileMenuOpen(false);
                      setTempGoal(dailyGoal);
                    }}
                    className={`w-full flex items-center gap-3 p-3 text-sm font-bold rounded-xl transition-all ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <TrendingUp size={18} className="text-blue-500" /> Günlük Hedef Belirle
                  </button>
                  <button 
                    onClick={() => {
                      setCurrentView('GRADE_SELECT');
                      setIsProfileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 p-3 text-sm font-bold rounded-xl transition-all ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <BookOpen size={18} className="text-blue-500" /> Sınıf Değiştir
                  </button>
                  <button 
                    onClick={() => {
                      setIsDarkMode(!isDarkMode);
                      setIsProfileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 p-3 text-sm font-bold rounded-xl transition-all ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {isDarkMode ? <Sun size={18} className="text-yellow-400" /> : <Moon size={18} className="text-blue-500" />}
                    {isDarkMode ? 'Açık Tema' : 'Karanlık Tema'}
                  </button>
                  <button 
                    onClick={handleResetData}
                    className={`w-full flex items-center gap-3 p-3 text-sm font-bold rounded-xl transition-all ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <RotateCcw size={18} className="text-orange-500" /> Verileri Sıfırla
                  </button>
                  <button 
                    onClick={handleLogout}
                    className={`w-full flex items-center gap-3 p-3 text-sm font-bold rounded-xl transition-all mt-1 ${
                      isDarkMode ? 'text-red-400 hover:bg-red-950/30' : 'text-red-500 hover:bg-red-50'
                    }`}
                  >
                    <RotateCcw size={18} className={isDarkMode ? 'text-red-400' : 'text-red-500'} /> Çıkış Yap
                  </button>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Goal Setting Modal */}
      <AnimatePresence>
        {isGoalModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsGoalModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={`relative w-full max-w-[440px] rounded-[32px] p-8 shadow-2xl transition-colors border ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-blue-50 shadow-timer'
              }`}
            >
              <h3 className={`text-2xl font-bold text-center mb-2 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Günlük Hedef</h3>
              <p className={`text-center mb-8 text-sm ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Günde kaç soru çözmeyi hedefliyorsun?</p>
              
              <div className="flex items-center justify-center gap-6 mb-10">
                <button 
                  onClick={() => setTempGoal(Math.max(5, tempGoal - 5))}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all active:scale-90 border ${
                    isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-100 border-slate-100 text-slate-600'
                  }`}
                >-</button>
                <span className="text-5xl font-black text-blue-600 w-24 text-center">{tempGoal}</span>
                <button 
                  onClick={() => setTempGoal(Math.min(200, tempGoal + 5))}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all active:scale-90 border ${
                    isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-100 border-slate-100 text-slate-600'
                  }`}
                >+</button>
              </div>

              <button 
                onClick={() => {
                  setDailyGoal(tempGoal);
                  localStorage.setItem('studyflow_goal', tempGoal.toString());
                  setIsGoalModalOpen(false);
                }}
                className={`w-full h-14 bg-blue-600 text-white font-bold rounded-2xl shadow-lg hover:bg-blue-700 transition-all active:scale-95 ${
                  isDarkMode ? 'shadow-blue-950/40' : 'shadow-blue-200'
                }`}
              >
                Kaydet
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main View Transition */}
      <AnimatePresence mode="wait">
        {currentView === 'TIMER' && (
          <motion.div key="timer" className="timer-motion-wrapper" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            {renderTimer()}
          </motion.div>
        )}
        {currentView === 'HISTORY' && (
          <motion.div key="history" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            {renderHistory()}
          </motion.div>
        )}
        {currentView === 'STATS' && (
          <motion.div key="stats" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            {renderStats()}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Nav Bar */}
      <nav className={`mobile-landscape-hide fixed bottom-0 left-0 w-full h-24 backdrop-blur-md z-40 px-8 flex items-center justify-around border-t shadow-nav rounded-t-[32px] transition-colors ${
        isDarkMode ? 'bg-slate-950/90 border-slate-800 shadow-slate-950/50' : 'bg-white/90 border-slate-100 shadow-nav'
      }`}>
        <button 
          onClick={() => setCurrentView('TIMER')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'TIMER' ? 'text-blue-600' : isDarkMode ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${
            currentView === 'TIMER' ? (isDarkMode ? 'bg-blue-900/30' : 'bg-blue-50') : ''
          }`}>
            <Timer size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">Sayaç</span>
        </button>

        <button 
          onClick={() => setCurrentView('HISTORY')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'HISTORY' ? 'text-blue-600' : isDarkMode ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${
            currentView === 'HISTORY' ? (isDarkMode ? 'bg-blue-900/30' : 'bg-blue-50') : ''
          }`}>
            <HistoryIcon size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">Geçmiş</span>
        </button>

        <button 
          onClick={() => setCurrentView('STATS')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'STATS' ? 'text-blue-600' : isDarkMode ? 'text-slate-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${
            currentView === 'STATS' ? (isDarkMode ? 'bg-blue-900/30' : 'bg-blue-50') : ''
          }`}>
            <BarChart3 size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">İstatistik</span>
        </button>
      </nav>
    </>
  )}

      {/* Decorative Background Elements */}
      <div className="mobile-landscape-hide fixed inset-0 -z-50 pointer-events-none overflow-hidden">
        <div className={`absolute top-[-10%] right-[-5%] w-96 h-96 rounded-full blur-3xl opacity-50 transition-colors ${
          isDarkMode ? 'bg-blue-900/20' : 'bg-blue-100/40'
        }`}></div>
        <div className={`absolute bottom-[-10%] left-[-5%] w-80 h-80 rounded-full blur-3xl opacity-50 transition-colors ${
          isDarkMode ? 'bg-blue-900/10' : 'bg-blue-50/60'
        }`}></div>
      </div>

      {/* Controlled PWA Update Toast */}
      {isUpdateReady && !isActive && (
        <div
          role="status"
          className={`mobile-landscape-hide fixed left-1/2 -translate-x-1/2 z-[65] flex items-center gap-3 px-4 py-2.5 rounded-full border shadow-xl backdrop-blur-md transition-colors ${
            ['TIMER', 'HISTORY', 'STATS'].includes(currentView) ? 'bottom-28' : 'bottom-6'
          } ${
            isDarkMode
              ? 'bg-slate-900/95 border-slate-700 text-slate-100'
              : 'bg-white/95 border-blue-100 text-slate-800'
          }`}
        >
          <span className="text-xs font-bold whitespace-nowrap">Yeni sürüm hazır</span>
          <button
            onClick={() => void applyPwaUpdate()}
            className="px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 active:scale-95 transition-all whitespace-nowrap"
          >
            Güncelle
          </button>
          <button
            onClick={dismissPwaUpdate}
            aria-label="Güncelleme bildirimini kapat"
            className={`px-1.5 text-sm font-bold leading-none ${
              isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
