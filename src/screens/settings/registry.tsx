import {
  Accessibility, AlarmClock, AppWindow, BatteryCharging, Bell, BookOpen, BrainCircuit, CloudDownload, Database, Eye,
  FileLock2, Fingerprint, History, KeyRound, Layers, LifeBuoy, ListChecks, Lock, MessageSquare, Mic, Package, Palette, Phone, Plug, PlugZap,
  ScrollText, ShieldAlert, ShieldCheck, Smartphone, Sparkles, Timer, User, Volume2, Wand2, Workflow, Zap, Cpu, Activity,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type GroupId = 'vani' | 'phone' | 'safety' | 'system';

export type PageMeta = {
  id: string;
  title: string;
  sub: string;
  icon: LucideIcon;
  group: GroupId;
  custom?: boolean;
  keywords?: string;
};

export const GROUPS: { id: GroupId; label: string; hint: string }[] = [
  { id: 'vani', label: 'Vani', hint: 'Personality, brain, voice and looks' },
  { id: 'phone', label: 'Phone & automation', hint: 'What Vani can see and touch' },
  { id: 'safety', label: 'Safety', hint: 'Locks, guard and focus tools' },
  { id: 'system', label: 'System', hint: 'Backup, privacy and about' },
];

export const PAGES: PageMeta[] = [
  // Vani
  { id: 'personal', title: 'Personal', sub: 'Naam, mood aur Vani kaise baat kare', icon: User, group: 'vani', custom: true, keywords: 'name mood nickname greeting' },
  { id: 'persona', title: 'Persona', sub: '8 orb styles, dance mode, mood & voice preview', icon: Sparkles, group: 'vani', custom: true, keywords: 'persona dance orb avatar voice style mood' },
  { id: 'ultra', title: 'Ultra Features', sub: 'YAMNet, Live Wallpaper, NFC HCE, Termux IPC & Self-Upgrade', icon: Zap, group: 'vani', custom: true, keywords: 'ultra yamnet laughter wallpaper nfc hce termux biometric self upgrade bluetooth audio route' },
  { id: 'messages', title: 'Messages & Auto-Reply', sub: 'WhatsApp, Telegram & imo opt-in settings', icon: MessageSquare, group: 'phone', custom: true, keywords: 'messages whatsapp telegram imo auto reply draft' },
  { id: 'brain', title: 'Brain & Providers', sub: 'BYOK keys + models: Gemini, Groq, OpenRouter', icon: BrainCircuit, group: 'vani', custom: true, keywords: 'api key gemini groq openrouter model temperature byok provider' },
  { id: 'voice', title: 'Voice Engine', sub: 'STT, native TTS, language, mic test, wake word', icon: Volume2, group: 'vani', custom: true, keywords: 'tts stt speech recognition voice language bengali hindi native wake word continuous barge echo bluetooth mic offline on-device rate pitch' },
  { id: 'models', title: 'Voice Models', sub: 'Open-source Silero VAD & DTLN-AEC manager', icon: Cpu, group: 'vani', custom: true, keywords: 'models vad dtln aec onnx tflite download sha256 guardian offline' },
  { id: 'memory', title: 'Memory', sub: 'Jo baatein Vani yaad rakhti hai', icon: Database, group: 'vani', custom: true, keywords: 'yaadein memories notes remember' },
  { id: 'agents', title: 'Sub-agents', sub: '16 specialist helpers on/off karo', icon: Wand2, group: 'vani', custom: true, keywords: 'agents subagents coding study search research music weather phone' },
  { id: 'skills', title: 'Skills Marketplace', sub: '22 offline MIT playbooks + SHA-256 verify', icon: Layers, group: 'vani', custom: true, keywords: 'skills marketplace playbook briefing whatsapp call photo music study offline' },
  { id: 'plugins', title: 'Plugin Marketplace', sub: '8 Android-safe TypeScript plugins (6 MIT ports)', icon: Package, group: 'vani', custom: true, keywords: 'plugins marketplace dice unit password text emi joke currency math' },
  { id: 'rag', title: 'Knowledge Base (RAG)', sub: 'Local docs, citations aur semantic search', icon: BookOpen, group: 'vani', custom: true, keywords: 'rag knowledge base pdf notes search citation embeddings' },
  { id: 'appearance', title: 'Appearance', sub: '10 themes, 8 orb styles, fonts, motion', icon: Palette, group: 'vani', custom: true, keywords: 'theme orb color font size radius appearance glow' },
  // Phone
  { id: 'permissions', title: 'Permissions', sub: 'Kaunsi cheez Vani ko allowed hai', icon: ShieldCheck, group: 'phone', custom: true, keywords: 'mic mic permissions notifications sms contacts camera location' },
  { id: 'macros', title: 'Automation & Macros', sub: 'Accessibility, Notifications, Foreground Voice & Macros', icon: Workflow, group: 'phone', custom: true, keywords: 'macro automation accessibility notification listener foreground service torch alarm payment guard' },
  { id: 'accessibility', title: 'Accessibility', sub: 'Screen padhna aur taps karna', icon: Accessibility, group: 'phone', keywords: 'accessibility service tap screen' },
  { id: 'battery', title: 'Battery saver', sub: 'Background me Vani zinda kaise rahe', icon: BatteryCharging, group: 'phone', keywords: 'battery sleep idle power wake' },
  { id: 'triggers', title: 'Event triggers', sub: 'Kis event par Vani khud bole', icon: Zap, group: 'phone', keywords: 'trigger notification charging unlock battery location' },
  { id: 'decision-log', title: 'Decision log', sub: 'Vani ne kya kyun kiya — trace', icon: ScrollText, group: 'phone', custom: true, keywords: 'log decisions audit trace' },
  { id: 'connectors', title: 'Connectors', sub: 'Google, WhatsApp, email aur calendar', icon: Plug, group: 'phone', custom: true, keywords: 'connect google whatsapp email calendar gmail' },
  // Safety
  { id: 'applock', title: 'App Lock', sub: 'Vani app ko PIN ya face se kholo', icon: Lock, group: 'safety', keywords: 'app lock pin face fingerprint lock' },
  { id: 'screenlock', title: 'Screen Lock & Touch Guard', sub: 'Doosron se phone bachao', icon: Fingerprint, group: 'safety', keywords: 'screen lock touch guard face lock' },
  { id: 'sos', title: 'Emergency SOS', sub: 'Mushkil me contacts ko alert karo', icon: LifeBuoy, group: 'safety', keywords: 'sos emergency contact alert' },
  { id: 'study', title: 'Study Mode', sub: 'Distraction-free padhai sessions', icon: Timer, group: 'safety', keywords: 'study focus timer pomodoro' },
  // System
  { id: 'status', title: 'System Status', sub: 'Working, partial, permissions & untested report', icon: Activity, group: 'system', custom: true, keywords: 'status dashboard diagnostic health onnx litert vad dtln wake word untested permissions' },
  { id: 'security', title: 'Security & Ownership', sub: 'Mirrors, SHAs, independence audit & proposals', icon: ShieldAlert, group: 'system', custom: true, keywords: 'security ownership mirrors sha license independence upgrade proposal' },
  { id: 'backup', title: 'Backup & Restore', sub: 'Poora data export/import karo', icon: CloudDownload, group: 'system', custom: true, keywords: 'backup restore export import data' },
  { id: 'privacy', title: 'Privacy & Data', sub: 'Kya save hota hai, kya nahi', icon: FileLock2, group: 'system', keywords: 'privacy data clear delete telemetry' },
  { id: 'about', title: 'About & Licences', sub: 'Version, credits aur open-source', icon: Sparkles, group: 'system', custom: true, keywords: 'about version licence license credits' },
  { id: 'secret', title: 'Secret Settings', sub: 'Sirf janne walon ke liye', icon: KeyRound, group: 'system', custom: true, keywords: 'secret hidden easter egg' },
  { id: 'shortcuts', title: 'Volume key shortcut', sub: 'Donon volume keys 3 sec dabao', icon: Smartphone, group: 'phone', keywords: 'shortcut volume button key' },
];

export const GENERIC_PAGES: Record<string, string> = {
  accessibility: 'Accessibility service ON hone par Vani screen ka text padh sakti hai aur taps kar sakti hai. Phase 2 me ye seedha Android system settings se judega — tab tak toggle demo hai.',
  battery: 'Android background apps ko daba deta hai. Yahan set karo ki Vani kab soti hai aur kab jagti hai.',
  triggers: 'Har trigger ka ek cooldown hota hai taaki Vani baar-baar pareshan na kare.',
  applock: 'App kholne se pehle PIN ya biometric maango. (Demo UI)',
  screenlock: 'Agar koi galat chehra ya pattern try kare to Vani photo le sakti hai. (Demo UI)',
  sos: 'Emergency me Vani tumhare trusted contacts ko location ke saath message kar sakti hai. (Demo UI)',
  study: 'Study mode me notifications chhup jaate hain aur Vani sirf padhai me madad karti hai.',
  privacy: 'Vani ka phase 1 poora offline-local hai. Yahan batao kaun sa data save karna hai.',
  shortcuts: 'Volume key shortcut Android ki accessibility settings se set hota hai. Demo:',
};

export type SimpleRowSpec =
  | { kind: 'toggle'; id: string; title: string; sub?: string; def?: boolean }
  | { kind: 'slider'; id: string; title: string; sub?: string; min: number; max: number; step?: number; unit?: string; def: number }
  | { kind: 'select'; id: string; title: string; sub?: string; options: { value: string; label: string }[]; def: string }
  | { kind: 'text'; id: string; title: string; sub?: string; placeholder?: string; def?: string }
  | { kind: 'info'; title: string; body: string; tone?: 'ok' | 'warn' | 'danger' }
  | { kind: 'action'; id: string; title: string; sub?: string; tone?: 'danger' };

export const PAGE_ROWS: Record<string, SimpleRowSpec[]> = {
  accessibility: [
    { kind: 'info', title: 'Abhi demo mode', body: 'Phase 1 me switches sirf state save karte hain. Asli accessibility service Phase 2 me banegi.', tone: 'warn' },
    { kind: 'toggle', id: 'perm.accessibility', title: 'Accessibility service', sub: 'Screen padhna aur tap karna', def: false },
    { kind: 'toggle', id: 'perm.notificationAccess', title: 'Notification access', sub: 'Alerts ka summary padhna', def: false },
    { kind: 'select', id: 'acc.delay', title: 'Tap speed', sub: 'Vani kitni jaldi tap kare', options: [{ value: 'fast', label: 'Fast' }, { value: 'normal', label: 'Normal' }, { value: 'slow', label: 'Slow' }], def: 'normal' },
    { kind: 'toggle', id: 'perm.overlay', title: 'Display over other apps', sub: 'Floating orb ke liye', def: false },
    { kind: 'toggle', id: 'acc.haptics', title: 'Haptic feedback', sub: 'Har tap par halka vibration', def: true },
  ],
  battery: [
    { kind: 'toggle', id: 'perm.batteryUnrestricted', title: 'Unrestricted battery', sub: 'Android Vani ko na sulaye', def: false },
    { kind: 'slider', id: 'battery.idleSleepMin', title: 'Idle sleep', sub: 'Itne minute kuch na ho to Vani so jaye', min: 1, max: 30, step: 1, unit: 'min', def: 5 },
    { kind: 'toggle', id: 'battery.lowPowerMode', title: 'Low power mode', sub: 'Sirf wake word sunati rahegi, baaki off', def: false },
    { kind: 'toggle', id: 'battery.sleepWhenIdle', title: 'Screen off par sone do', sub: 'Battery bachane ka best tarika', def: true },
    { kind: 'info', title: 'Tip', body: 'Low power mode ON karke Vani ko Android ki battery optimization se bachao — notification hamesha dikhti rahegi.' },
  ],
  triggers: [
    { kind: 'toggle', id: 'trg.newNotification', title: 'Naya notification aane par', sub: 'Zaroori alerts ka summary sunaye', def: false },
    { kind: 'toggle', id: 'trg.charging', title: 'Charging lagne par', sub: 'Din ka summary aur reminders', def: false },
    { kind: 'toggle', id: 'trg.screenUnlock', title: 'Screen unlock hone par', sub: 'Aaj ka pehla greeting', def: false },
    { kind: 'toggle', id: 'trg.lowBattery', title: 'Battery 20% se neeche', sub: 'Charging ka reminder', def: true },
    { kind: 'toggle', id: 'trg.locationExit', title: 'Kisi jagah se nikalne par', sub: '“Ghar chhoda” jaisi reminders', def: false },
    { kind: 'slider', id: 'trg.cooldownMin', title: 'Trigger cooldown', sub: 'Do triggers ke beech kam se kam gap', min: 5, max: 120, step: 5, unit: 'min', def: 15 },
  ],
  applock: [
    { kind: 'toggle', id: 'safety.appLock', title: 'App lock ON', sub: 'Vani kholne par PIN maango', def: false },
    { kind: 'text', id: 'applock.pin', title: '4-digit PIN', sub: 'Local demo me hi save hota hai', placeholder: '••••' },
    { kind: 'select', id: 'applock.method', title: 'Unlock method', options: [{ value: 'pin', label: 'PIN' }, { value: 'pattern', label: 'Pattern' }, { value: 'biometric', label: 'Biometric' }], def: 'pin' },
    { kind: 'toggle', id: 'safety.autoLockDelay', title: 'Turant lock karo', sub: 'App background jaate hi', def: true },
    { kind: 'toggle', id: 'applock.panicWipe', title: 'Galat PIN log', sub: '5 galat tries par photo', def: false },
  ],
  screenlock: [
    { kind: 'toggle', id: 'safety.faceLock', title: 'Face Lock', sub: 'Sirf tumhara chehra dekh kar khule', def: false },
    { kind: 'toggle', id: 'safety.touchGuard', title: 'Touch Guard', sub: 'Doosre ke haath me phone jaye to lock', def: true },
    { kind: 'toggle', id: 'safety.scamShield', title: 'Scam Shield', sub: 'Suspicious links aur calls par warning', def: true },
    { kind: 'toggle', id: 'safety.paymentGuard', title: 'Payment Guard', sub: 'Payment apps khulte hi accessibility pause', def: true },
    { kind: 'slider', id: 'safety.autoLockDelay', title: 'Auto-lock after', min: 10, max: 120, step: 10, unit: 'sec', def: 30 },
    { kind: 'info', title: 'Privacy', body: 'Face data sirf phone par rehta hai, kabhi upload nahi hota. Phase 1 me ye settings demo hain.' },
  ],
  sos: [
    { kind: 'toggle', id: 'safety.sos', title: 'Emergency SOS ON', sub: 'Power button 5 baar dabane par', def: false },
    { kind: 'text', id: 'sos.contact1', title: 'Trusted contact 1', placeholder: '+91 …' },
    { kind: 'text', id: 'sos.contact2', title: 'Trusted contact 2', placeholder: '+91 …' },
    { kind: 'text', id: 'sos.message', title: 'SOS message', placeholder: 'Mujhe turant madad chahiye, main …' },
    { kind: 'toggle', id: 'sos.shareLocation', title: 'Location bhejo', sub: 'Message ke saath live location', def: true },
    { kind: 'toggle', id: 'sos.siren', title: 'Siren bajao', sub: '3 second loud alarm', def: false },
  ],
  study: [
    { kind: 'toggle', id: 'safety.studyMode', title: 'Study Mode ON', sub: 'Distracting apps block karo', def: false },
    { kind: 'slider', id: 'study.sessionMin', title: 'Session length', min: 15, max: 90, step: 5, unit: 'min', def: 25 },
    { kind: 'slider', id: 'study.breakMin', title: 'Break length', min: 5, max: 20, step: 1, unit: 'min', def: 5 },
    { kind: 'toggle', id: 'study.blockSocial', title: 'Social apps block', sub: 'Session ke dauran notifications band', def: true },
    { kind: 'toggle', id: 'study.quizMe', title: 'Quiz me', sub: 'Session ke end me 3 sawaal', def: true },
  ],
  privacy: [
    { kind: 'info', title: 'Local-first + BYOK', body: 'Chats, yaadein aur settings sirf is phone par rehte hain. Jab tum message bhejte ho, wahi text tumhari API key ke saath chune hue provider (Gemini, Groq ya OpenRouter) ko jaata hai. Keys Android Keystore me AES-256-GCM se encrypted rehti hain, backup me by default nahi jaati, aur app me koi hardcoded key nahi hai. Koi analytics ya crash-report server nahi hai.' },
    { kind: 'toggle', id: 'privacy.saveHistory', title: 'Chat history save karo', sub: 'Off karne par nayi baatein save nahi hongi', def: true },
    { kind: 'toggle', id: 'privacy.saveMemory', title: 'Memory save karo', sub: 'Vani jo yaad rakhti hai', def: true },
    { kind: 'toggle', id: 'privacy.crashReports', title: 'Anonymous crash reports', sub: 'Abhi hamesha off — koi report nahi bhejta', def: false },
    { kind: 'toggle', id: 'privacy.personalised', title: 'Personalised suggestions', sub: 'Tumhare naam aur mood ke hisaab se', def: true },
    { kind: 'action', id: 'clear-chats', title: 'Saari chats delete karo', sub: 'History poori tarah saaf', tone: 'danger' },
    { kind: 'action', id: 'clear-memory', title: 'Saari memory delete karo', sub: 'Vani sab bhool jayegi', tone: 'danger' },
  ],
  shortcuts: [
    { kind: 'info', title: 'Demo shortcut', body: 'Android me volume-up + volume-down 3 second dabane se Vani khulegi. Ye shortcut accessibility settings se on hota hai.' },
    { kind: 'toggle', id: 'shortcut.volume', title: 'Volume key shortcut', sub: '3 second hold', def: false },
    { kind: 'toggle', id: 'shortcut.power', title: 'Power button double press', sub: 'Assistant khole', def: false },
  ],
};
