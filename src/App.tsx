/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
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
  Palette
} from 'lucide-react';
import { BarChart, Bar, XAxis, ResponsiveContainer, Cell } from 'recharts';

// --- Types ---
type View = 'TIMER' | 'HISTORY' | 'STATS' | 'GRADE_SELECT' | 'SUBJECT_SELECT' | 'USER_REGISTRATION';

interface HistoryItem {
  id: string;
  questionNumber: number;
  subject: string;
  topic: string;
  time: string;
  date: string;
  timestamp: string;
  color: string;
}

interface UserProfile {
  name: string;
}

// --- Mock Data ---
const HISTORY_DATA: HistoryItem[] = [
  { id: '1', questionNumber: 42, subject: 'Matematik', topic: 'Türev', time: '02:45', date: '24 Ekim', timestamp: '09:15', color: 'blue' },
  { id: '2', questionNumber: 41, subject: 'Matematik', topic: 'Türev', time: '05:12', date: '24 Ekim', timestamp: '08:42', color: 'purple' },
  { id: '3', questionNumber: 38, subject: 'Fizik', topic: 'Dinamik', time: '12:30', date: '23 Ekim', timestamp: '16:20', color: 'slate' },
  { id: '4', questionNumber: 37, subject: 'Fizik', topic: 'Dinamik', time: '08:15', date: '23 Ekim', timestamp: '15:55', color: 'slate' },
];

const WEEKLY_STATS = [
  { day: 'P', value: 40 },
  { day: 'S', value: 65 },
  { day: 'Ç', value: 85 },
  { day: 'P', value: 100 },
  { day: 'C', value: 50 },
  { day: 'C', value: 30 },
  { day: 'P', value: 75 },
];

// --- Components ---

