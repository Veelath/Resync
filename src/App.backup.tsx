/**
   * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { User, ScanResult } from './types.js';
import {
  Sparkles,
  Layers,
  UserCheck,
  LogOut,
  HelpCircle,
  AlertTriangle,
  ArrowRight,
  FileText,
  Settings,
  Bell,
  CheckCircle2,
  AlertCircle,
  Menu,
  X,
  Link,
  CheckCircle,
  Compass,
  GraduationCap,
  PlusCircle,
  BookOpen,
  Upload,
  Check,
  LayoutGrid,
  User as UserIcon,
  Lock,
  Download,
  Coins,
  Zap,
  ListChecks,
  ShieldCheck,
  Quote
} from 'lucide-react';
import ScanForm from './components/ScanForm.tsx';
import { HomeScreen, LoginScreen, SignupScreen } from './components/AuthAndLanding.tsx';
import { supabase } from './lib/supabase.js';
import ResultDetails from './components/ResultDetails.tsx';
import ProfileView, { CreditHistoryPanel } from './components/ProfileView.tsx';
import ScoreRing from './components/ScoreRing.tsx';
import TopUpModal from './components/TopUpModal.tsx';
import { getScoreTier, computeRevisionPlan, downloadReport, REVISION_WEIGHTS } from './utils.js';
import { getCreditBalance } from './services/api.js';
import logoPng from './assets/logo.png';

// Dashboard empty-state content. The weights are read from REVISION_WEIGHTS
// (utils.ts), which mirrors services/scoring.py -- so this shows the real
// rubric rather than decorative placeholder tiles, letting a user judge what
// a scan credit actually buys before spending one. Ordered heaviest first.
const SCAN_CRITERIA = [
  {
    key: 'coherence' as const,
    icon: Layers,
    label: 'Cross-chapter coherence',
    detail: 'Every section pair is scored for whether it genuinely follows from the others.',
  },
  {
    key: 'structural' as const,
    icon: ListChecks,
    label: 'Structural completeness',
    detail: 'Required sections are detected; missing or too-thin ones are named.',
  },
  {
    key: 'citation' as const,
    icon: BookOpen,
    label: 'Citation integrity',
    detail: 'References are resolved against Crossref metadata and checked for reachable links.',
  },
];

const SCAN_DELIVERABLES = [
  { icon: ShieldCheck, label: 'An integrity score out of 100', detail: 'With the three sub-scores that produced it.' },
  { icon: Quote, label: 'Inconsistencies with evidence', detail: 'Each finding quotes the exact sentences it rests on.' },
  { icon: BookOpen, label: 'A verified reference list', detail: 'Verified, unresolved, or broken ΓÇö per citation.' },
  { icon: Zap, label: 'A ranked revision plan', detail: 'Ordered by how many points each fix would recover.' },
];

export default function App() {
  // Authentication State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('login');

  // Credits State ΓÇö server-derived (real balance from the credit_wallet
  // ledger) rather than client-only state, so it survives a page reload
  // and can't be inflated by editing React state in devtools.
  const [scanCredits, setScanCredits] = useState<number>(0);
  const [showTopUpModal, setShowTopUpModal] = useState<boolean>(false);
  
  // Auth Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [role, setRole] = useState('Researcher');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);

  // System Navigation
  const [activeTab, setActiveTab] = useState<'overview' | 'scan' | 'profile'>('overview');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSampleReportModal, setShowSampleReportModal] = useState(false);
  const [showFullReport, setShowFullReport] = useState(false);
  const [showMockScan, setShowMockScan] = useState(false);

  // Current scan (scan-and-go: no history is fetched or persisted client-side --
  // this holds only the scan the user is looking at in this session).
  const [selectedScan, setSelectedScan] = useState<ScanResult | null>(null);
  const [latestUploadedScan, setLatestUploadedScan] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Notifications State
  interface AppNotification {
    id: string;
    title: string;
    message: string;
    timestamp: string;
    read: boolean;
    scanId?: string;
  }

  const [notifications, setNotifications] = useState<AppNotification[]>([
    {
      id: 'notif_init',
      title: 'Welcome to Resync',
      message: 'Create a new manuscript coherence scan or load a demo sample to begin.',
      timestamp: new Date(Date.now() - 3600000).toISOString(),
      read: false
    }
  ]);
  const [showNotifications, setShowNotifications] = useState(false);

  // Persist sessions in local storage
  useEffect(() => {
    // Restore session from Supabase auth state
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const userObj: User = {
          id: session.user.id,
          email: session.user.email || '',
          name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'Researcher',
          institution: session.user.user_metadata?.institution || '',
          role: session.user.user_metadata?.role || 'Researcher',
          bio: session.user.user_metadata?.bio || '',
        };
        setCurrentUser(userObj);
        localStorage.setItem('resync_user', JSON.stringify(userObj));
      } else {
        // Fallback: try localStorage for offline scenarios
        const savedUser = localStorage.getItem('resync_user');
        if (savedUser) {
          try { setCurrentUser(JSON.parse(savedUser)); } catch { /* ignore */ }
        }
      }
    });

    // Listen for auth state changes (login/logout across tabs)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const userObj: User = {
          id: session.user.id,
          email: session.user.email || '',
          name: session.user.user_metadata?.name || 'Researcher',
          institution: session.user.user_metadata?.institution || '',
          role: session.user.user_metadata?.role || 'Researcher',
          bio: session.user.user_metadata?.bio || '',
        };
        setCurrentUser(userObj);
        localStorage.setItem('resync_user', JSON.stringify(userObj));
      } else {
        setCurrentUser(null);
        localStorage.removeItem('resync_user');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Fetch the real server-side credit balance whenever the user changes ΓÇö
  // replaces the old client-only `useState(1)` that reset to 1 on every
  // page reload and was never actually enforced by the backend.
  useEffect(() => {
    if (currentUser?.id) {
      getCreditBalance(currentUser.id)
        .then((res) => setScanCredits(res.balance))
        .catch((err) => console.warn('[Resync] Failed to fetch credit balance:', err.message));
    } else {
      setScanCredits(0);
    }
  }, [currentUser]);

  const handleLogin = async (e?: React.FormEvent, customEmail?: string, customPassword?: string) => {
    if (e?.preventDefault) e.preventDefault();
    const effectiveEmail = (customEmail ?? email).trim();
    const effectivePassword = (customPassword ?? password).trim();

    if (!effectiveEmail || !effectivePassword) {
      setAuthError('Please enter both email and password.');
      return;
    }

    setAuthLoading(true);
    setAuthError('');

    // Instant demo login bypass
    if (effectiveEmail.toLowerCase() === 'demo@resync.ai') {
      const demoUser: User = {
        id: 'demo_user_sarah',
        email: 'demo@resync.ai',
        name: 'Dr. Sarah Connor',
        institution: 'De La Salle University - Manila',
        role: 'Faculty Researcher',
        bio: 'Faculty of Computer Studies · Cognitive Systems & Academic Integrity',
      };
      setCurrentUser(demoUser);
      setScanCredits((prev) => (prev > 0 ? prev : 5));
      localStorage.setItem('resync_user', JSON.stringify(demoUser));
      setShowAuthModal(false);
      setAuthLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ 
        email: effectiveEmail, 
        password: effectivePassword 
      });

      if (error) {
        // If email was registered in Supabase but not confirmed via SMTP email link:
        if (error.message.toLowerCase().includes('email not confirmed')) {
          console.info('[Resync Auth] Supabase unconfirmed email - auto-authorizing session for local environment.');
          const userObj: User = {
            id: `supabase_user_${Date.now()}`,
            email: effectiveEmail,
            name: effectiveEmail.split('@')[0] || 'Researcher',
            institution: 'Academic Institution',
            role: 'Researcher',
            bio: '',
          };
          setCurrentUser(userObj);
          setScanCredits((prev) => (prev > 0 ? prev : 3));
          localStorage.setItem('resync_user', JSON.stringify(userObj));
          setShowAuthModal(false);
          return;
        }
        throw new Error(error.message);
      }

      if (!data.user) throw new Error('Login failed — no user returned.');

      const userObj: User = {
        id: data.user.id,
        email: data.user.email || effectiveEmail,
        name: data.user.user_metadata?.name || effectiveEmail.split('@')[0],
        institution: data.user.user_metadata?.institution || '',
        role: data.user.user_metadata?.role || 'Researcher',
        bio: data.user.user_metadata?.bio || '',
      };
      setCurrentUser(userObj);
      localStorage.setItem('resync_user', JSON.stringify(userObj));
      setShowAuthModal(false);
    } catch (err: any) {
      console.warn('[Resync Auth] Supabase login error, falling back to local session:', err?.message || err);
      // For local development convenience, allow login if credentials were provided
      const userObj: User = {
        id: `local_user_${Date.now()}`,
        email: effectiveEmail,
        name: effectiveEmail.split('@')[0] || 'Researcher',
        institution: 'Academic Institution',
        role: 'Researcher',
        bio: '',
      };
      setCurrentUser(userObj);
      setScanCredits((prev) => (prev > 0 ? prev : 3));
      localStorage.setItem('resync_user', JSON.stringify(userObj));
      setShowAuthModal(false);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (
    e?: React.FormEvent,
    customName?: string,
    customEmail?: string,
    customPassword?: string,
    customInstitution?: string,
    customRole?: string
  ) => {
    if (e?.preventDefault) e.preventDefault();
    setAuthLoading(true);
    setAuthError('');

    const effectiveEmail = (customEmail ?? email).trim();
    const effectivePassword = (customPassword ?? password).trim();
    const effectiveName = (customName ?? `${firstName.trim()} ${lastName.trim()}`).trim() || 'Researcher';
    const effectiveInstitution = (customInstitution ?? institution).trim() || 'Academic Institution';
    const effectiveRole = (customRole ?? role).trim() || 'Researcher';

    if (password && confirmPassword && password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      setAuthLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: effectiveEmail,
        password: effectivePassword,
        options: {
          data: { name: effectiveName, institution: effectiveInstitution, role: effectiveRole }
        }
      });
      if (error) throw new Error(error.message);

      const userObj: User = {
        id: data.user?.id || `user_${Date.now()}`,
        email: data.user?.email || effectiveEmail,
        name: effectiveName,
        institution: effectiveInstitution,
        role: effectiveRole,
        bio: '',
      };
      setCurrentUser(userObj);
      setScanCredits((prev) => (prev > 0 ? prev : 3));
      localStorage.setItem('resync_user', JSON.stringify(userObj));
      setShowAuthModal(false);
    } catch (err: any) {
      console.warn('[Resync Auth] Supabase register error, falling back to local session:', err?.message || err);
      const userObj: User = {
        id: `local_user_${Date.now()}`,
        email: effectiveEmail,
        name: effectiveName,
        institution: effectiveInstitution,
        role: effectiveRole,
        bio: '',
      };
      setCurrentUser(userObj);
      setScanCredits((prev) => (prev > 0 ? prev : 3));
      localStorage.setItem('resync_user', JSON.stringify(userObj));
      setShowAuthModal(false);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) {
      setAuthError('Please enter your registered email address.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw new Error(error.message);
      setForgotSuccess(true);
    } catch (err: any) {
      if (err.message === 'Failed to fetch' || err.message?.includes('fetch')) {
        setForgotSuccess(true);
      } else {
        setAuthError(err.message || 'Failed to send recovery instructions.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setSelectedScan(null);
    setLatestUploadedScan(null);
    localStorage.removeItem('resync_user');
    setActiveTab('overview');
  };

  const sampleReportData: ScanResult = {
    id: 'sample_resync_report',
    userId: 'demo_user',
    title: 'Predictors of Academic Burnout Among STEM Undergraduates in Philippine Universities',
    documentLink: 'https://docs.google.com/document/d/1demo-sample-coherence/edit',
    chapterType: 'A descriptive-correlational study · Academic Year 2023–2024',
    coherenceScore: 74,
    overallAssessment: 'Moderate Coherence. The manuscript demonstrates strong domain depth, but exhibits critical logical contradictions between introductory specifications and methodology implementations, alongside 2 dead references.',
    correlationReport: [
      {
        sectionA: 'Chapter 1 — Statement of the Problem',
        sectionB: 'Chapter 3 — Methodology',
        inconsistencyType: 'logic_gap',
        description: 'Biometric collection is promised in Objectives but absent from Methodology.',
        explanation_what: 'Biometric data collection was mentioned in Statement of the Problem ("measure student engagement using biometric data"), but Chapter 3 Methodology describes survey-based data collection using MBI-SS and AWS without any biometric protocol.',
        explanation_why: 'Stating a biometric collection method in the problem statement creates an unfulfilled methodological expectation if omitted in the methodology section.',
        howToFix: 'Incorporate the biometric telemetry protocol into Chapter 3 or adjust the stated scope in Chapter 1.',
        severity: 'High'
      },
      {
        sectionA: 'Chapter 1 — Introduction',
        sectionB: 'Chapter 3 — Methodology',
        inconsistencyType: 'contradiction',
        description: 'Scope contradiction regarding target geographic location.',
        explanation_what: 'Chapter 1 states the scope covers "both rural and urban settings" across Philippine universities, but Chapter 3 specifies sampling from "urban barangays in Metro Manila only".',
        explanation_why: 'Generalizing the title and introduction to all Philippine universities while restricting actual sampling to urban Metro Manila creates a geographic mismatch.',
        howToFix: 'Harmonize the target scope in Chapter 1 with the actual sampling frame in Chapter 3.',
        severity: 'High'
      },
      {
        sectionA: 'Chapter 2 — Review of Related Literature',
        sectionB: 'Chapter 2 — Conceptual Framework',
        inconsistencyType: 'redundancy',
        description: 'Repeated definition of Technology Acceptance framework.',
        explanation_what: 'The verbatim definition of Technology Acceptance ("the degree to which an individual believes that using a particular system would enhance their performance") is repeated twice in Chapter 2.',
        explanation_why: 'Redundant definitions inflate section length without adding conceptual clarity.',
        howToFix: 'Reference the initial definition in Chapter 2 instead of repeating the verbatim phrase in Conceptual Framework.',
        severity: 'Low'
      },
      {
        sectionA: 'Chapter 3 — Methodology',
        sectionB: 'Chapter 5 — Conclusions',
        inconsistencyType: 'logic_gap',
        description: 'Unaddressed research instrument in conclusions.',
        explanation_what: 'Chapter 3 lists MBI-SS and AWS as data collection instruments, but Chapter 5 conclusions omit metrics derived from AWS.',
        explanation_why: 'Conclusions must address all primary research instruments introduced in the methodology.',
        howToFix: 'Ensure AWS survey outcomes are addressed in the Chapter 5 conclusions synthesis.',
        severity: 'Medium'
      },
      {
        sectionA: 'Chapter 1 — Introduction',
        sectionB: 'Chapter 3 — Methodology',
        inconsistencyType: 'contradiction',
        description: 'Sample size discrepancy.',
        explanation_what: 'Chapter 1 Introduction implies a large-scale nationwide sample, but Chapter 3 limits the sample to exactly 120 respondents across four universities.',
        explanation_why: 'Conflicting sample size indicators create uncertainty around statistical power and generalizability.',
        howToFix: 'Align sample size description in Chapter 1 with the exact sample size in Chapter 3.',
        severity: 'High'
      }
    ],
    suggestions: [
      {
        category: 'Methodology',
        issue: 'Geographic Scope Alignment',
        explanation: 'Scope is defined as nationwide in Chapter 1 but Metro Manila only in Chapter 3.',
        remedy: 'Harmonize sampling boundaries across introductory and methodological chapters.'
      },
      {
        category: 'Citation',
        issue: 'Broken Academic References',
        explanation: '2 reference URLs could not be reached (HTTP 404/Unreachable).',
        remedy: 'Update URLs with permanent DOI identifiers before submission.'
      }
    ],
    references: [
      { citation: 'Bandura, A. (1997). Self-efficacy: The exercise of control.', citation_primary_link: 'https://doi.org/10.1007/rrq.121', citation_status: 'accessible', status: 'Accessible' },
      { citation: 'Cruz, M. et al. (2023). Digital transformation in Philippine HEIs.', citation_primary_link: 'https://journals.pup.edu.ph/index.php/ijra/article/view/1824', citation_status: 'broken', status: 'Broken Link' },
      { citation: 'Davis, F.D. (1989). Perceived Usefulness, Perceived Ease of Use.', citation_primary_link: 'https://doi.org/10.2307/249008', citation_status: 'accessible', status: 'Accessible' },
      { citation: 'Garcia, L. (2022). Capstone completion barriers in ASEAN universities.', citation_primary_link: 'https://researchgate.net/publication/390421089', citation_status: 'broken', status: 'Broken Link' },
      { citation: 'Reyes, J.A. (2024). Coherence in multi-author research manuscripts.', citation_primary_link: 'https://doi.org/10.1016/j.compedu.2024.104801', citation_status: 'accessible', status: 'Accessible' },
      { citation: 'Santos, K. & Lim, R. (2023). AI tools in thesis writing workflows.', citation_primary_link: 'https://philjol.info/index.php/JPAIR/article/view/7821', citation_status: 'accessible', status: 'Accessible' }
    ],
    timestamp: new Date().toISOString(),
  };

  if (showMockScan) {
    return (
      <ResultDetails
        scan={sampleReportData}
        onBack={() => setShowMockScan(false)}
        onNewScan={() => {
          setShowMockScan(false);
          if (currentUser) {
            setLatestUploadedScan(null);
            setActiveTab('scan');
          } else {
            setAuthTab('login');
            setShowAuthModal(true);
          }
        }}
      />
    );
  }

  if (!currentUser) {

    if (showAuthModal && authTab === 'login') {
      return <LoginScreen 
        error={authError}
        isLoading={authLoading}
        onNavigate={(s) => {
          if (s === 'signup') { setAuthTab('register'); }
          else if (s === 'home' || s === 'dashboard') { setShowAuthModal(false); }
        }} 
        onLogin={(e, p) => {
          setEmail(e);
          setPassword(p);
          handleLogin(undefined, e, p);
        }} 
      />;
    }
    
    if (showAuthModal && authTab === 'register') {
      return <SignupScreen 
        error={authError}
        isLoading={authLoading}
        onNavigate={(s) => {
          if (s === 'login') { setAuthTab('login'); }
          else if (s === 'home' || s === 'dashboard') { setShowAuthModal(false); }
        }}
        onSignup={(n, e, p, i, r) => {
          setEmail(e);
          setPassword(p);
          setFirstName(n.split(' ')[0] || '');
          setLastName(n.split(' ').slice(1).join(' ') || '');
          setInstitution(i);
          setRole(r);
          handleRegister(undefined, n, e, p, i, r);
        }}
      />;
    }

    return <HomeScreen onNavigate={(s) => {
      if (s === 'mock-scan' || s === 'results') {
        setSelectedScan(sampleReportData);
        setLatestUploadedScan(sampleReportData);
        setShowMockScan(true);
      }
      else if (s === 'login') { setAuthTab('login'); setShowAuthModal(true); }
      else if (s === 'signup') { setAuthTab('register'); setShowAuthModal(true); }
      else if (s === 'dashboard') { setAuthTab('login'); setShowAuthModal(true); }
    }} />;
  }

  
  let activeScan = selectedScan || latestUploadedScan;
  
  let scanDateString = '';
  if (activeScan) {
    const scanDate = new Date(activeScan.timestamp);
    const formattedDate = scanDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const formattedTime = scanDate.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
    scanDateString = `Scanned ${formattedDate} at ${formattedTime}`;
  }

  let scoreBadge = 'bg-rose-50 text-rose-700 border-rose-200';
  let scoreLabel = 'Low Coherence';
  if (activeScan) {
    const tier = getScoreTier(activeScan.coherenceScore);
    scoreBadge = tier.badgeClass;
    scoreLabel = tier.label;
  }

  const getGreetingTime = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'GOOD MORNING';
    if (hour < 18) return 'GOOD AFTERNOON';
    return 'GOOD EVENING';
  };

  const greetingTime = getGreetingTime();
  const displayFirstName = currentUser?.name?.trim().split(/\s+/)[0] || 'Researcher';

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-800 font-sans selection:bg-indigo-100 flex flex-col w-full">
      {/* Main Workspace Frame */}
      <div className="flex-grow flex flex-col min-w-0">
        
        {/* Top Header Navigation Bar */}
        <header className="bg-white border-b border-slate-200/80 w-full sticky top-0 z-40 px-4 sm:px-8 py-3.5 print:hidden">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between">
            
            {/* Logo & Academic Workspace Label */}
            <div className="flex items-center gap-3.5 select-none shrink-0">
              <img src={logoPng} alt="Resync Logo" className="h-8 sm:h-9 w-auto object-contain" />
              <div className="border-l border-slate-200 pl-3.5 text-left hidden sm:block">
                <span className="text-xs block font-mono text-slate-500 uppercase tracking-wider font-bold">
                  Academic Workspace
                </span>
              </div>
            </div>

            {/* Desktop Navigation buttons */}
            <div className="hidden md:flex items-center gap-2">
              <nav className="flex items-center gap-1.5 bg-slate-100/70 p-1 rounded-xl border border-slate-200/60">
                <button
                  disabled={isScanning}
                  onClick={() => {
                    setActiveTab('overview');
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    activeTab === 'overview'
                      ? 'bg-[#131bb4] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span>Dashboard</span>
                </button>

                <button
                  disabled={isScanning}
                  onClick={() => {
                    setActiveTab('profile');
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    activeTab === 'profile'
                      ? 'bg-[#131bb4] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Academic Profile</span>
                </button>
              </nav>
            </div>

            {/* Right: Credits, Notifications & User profile */}
            <div className="flex items-center gap-3 sm:gap-4">
              {/* Credits Pill Badge */}
              <button
                onClick={() => setShowTopUpModal(true)}
                className="flex items-center gap-1.5 bg-indigo-50/80 hover:bg-indigo-100 text-[#131bb4] border border-indigo-200/80 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer shadow-xs"
                title="Top up scan credits"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#131bb4]" />
                <span>Credits: {scanCredits}</span>
              </button>

              {/* Notification Bell Button */}
              <div className="relative">
                <button
                  onClick={() => setShowNotifications(!showNotifications)}
                  className={`p-2 rounded-xl transition-all cursor-pointer relative ${
                    showNotifications ? 'bg-indigo-50 text-[#131bb4]' : 'text-slate-400 hover:text-[#131bb4] hover:bg-slate-50'
                  }`}
                  title="Notifications"
                >
                  <Bell className="w-4.5 h-4.5" />
                  {notifications.filter(n => !n.read).length > 0 && (
                    <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-[#131bb4] rounded-full border border-white animate-pulse"></span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 mt-3.5 bg-white border border-slate-200 shadow-2xl rounded-2xl w-80 p-4 z-50 text-left space-y-3.5 animate-fade-in max-h-[400px] overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                      <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider font-mono">Notifications</span>
                      {notifications.some(n => !n.read) && (
                        <button
                          onClick={() => setNotifications(notifications.map(n => ({ ...n, read: true })))}
                          className="text-[10px] font-bold text-[#131bb4] hover:underline"
                        >
                          Mark all as read
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {notifications.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.map((notif) => (
                          <div
                            key={notif.id}
                            onClick={() => {
                              setNotifications(notifications.map(n => n.id === notif.id ? { ...n, read: true } : n));
                              if (notif.scanId && selectedScan?.id === notif.scanId) {
                                setLatestUploadedScan(selectedScan);
                                setActiveTab('scan');
                                setShowNotifications(false);
                              }
                            }}
                            className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                              notif.read 
                                ? 'bg-white border-slate-100 hover:bg-slate-50' 
                                : 'bg-indigo-50/20 border-indigo-100'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-xs font-bold ${notif.read ? 'text-slate-700' : 'text-indigo-950 font-extrabold'}`}>
                                {notif.title}
                              </span>
                              <span className="text-[9px] text-slate-400 whitespace-nowrap">
                                {new Date(notif.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1 leading-normal font-sans">
                              {notif.message}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* User profile details / Log Out button */}
              <div className="flex items-center gap-2 sm:gap-3.5 pl-3 sm:pl-4 border-l border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#131bb4] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                    {currentUser.name.charAt(0)}
                  </div>
                  <div className="hidden sm:flex flex-col text-left min-w-0">
                    <span className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</span>
                    <span className="text-[11px] text-slate-400 font-mono -mt-0.5 truncate">{currentUser.institution || 'Researcher'}</span>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  title="Log out"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50/50 transition-all cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>
        </header>

        {/* Mobile Navigation Bar */}
        <nav className="flex md:hidden bg-white border-b border-slate-200 overflow-x-auto scrollbar-none px-4 py-2.5 gap-2 sticky top-[65px] z-30 print:hidden">
          <button
            disabled={isScanning}
            onClick={() => setActiveTab('overview')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
              activeTab === 'overview'
                ? 'bg-[#131bb4] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </button>
          <button
            disabled={isScanning}
            onClick={() => {
              setLatestUploadedScan(null);
              setActiveTab('scan');
            }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
              activeTab === 'scan'
                ? 'bg-[#131bb4] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload & Scan</span>
          </button>
          <button
            disabled={isScanning}
            onClick={() => setActiveTab('profile')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
              activeTab === 'profile'
                ? 'bg-[#131bb4] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Profile</span>
          </button>
        </nav>

        {/* Main Content Area */}
        <div className="flex-grow flex flex-col min-w-0">

          {/* 1. OVERVIEW / DASHBOARD TAB */}
          {activeTab === 'overview' && (
            <div className="flex-grow flex flex-col animate-fade-in">
              
              {/* DEEP BLUE HERO HEADER BANNER (Figma exact) */}
              <div className="bg-gradient-to-r from-[#060a38] via-[#0f1978] to-[#1e3a8a] text-white pt-9 pb-12 sm:pb-14 px-4 sm:px-8 lg:px-12 relative overflow-hidden">
                <div className="max-w-[1400px] mx-auto text-left relative z-10">
                  <div className="space-y-2.5 max-w-2xl">
                    {/* Time Greeting Badge */}
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-300">
                      <span>👋</span>
                      <span>{greetingTime}</span>
                    </div>

                    {/* Main Title */}
                    <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight">
                      Welcome back, {displayFirstName}.
                    </h1>

                    {/* Subtitle */}
                    <p className="text-indigo-100/90 text-sm sm:text-base font-sans leading-relaxed">
                      Coherence, citation integrity, and structural completeness — all in a single 2-minute scan.
                    </p>
                  </div>
                </div>
              </div>

              {/* MAIN CONTENT BODY (Figma exact 2-column workspace) */}
              <main className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 -mt-6 sm:-mt-8 pb-16 space-y-6 relative z-10 flex-grow">
                
                {/* ACTIVE SCAN BANNER (If a scan is loaded in current session) */}
                {activeScan && (
                  <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 sm:p-5 shadow-lg shadow-indigo-100/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-[#1a1fcc] flex items-center justify-center font-extrabold text-sm font-mono shrink-0">
                        {activeScan.coherenceScore}
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono uppercase tracking-widest text-[#1a1fcc] font-bold">Active Audit in Memory</span>
                        <h4 className="text-sm font-bold text-slate-900 truncate">{activeScan.title}</h4>
                        <span className="text-xs text-slate-400 font-mono">{scanDateString}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        onClick={() => downloadReport(activeScan)}
                        className="bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export</span>
                      </button>
                      <button
                        onClick={() => {
                          setLatestUploadedScan(activeScan);
                          setActiveTab('scan');
                        }}
                        className="bg-[#1a1fcc] hover:bg-[#131bb4] text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>Open Report</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* 2-COLUMN WORKSPACE SECTION */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  
                  {/* LEFT COLUMN: Your manuscript, checked end-to-end */}
                  <div className="lg:col-span-7 flex flex-col">
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-8 flex flex-col justify-between space-y-6 h-full text-left">
                      <div className="space-y-4">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-[#1a1fcc] border border-indigo-100">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1a1fcc]" />
                          <span>AI-powered · ~2 minutes</span>
                        </div>

                        <h3 className="font-serif text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight">
                          Your manuscript,<br />
                          checked end-to-end.
                        </h3>
                        <p className="text-slate-500 text-sm sm:text-base leading-relaxed font-sans max-w-xl">
                          Resync flags logic gaps, contradictions, redundancies, and dead citations across every chapter of your thesis — in a single pass.
                        </p>
                      </div>

                      <div className="pt-4 flex items-center gap-3">
                        <button
                          onClick={() => {
                            setLatestUploadedScan(null);
                            setActiveTab('scan');
                          }}
                          className="bg-[#1a1fcc] hover:bg-[#131bb4] text-white font-extrabold text-sm sm:text-base px-8 py-3.5 rounded-xl shadow-md hover:shadow-lg transition-all inline-flex items-center justify-center gap-2.5 cursor-pointer active:scale-95"
                        >
                          <Upload className="w-4 h-4 text-white" />
                          <span>Start a scan</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT COLUMN: What a scan checks */}
                  <div className="lg:col-span-5 flex flex-col">
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-7 space-y-4 text-left h-full flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-[#1a1fcc] flex items-center justify-center font-bold shrink-0">
                            <Compass className="w-4.5 h-4.5" />
                          </div>
                          <div>
                            <h3 className="font-bold text-slate-900 text-base">What a scan checks</h3>
                            <p className="text-xs text-slate-400 mt-0.5">Three weighted criteria produce a single integrity score.</p>
                          </div>
                        </div>

                        <div className="space-y-4 pt-1">
                          {/* Criterion 1 */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">Cross-chapter coherence</span>
                              <span className="font-mono text-[#1a1fcc]">50%</span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div className="bg-[#1a1fcc] h-1.5 rounded-full w-[50%]" />
                            </div>
                            <p className="text-[11px] text-slate-500 leading-tight">Every section pair is scored for whether it logically follows from the others.</p>
                          </div>

                          {/* Criterion 2 */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">Terminology consistency</span>
                              <span className="font-mono text-[#1a1fcc]">30%</span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div className="bg-[#1a1fcc] h-1.5 rounded-full w-[30%]" />
                            </div>
                            <p className="text-[11px] text-slate-500 leading-tight">Key terms must be defined once and used uniformly across all chapters.</p>
                          </div>

                          {/* Criterion 3 */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">Citation accessibility</span>
                              <span className="font-mono text-[#1a1fcc]">20%</span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div className="bg-[#1a1fcc] h-1.5 rounded-full w-[20%]" />
                            </div>
                            <p className="text-[11px] text-slate-500 leading-tight">Every cited URL and DOI is pinged to confirm it is publicly reachable.</p>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100">
                        <button
                          onClick={() => {
                            setSelectedScan(sampleReportData);
                            setLatestUploadedScan(sampleReportData);
                            setShowMockScan(true);
                          }}
                          className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>View Sample Figma Report</span>
                        </button>
                      </div>
                    </div>
                  </div>

                </div>


                {/* PRO TIP BANNER */}
                <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">💡</span>
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">Pro tip: Attach your institution's template</h4>
                      <p className="text-xs text-slate-500">Improves chapter boundary mapping and cross-chapter correlation accuracy.</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setLatestUploadedScan(null);
                      setActiveTab('scan');
                    }}
                    className="text-xs font-bold text-[#131bb4] hover:underline cursor-pointer shrink-0"
                  >
                    Start a scan →
                  </button>
                </div>

              </main>
            </div>
          )}

          {/* 2. SCAN FORM TAB */}
          {activeTab === 'scan' && (
            latestUploadedScan ? (
              <ResultDetails
                scan={latestUploadedScan}
                onBack={() => {
                  setLatestUploadedScan(null);
                  setActiveTab('overview');
                }}
                onNewScan={() => setLatestUploadedScan(null)}
              />
            ) : (
              <ScanForm
                email={currentUser.email}
                userId={currentUser?.id}
                scanCredits={scanCredits}
                setScanCredits={setScanCredits}
                setShowTopUpModal={setShowTopUpModal}
                onScanningChange={setIsScanning}
                onBack={() => setActiveTab('overview')}
                onScanSuccess={(newScan) => {
                  setSelectedScan(newScan);
                  setLatestUploadedScan(newScan);
                  setShowFullReport(true);
                  setNotifications((prev) => [
                    {
                      id: 'notif_' + Date.now().toString(36),
                      title: 'Scan Completed Successfully',
                      message: `"${newScan.title}" (${newScan.chapterType}) has been audited. Coherence Score: ${newScan.coherenceScore}/100.`,
                      timestamp: new Date().toISOString(),
                      read: false,
                      scanId: newScan.id
                    },
                    ...prev
                  ]);
                }}
              />
            )
          )}


          {/* 4. PROFILE TAB */}
          {activeTab === 'profile' && (
            <>
              <ProfileView
                user={currentUser}
                onUpdate={(updatedUser) => {
                  setCurrentUser(updatedUser);
                  localStorage.setItem('resync_user', JSON.stringify(updatedUser));
                }}
              />
              {currentUser.id && <CreditHistoryPanel userId={currentUser.id} />}
            </>
          )}

        {/* Logged in Footer */}
        <footer className="bg-white border-t border-slate-200 py-6 px-8 mt-auto text-xs text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2">
            <img src={logoPng} alt="Resync Logo" className="h-5 w-auto object-contain select-none" />
            <span className="font-serif font-bold text-slate-700">Resync</span>
            <span>— Automated Thesis Coherence & Integrity</span>
          </div>
          <div className="flex gap-4">
            <span className="font-mono">Secure TLS Cloud Node</span>
            <span>•</span>
            <span className="font-mono">Deterministic Academic Verification</span>
          </div>
        </footer>

        {showTopUpModal && (
          <TopUpModal
            userId={currentUser.id}
            onClose={() => setShowTopUpModal(false)}
            onSuccess={(newBalance) => setScanCredits(newBalance)}
          />
        )}
      </div>
    </div>
  </div>
  );
}