const ViewContainer = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -10 }}
    className="w-full max-w-[480px] mx-auto px-6 pt-24 pb-32 min-h-screen"
  >
    {children}
  </motion.div>
);

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('studyflow_user');
    return saved ? JSON.parse(saved) : null;
  });
  
  const [dailyGoal, setDailyGoal] = useState<number>(() => {
    const saved = localStorage.getItem('studyflow_goal');
    return saved ? parseInt(saved, 10) : 20;
  });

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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [tempGoal, setTempGoal] = useState(dailyGoal);
  const [registrationName, setRegistrationName] = useState('');
  const [time, setTime] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  
  // Ref to store latest state for voice commands
  const stateRef = React.useRef({ isActive, time, laps });

  useEffect(() => {
    stateRef.current = { isActive, time, laps };
  }, [isActive, time, laps]);
  
  // Dynamic stats state
  const [historyList, setHistoryList] = useState<HistoryItem[]>(HISTORY_DATA);
  const [totalSolved, setTotalSolved] = useState(142 + 98); // Initial mock total
  const [totalTimeMs, setTotalTimeMs] = useState(260 * 60000); // Initial 4h 20m in ms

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
  
  // Voice Recognition Logic
  useEffect(() => {
    let recognition: any = null;
    
    if (isVoiceMode && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      recognition = new SpeechRecognition();
      recognition.lang = 'tr-TR';
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onresult = (event: any) => {
        const transcript = event.results[event.results.length - 1][0].transcript.toLowerCase().trim();
        console.log("Voice Command:", transcript);
        
        if (transcript.includes('başla')) {
          setIsActive(true);
        } else if (transcript.includes('dur')) {
          // Use functional update or reach into ref for handleToggle logic
          setIsActive(false);
          setLaps(prev => {
            const currentTime = stateRef.current.time;
            if (currentTime > 0) return [currentTime, ...prev];
            return prev;
          });
          setTime(0);
        } else if (transcript.includes('tamam')) {
          // We can't easily call handleComplete here because it transitions views and clears laps
          // Triggering a click on "Tamamla" button or duplicating logic
          handleComplete();
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech Recognition Error:", event.error);
        if (event.error === 'not-allowed') setIsVoiceMode(false);
      };

      recognition.start();
    }

    return () => {
      if (recognition) recognition.stop();
    };
  }, [isVoiceMode]); // Dependency on voice mode

  // Timer logic
  useEffect(() => {
    let interval: any = null;
    if (isActive) {
      interval = setInterval(() => {
        setTime((prevTimeCount) => prevTimeCount + 10);
      }, 10);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isActive]);

  const handleToggle = () => {
    if (isActive) {
      // Stopping: Save lap and reset
      const currentTime = time; // Capture current value
      if (currentTime > 0) {
        setLaps(prev => [currentTime, ...prev]);
      }
      setTime(0);
      setIsActive(false);
    } else {
      setIsActive(true);
    }
  };

  const formatMsToDisplay = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleComplete = () => {
    const { time: currentTime, laps: currentLaps } = stateRef.current;
    setIsActive(false);
    const finalLaps = currentTime > 0 ? [currentTime, ...currentLaps] : currentLaps;
    
    if (finalLaps.length > 0) {
      const sessionTotalTime = finalLaps.reduce((acc, curr) => acc + curr, 0);
      
      const newHistoryItem: HistoryItem = {
        id: Date.now().toString(),
        questionNumber: finalLaps.length,
        subject: selectedSubject || 'Genel',
        topic: 'Çalışma Oturumu',
        time: formatMsToDisplay(sessionTotalTime),
        date: 'Bugün',
        timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        color: 'blue'
      };

      setHistoryList(prev => [newHistoryItem, ...prev]);
      setTotalSolved(prev => prev + finalLaps.length);
      setTotalTimeMs(prev => prev + sessionTotalTime);
      setLaps([]);
      setTime(0);
    }
    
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
  const lastLap = laps[0];
  const secondLastLap = laps[1];
  const isBetterThanPrev = lastLap && secondLastLap ? lastLap < secondLastLap : true;
  const lastLapDisplay = lastLap ? formatTime(lastLap) : null;

  const avgSpeedSeconds = totalSolved > 0 ? (totalTimeMs / totalSolved / 1000) : 0;
  const totalHours = Math.floor(totalTimeMs / (1000 * 60 * 60));
  const totalMinutes = Math.floor((totalTimeMs % (1000 * 60 * 60)) / (1000 * 60));
  const avgMin = Math.floor(avgSpeedSeconds / 60);
  const avgSec = Math.floor(avgSpeedSeconds % 60);

  // --- RENDERING VIEWS ---

  const renderUserRegistration = () => {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-6">
        <div className="w-full max-w-[440px] bg-white rounded-[32px] p-8 shadow-timer border border-blue-50">
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600">
              <User size={32} />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-center text-blue-600 mb-2">Hoş Geldin!</h1>
          <p className="text-slate-500 text-center mb-8">Devam etmek için ismini yaz.</p>
          
          <input 
            type="text" 
            placeholder="İsmin"
            value={registrationName}
            onChange={(e) => setRegistrationName(e.target.value)}
            className="w-full h-14 bg-slate-50 border border-slate-100 rounded-2xl px-6 font-bold text-slate-900 focus:outline-none focus:border-blue-300 transition-all mb-6"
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
            className="w-full h-14 bg-blue-600 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-blue-200 disabled:opacity-50 transition-all hover:bg-blue-700 active:scale-95"
          >
            Kaydol <ChevronRight size={20} />
          </button>
        </div>
      </div>
    );
  };

  const renderGradeSelect = () => (
    <div className="flex flex-col items-center justify-center min-h-screen p-6">
      <div className="w-full max-w-[440px] bg-white rounded-[32px] p-8 shadow-timer border border-blue-50">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600">
            <BookOpen size={32} />
          </div>
        </div>
        <h1 className="text-3xl font-bold text-center text-blue-600 mb-2">Sınıfını Seç</h1>
        <p className="text-slate-500 text-center mb-8">Çalışma planını kişiselleştirmek için sınıfını seç.</p>
        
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
      
      <div className="mt-8 flex items-center gap-2 text-blue-600/30 font-bold">
        <Flame size={18} /> STUDYFLOW
      </div>
    </div>
  );

  const renderSubjectSelect = () => {
    return (
      <ViewContainer>
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-slate-900 mb-2">Dersini Seç</h2>
          <p className="text-slate-500">Hangi dersten soru çözeceksin?</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {currentSubjects.map((sub) => (
            <button
              key={sub.id}
              onClick={() => setSelectedSubject(sub.name)}
              className={`p-6 rounded-3xl border transition-all active:scale-95 flex flex-col items-center justify-center gap-4 ${
                selectedSubject === sub.name
                  ? 'bg-blue-600 border-blue-600 text-white shadow-xl shadow-blue-200'
                  : 'bg-white border-slate-100 text-slate-900 hover:border-blue-200 shadow-sm'
              }`}
            >
              <div className={`p-3 rounded-full ${selectedSubject === sub.name ? 'bg-white/20' : 'bg-slate-50 text-blue-600'}`}>
                {sub.icon}
              </div>
              <span className="font-bold text-lg text-center leading-tight">{sub.name}</span>
            </button>
          ))}
        </div>

        <button 
          onClick={() => selectedSubject && setCurrentView('TIMER')}
          disabled={!selectedSubject}
          className="w-full h-14 bg-blue-600 text-white font-bold rounded-full mt-10 flex items-center justify-center gap-2 shadow-xl shadow-blue-200 disabled:opacity-50 hover:bg-blue-700 transition-all active:scale-95"
        >
          Devam Et <ChevronRight size={20} />
        </button>
      </ViewContainer>
    );
  };

  const renderTimer = () => (
    <ViewContainer>
      <div className="bg-white rounded-[40px] p-8 shadow-timer border border-blue-50 flex flex-col items-center">
        <div className="relative w-64 h-64 flex items-center justify-center mb-10">
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              cx="128"
              cy="128"
              r="120"
              fill="none"
              stroke="#f1f5f9"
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
          <div className="flex items-baseline relative z-10">
            <span className="text-7xl font-bold tracking-tighter text-slate-900">{timeDisplay.main}</span>
            <span className="text-2xl font-bold text-slate-400 ml-1">{timeDisplay.sub}</span>
          </div>
          <div className="absolute bottom-6 flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full border border-slate-100">
            <span className="text-[10px] font-bold text-slate-400">
              PREV: {lastLapDisplay ? lastLapDisplay.full : '00:00.00'}
            </span>
            {lastLap && secondLastLap && (
              isBetterThanPrev 
                ? <ArrowDown size={14} className="text-green-500 stroke-[3px]" />
                : <motion.div animate={{ rotate: 180 }}><ArrowDown size={14} className="text-red-500 stroke-[3px]" /></motion.div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 bg-blue-50/50 px-6 py-3 rounded-full mb-8">
          <div className={`w-2.5 h-2.5 bg-blue-600 rounded-full ${isActive ? 'voice-pulse' : ''}`}></div>
          <span className="text-sm font-medium text-blue-900">Say "Start" to reset and begin</span>
        </div>

        <div className="w-full space-y-4">
          <button 
            onClick={handleToggle}
            className="w-full h-16 bg-blue-600 text-white rounded-full font-bold text-xl flex items-center justify-center gap-3 shadow-xl shadow-blue-200 active:scale-[0.98] transition-all hover:bg-blue-700"
          >
            {isActive ? <Square size={24} fill="white" /> : <Play size={24} fill="white" />}
            {isActive ? 'Durdur' : 'Başlat'}
          </button>
          
          <div className="grid grid-cols-2 gap-4">
            <button 
              onClick={() => { setIsActive(false); setTime(0); }}
              className="h-14 bg-slate-50 text-slate-900 rounded-full font-bold flex items-center justify-center gap-2 hover:bg-slate-100 transition-all active:scale-[0.98]"
            >
              <RotateCcw size={20} /> Sıfırla
            </button>
            <button 
              onClick={handleComplete}
              className="h-14 bg-slate-50 text-slate-900 rounded-full font-bold flex items-center justify-center gap-2 hover:bg-slate-100 transition-all active:scale-[0.98]"
            >
              <CheckCircle2 size={20} /> Tamamla
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8 bg-white/50 backdrop-blur-sm rounded-3xl p-6 border border-white flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-blue-600 shadow-sm">
            <Mic size={24} />
          </div>
          <div>
            <h3 className="font-bold text-slate-900">Sesli Komut</h3>
            <p className="text-xs text-slate-500">Uygulamayı sesinle kontrol et</p>
          </div>
        </div>
        <button 
          onClick={() => setIsVoiceMode(!isVoiceMode)}
          className={`w-14 h-8 rounded-full transition-all relative ${isVoiceMode ? 'bg-blue-600' : 'bg-slate-200'}`}
        >
          <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${isVoiceMode ? 'left-7' : 'left-1'}`}></div>
        </button>
      </div>

      <div className="mt-8 grid grid-cols-3 gap-4 text-center">
        <div>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Başlat</p>
          <span className="px-3 py-1 bg-white border border-slate-100 rounded-lg text-xs font-bold text-slate-600 shadow-sm">"Başlat"</span>
        </div>
        <div>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Duraklat</p>
          <span className="px-3 py-1 bg-white border border-slate-100 rounded-lg text-xs font-bold text-slate-600 shadow-sm">"Dur"</span>
        </div>
        <div>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Bitir</p>
          <span className="px-3 py-1 bg-white border border-slate-100 rounded-lg text-xs font-bold text-slate-600 shadow-sm">"Tamam"</span>
        </div>
      </div>
    </ViewContainer>
  );

  const renderHistory = () => (
    <ViewContainer>
      <div className="mb-8">
        <h2 className="text-4xl font-extrabold text-slate-900 mb-2">Geçmiş</h2>
        <p className="text-slate-500">Odaklanma yolculuğun ve çözülen sorular.</p>
      </div>

      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-[1px] flex-1 bg-slate-200"></div>
          <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase">BUGÜN</span>
          <div className="h-[1px] flex-1 bg-slate-200"></div>
        </div>

        {historyList.map((item) => (
          <motion.div 
            key={item.id}
            whileHover={{ y: -2 }}
            className={`bg-white rounded-2xl p-5 shadow-sm border border-slate-50 flex items-center justify-between ${item.date !== 'Bugün' ? 'opacity-80' : ''}`}
          >
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                item.date !== 'Bugün' ? 'bg-slate-100 text-slate-400' : 
                item.color === 'blue' ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'
              }`}>
                <CheckCircle2 size={24} />
              </div>
              <div>
                <h4 className="font-bold text-slate-900">{item.date === 'Bugün' ? `${item.questionNumber} Soru Çözüldü` : `Soru #${item.questionNumber}`}</h4>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">{item.subject} • {item.topic}</p>
              </div>
            </div>
            <div className="text-right">
              <div className={`flex items-center gap-1 font-bold mb-1 ${item.date !== 'Bugün' ? 'text-slate-500' : 'text-blue-600'}`}>
                <Clock size={14} />
                <span>{item.time}</span>
              </div>
              <p className="text-[10px] font-bold text-slate-400 uppercase">{item.date}, {item.timestamp}</p>
            </div>
          </motion.div>
        ))}
      </div>
    </ViewContainer>
  );

  const renderStats = () => (
    <ViewContainer>
      <div className="bg-white rounded-[40px] p-8 shadow-timer border border-blue-50 flex flex-col items-center mb-8">
        <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase mb-4">GÜNLÜK HEDEF</span>
        <h2 className="text-2xl font-bold text-slate-900 mb-8 text-center">{totalSolved % dailyGoal}/{dailyGoal} soru çözüldü</h2>
        
        <div className="relative w-44 h-44 flex items-center justify-center mb-8">
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle cx="88" cy="88" r="80" fill="none" stroke="#f8fafc" strokeWidth="10" />
            <circle 
              cx="88" cy="88" r="80" fill="none" stroke="#2563eb" strokeWidth="10" 
              strokeDasharray="502" strokeDashoffset={502 * (1 - (totalSolved % dailyGoal) / dailyGoal)} strokeLinecap="round" 
            />
          </svg>
          <div className="text-center">
            <p className="text-4xl font-extrabold text-blue-600 leading-none">{Math.round(((totalSolved % dailyGoal) / dailyGoal) * 100)}%</p>
            <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-wider">TAMAMLANDI</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 w-full">
          <div className="bg-slate-50 rounded-2xl p-4 text-center">
            <p className="text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">TOPLAM SÜRE</p>
            <p className="text-xl font-extrabold text-slate-900">{totalHours}s {totalMinutes}dk</p>
          </div>
          <div className="bg-slate-50 rounded-2xl p-4 text-center">
            <p className="text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">ORTALAMA HIZ</p>
            <p className="text-xl font-extrabold text-slate-900">{avgMin}dk {avgSec}sn</p>
          </div>
        </div>
      </div>

      <div className="flex gap-2 mb-8 overflow-x-auto no-scrollbar pb-2">
        {['Hepsi', 'Matematik', 'Fizik', 'Biyoloji'].map((cat, i) => (
          <button 
            key={cat}
            className={`px-6 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all ${
              i === 0 ? 'bg-blue-600 text-white shadow-lg shadow-blue-100' : 'bg-white border border-slate-100 text-slate-400'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl p-6 border border-slate-50 shadow-sm mb-6">
        <div className="flex justify-between items-center mb-6">
          <h3 className="font-bold text-slate-900">Haftalık İstikrar</h3>
          <TrendingUp size={20} className="text-blue-600" />
        </div>
        
        <div className="h-40 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={WEEKLY_STATS}>
              <Bar dataKey="value" radius={[6, 6, 6, 6]}>
                {WEEKLY_STATS.map((entry, index) => (
                  <Cell 
                    key={`cell-${index}`} 
                    fill={index === 3 ? '#2563eb' : '#e2e8f0'} 
                  />
                ))}
              </Bar>
              <XAxis 
                dataKey="day" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700 }} 
                dy={10}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <h3 className="font-bold text-slate-900 flex items-center gap-2 mb-4">
        <BarChart3 size={20} className="text-blue-600" /> Ders Bazlı Analiz
      </h3>

      <div className="space-y-4">
        <div className="bg-white rounded-3xl p-6 border border-slate-50 shadow-sm gap-4">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600">
                <FunctionSquare size={24} />
              </div>
              <div>
                <h4 className="font-bold text-slate-900">Matematik</h4>
                <p className="text-[10px] font-bold text-slate-400 uppercase">SON 7 GÜN</p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-2xl font-extrabold text-blue-600">85%</span>
              <p className="text-[10px] font-bold text-green-500 uppercase">+5% Pts</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-50/50 rounded-2xl p-4 border border-slate-50">
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">SORU</p>
              <p className="text-xl font-extrabold text-slate-900">142 <span className="text-xs text-slate-400 font-medium">çözülen</span></p>
            </div>
            <div className="bg-slate-50/50 rounded-2xl p-4 border border-slate-50">
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">HIZ</p>
              <p className="text-xl font-extrabold text-slate-900">52sn <span className="text-xs text-slate-400 font-medium">soru/baş</span></p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-blue-600 p-6 rounded-3xl shadow-xl shadow-blue-100 flex flex-col justify-between h-44">
            <Flame size={24} className="text-white" fill="white" />
            <div>
              <p className="text-[10px] font-bold text-white/50 uppercase mb-1">SERİ</p>
              <p className="text-2xl font-extrabold text-white">12 Gün</p>
            </div>
          </div>
          <div className="bg-white p-6 rounded-3xl border border-slate-50 shadow-sm flex flex-col justify-between h-44">
            <TrendingUp size={24} className="text-blue-600" />
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">EN İYİ HIZ</p>
              <p className="text-2xl font-extrabold text-slate-900">45sn / s</p>
            </div>
          </div>
        </div>
      </div>
    </ViewContainer>
  );

  // --- MAIN RENDER ---

  const handleLogout = () => {
    localStorage.removeItem('studyflow_user');
    localStorage.removeItem('studyflow_grade');
    localStorage.removeItem('studyflow_goal');
    setUser(null);
    setSelectedGrade(null);
    setSelectedSubject(null);
    setRegistrationName('');
    setCurrentView('USER_REGISTRATION');
    setIsProfileMenuOpen(false);
  };

  return (
    <div className="relative min-h-screen">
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
              className="fixed top-0 left-0 bottom-0 w-[300px] bg-white z-[70] shadow-2xl p-8 flex flex-col"
            >
              <div className="flex items-center gap-3 mb-10">
                <Flame className="text-blue-600" fill="#2563eb" />
                <h2 className="text-xl font-black italic tracking-tighter text-blue-600">STUDYFLOW</h2>
              </div>
              
              <div className="flex-1 overflow-y-auto no-scrollbar">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-4">DERS DEĞİŞTİR</p>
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
                        selectedSubject === sub.name ? 'bg-blue-50 text-blue-600' : 'hover:bg-slate-50 text-slate-600'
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

              <div className="pt-8 border-t border-slate-50 mt-auto">
                <button 
                  onClick={() => { setCurrentView('GRADE_SELECT'); setIsMenuOpen(false); }}
                  className="w-full p-4 rounded-2xl text-slate-400 hover:bg-slate-50 flex items-center gap-4 font-bold text-sm"
                >
                  <RotateCcw size={18} /> Sınıf Değiştir
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Top App Bar */}
      <header className="fixed top-0 left-0 w-full h-20 bg-white/80 backdrop-blur-md z-[55] px-6 flex items-center justify-between border-b border-slate-50">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsMenuOpen(true)}
            className="p-2 -ml-2 text-slate-900 active:scale-90 transition-transform duration-200"
          >
            <Menu size={24} />
          </button>
          <div className="flex flex-col">
            <h1 className="text-xl font-black tracking-tighter text-blue-600 italic leading-none">STUDYFLOW</h1>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{selectedSubject || 'Ders Seçilmedi'}</p>
          </div>
        </div>
        <div className="relative">
          <button 
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className="w-10 h-10 rounded-full border-2 border-blue-100 overflow-hidden bg-white flex items-center justify-center text-blue-600 active:scale-90 transition-transform"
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
                  className="absolute right-0 mt-3 w-56 bg-white rounded-2xl shadow-2xl border border-slate-100 p-2 z-20"
                >
                  <div className="p-3 border-b border-slate-50 mb-1">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">PROFIL</p>
                    <p className="font-bold text-slate-900">{user?.name}</p>
                  </div>
                  <button 
                    onClick={() => {
                      setIsGoalModalOpen(true);
                      setIsProfileMenuOpen(false);
                      setTempGoal(dailyGoal);
                    }}
                    className="w-full flex items-center gap-3 p-3 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-all"
                  >
                    <TrendingUp size={18} className="text-blue-500" /> Günlük Hedef Belirle
                  </button>
                  <button 
                    onClick={() => {
                      setCurrentView('GRADE_SELECT');
                      setIsProfileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-3 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-all"
                  >
                    <BookOpen size={18} className="text-blue-500" /> Sınıf Değiştir
                  </button>
                  <button 
                    className="w-full flex items-center gap-3 p-3 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-all"
                  >
                    <Palette size={18} className="text-blue-500" /> Tema Değiştir
                  </button>
                  <button 
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 p-3 text-sm font-bold text-red-500 hover:bg-red-50 rounded-xl transition-all mt-1"
                  >
                    <RotateCcw size={18} className="text-red-500" /> Çıkış Yap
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
              className="relative w-full max-sm-w bg-white rounded-[32px] p-8 shadow-2xl"
            >
              <h3 className="text-2xl font-bold text-slate-900 text-center mb-2">Günlük Hedef</h3>
              <p className="text-slate-500 text-center mb-8 text-sm">Günde kaç soru çözmeyi hedefliyorsun?</p>
              
              <div className="flex items-center justify-center gap-6 mb-10">
                <button 
                  onClick={() => setTempGoal(Math.max(5, tempGoal - 5))}
                  className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-600 active:scale-90"
                >-</button>
                <span className="text-5xl font-black text-blue-600 w-24 text-center">{tempGoal}</span>
                <button 
                  onClick={() => setTempGoal(Math.min(200, tempGoal + 5))}
                  className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-600 active:scale-90"
                >+</button>
              </div>

              <button 
                onClick={() => {
                  setDailyGoal(tempGoal);
                  localStorage.setItem('studyflow_goal', tempGoal.toString());
                  setIsGoalModalOpen(false);
                }}
                className="w-full h-14 bg-blue-600 text-white font-bold rounded-2xl shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all active:scale-95"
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
          <motion.div key="timer" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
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
      <nav className="fixed bottom-0 left-0 w-full h-24 bg-white/90 backdrop-blur-md z-40 px-8 flex items-center justify-around border-t border-slate-100 shadow-nav rounded-t-[32px]">
        <button 
          onClick={() => setCurrentView('TIMER')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'TIMER' ? 'text-blue-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${currentView === 'TIMER' ? 'bg-blue-50' : ''}`}>
            <Timer size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">Sayaç</span>
        </button>

        <button 
          onClick={() => setCurrentView('HISTORY')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'HISTORY' ? 'text-blue-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${currentView === 'HISTORY' ? 'bg-blue-50' : ''}`}>
            <HistoryIcon size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">Geçmiş</span>
        </button>

        <button 
          onClick={() => setCurrentView('STATS')}
          className={`flex flex-col items-center gap-1 transition-all ${
            currentView === 'STATS' ? 'text-blue-600' : 'text-slate-300'
          }`}
        >
          <div className={`p-2 rounded-xl transition-all ${currentView === 'STATS' ? 'bg-blue-50' : ''}`}>
            <BarChart3 size={24} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-tighter">İstatistik</span>
        </button>
      </nav>
    </>
  )}

      {/* Decorative Background Elements */}
      <div className="fixed inset-0 -z-50 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] right-[-5%] w-96 h-96 rounded-full bg-blue-100/40 blur-3xl opacity-50"></div>
        <div className="absolute bottom-[-10%] left-[-5%] w-80 h-80 rounded-full bg-blue-50/60 blur-3xl opacity-50"></div>
      </div>
    </div>
  );
}
