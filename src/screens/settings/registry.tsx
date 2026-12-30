import {
  Accessibility, AlarmClock, AppWindow, BatteryCharging, Bell, BookOpen, BrainCircuit, CloudDownload, Database, Eye,
  FileLock2, Fingerprint, History, KeyRound, Layers, LifeBuoy, ListChecks, Lock, MessageSquare, Mic, Package, Palette, Phone, Plug, PlugZap,
  ScrollText, Scale, ShieldAlert, ShieldCheck, Smartphone, Sparkles, Timer, User, Volume2, Wand2, Workflow, Zap, Cpu, Activity,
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
  { id: 'vani', label: 'Assistant', hint: 'Persona, voice engine, girlfriend mode, skills aur sub-agents' },
  { id: 'phone', label: 'Kaam aur messages', hint: 'Messages, connectors, automation aur permissions' },
  { id: 'safety', label: 'Privacy & safety', hint: 'App lock, guard, SOS aur focus tools' },
  { id: 'system', label: 'System', hint: 'Advanced, optional APIs, battery saver aur backup' },
];

export const PAGES: PageMeta[] = [
  // Assistant
  { id: 'personal', title: 'Personal', sub: 'Naam, mood aur Vani kaise baat kare', icon: User, group: 'vani', custom: true, keywords: 'name mood nickname greeting account' },
  { id: 'persona', title: 'Vani (Persona)', sub: 'Persona, bhasha, orb styles, dance mode aur voice preview', icon: Sparkles, group: 'vani', custom: true, keywords: 'persona dance orb avatar voice style mood' },
  { id: 'brain', title: 'Brain & Providers', sub: 'BYOK keys + models: Gemini 2.5 Flash, Groq, OpenRouter', icon: BrainCircuit, group: 'vani', custom: true, keywords: 'api key gemini groq openrouter model temperature byok provider' },
  { id: 'voice', title: 'Voice Engine', sub: 'Normal / Advanced Agentic, aur awaaz — Maya, Friday, Venom', icon: Volume2, group: 'vani', custom: true, keywords: 'tts stt speech recognition voice language bengali hindi native wake word continuous barge echo bluetooth mic offline on-device rate pitch swift soul mind' },
  { id: 'secret', title: 'Secret Settings', sub: 'Girlfriend mode, Romantic, Intense (18+)', icon: KeyRound, group: 'vani', custom: true, keywords: 'secret girlfriend mode romantic intense 18+ hidden' },
  { id: 'skills', title: 'Skills', sub: 'Installed playbooks (22 MIT) + local catalog', icon: Layers, group: 'vani', custom: true, keywords: 'skills marketplace playbook briefing whatsapp call photo music study offline' },
  { id: 'agents', title: 'Sub-agents', sub: '16 specialist helpers on/off karo', icon: Wand2, group: 'vani', custom: true, keywords: 'agents subagents coding study search research music weather phone' },
  { id: 'plugins', title: 'Plugin Marketplace', sub: '8 Android-safe TypeScript plugins (6 MIT ports)', icon: Package, group: 'vani', custom: true, keywords: 'plugins marketplace dice unit password text emi joke currency math' },
  { id: 'models', title: 'Voice Models & Guardian', sub: 'Silero VAD, DTLN-AEC aur SpeakerNet Voice Guardian', icon: Cpu, group: 'vani', custom: true, keywords: 'models vad dtln aec onnx tflite download sha256 guardian offline speakernet' },
  { id: 'ultra', title: 'Ultra Features', sub: 'YAMNet, Chehre (BlazeFace), Wallpaper, NFC HCE, Termux IPC', icon: Zap, group: 'vani', custom: true, keywords: 'ultra yamnet laughter wallpaper nfc hce termux biometric self upgrade bluetooth audio route face chehre' },
  { id: 'appearance', title: 'Appearance', sub: '11 themes (Frost default), 8 orb styles, character aur glow', icon: Palette, group: 'vani', custom: true, keywords: 'theme orb color font size radius appearance glow frost cyber' },
  { id: 'behaviour', title: 'Behaviour', sub: 'Island/orb overlay, media mode, boot pe start, terminal', icon: Smartphone, group: 'vani', custom: true, keywords: 'behaviour floating island orb camera blink edge glow media mode boot startup terminal p2p' },
  // Phone & messages
  { id: 'messages', title: 'Messages & WhatsApp', sub: 'WhatsApp, Telegram & imo alerts aur auto-reply', icon: MessageSquare, group: 'phone', custom: true, keywords: 'messages whatsapp telegram imo auto reply draft' },
  { id: 'connectors', title: 'Connectors', sub: 'GitHub, Notion, Google, Telegram aur email', icon: Plug, group: 'phone', custom: true, keywords: 'connect google whatsapp email calendar gmail github notion telegram' },
  { id: 'macros', title: 'Automation & Macros', sub: 'Accessibility, Notifications, Foreground Voice & Macros', icon: Workflow, group: 'phone', custom: true, keywords: 'macro automation accessibility notification listener foreground service torch alarm payment guard' },
  { id: 'permissions', title: 'Permissions', sub: 'Kaunsi cheez Vani ko allowed hai', icon: ShieldCheck, group: 'phone', custom: true, keywords: 'mic mic permissions notifications sms contacts camera location termux' },
  { id: 'accessibility', title: 'Accessibility', sub: 'Screen padhna aur taps karna', icon: Accessibility, group: 'phone', keywords: 'accessibility service tap screen' },
  { id: 'shortcuts', title: 'Volume key shortcut', sub: 'Donon volume keys 3 sec dabao', icon: Smartphone, group: 'phone', keywords: 'shortcut volume button key' },
  { id: 'decision-log', title: 'Decision log', sub: 'Vani ne kya kyun kiya — trace', icon: ScrollText, group: 'phone', custom: true, keywords: 'log decisions audit trace' },
  // Safety & Privacy
  { id: 'applock', title: 'App Lock & Privacy', sub: 'PIN, pattern, fingerprint aur auto-lock', icon: Lock, group: 'safety', custom: true, keywords: 'app lock pin pattern face fingerprint biometric auto lock privacy' },
  { id: 'screenlock', title: 'Screen Lock & Touch Guard', sub: 'Doosron se phone bachao', icon: Fingerprint, group: 'safety', keywords: 'screen lock touch guard face lock' },
  { id: 'sos', title: 'Emergency SOS', sub: 'Mushkil me contacts ko alert karo', icon: LifeBuoy, group: 'safety', keywords: 'sos emergency contact alert' },
  { id: 'study', title: 'Study Mode', sub: 'Countdown timer, pause/resume, summary aur notes', icon: Timer, group: 'safety', custom: true, keywords: 'study focus timer pomodoro countdown session notes rag' },
  { id: 'privacy', title: 'Privacy & Data', sub: 'Kya save hota hai, kya nahi', icon: FileLock2, group: 'safety', keywords: 'privacy data clear delete telemetry' },
  // System & Yaadein
  { id: 'memory', title: 'Memory', sub: 'Jo baatein Vani yaad rakhti hai', icon: Database, group: 'system', custom: true, keywords: 'yaadein memories notes remember' },
  { id: 'rag', title: 'Knowledge Base (RAG)', sub: 'Local docs, citations aur semantic search', icon: BookOpen, group: 'system', custom: true, keywords: 'rag knowledge base pdf docx notes search citation embeddings' },
  { id: 'backup', title: 'Backup & Restore', sub: 'Apni yaadein aur chats export/restore karo', icon: CloudDownload, group: 'system', custom: true, keywords: 'backup restore export import data' },
  { id: 'advanced', title: 'Advanced', sub: 'Behaviour, safety, permissions aur event triggers', icon: PlugZap, group: 'system', custom: true, keywords: 'advanced behaviour safety permissions triggers voice guardian chehre' },
  { id: 'optional', title: 'Optional', sub: 'Extra integrations — Maps / Places, Web search, Image gen', icon: Layers, group: 'system', custom: true, keywords: 'optional maps places tavily brave search image generation openai together' },
  { id: 'battery', title: 'Battery saver', sub: 'Vani chalte waqt battery kam kharch ho', icon: BatteryCharging, group: 'system', keywords: 'battery sleep idle power wake saver' },
  { id: 'triggers', title: 'Event triggers', sub: 'Battery, Bluetooth, Wi-Fi aur notifications par bole', icon: Zap, group: 'system', keywords: 'trigger notification charging unlock battery location headphones bluetooth wifi airplane' },
  { id: 'status', title: 'System Status', sub: 'Working, partial, permissions & untested report', icon: Activity, group: 'system', custom: true, keywords: 'status dashboard diagnostic health onnx litert vad dtln wake word untested permissions' },
  { id: 'security', title: 'Security & Ownership', sub: 'Mirrors, SHAs, independence audit & proposals', icon: ShieldAlert, group: 'system', custom: true, keywords: 'security ownership mirrors sha license independence upgrade proposal' },
  { id: 'about', title: 'About & Licences', sub: 'Version, credits aur open-source', icon: Sparkles, group: 'system', custom: true, keywords: 'about version licence license credits' },
  { id: 'mit-licences', title: 'MIT Licences', sub: 'MIT components, models aur full licence text', icon: Scale, group: 'system', custom: true, keywords: 'mit licence license open source copyright permission legal' },
];

export const GENERIC_PAGES: Record<string, string> = {
  accessibility: 'Accessibility service ON hone par Vani screen ka text padh sakti hai aur taps kar sakti hai. Phase 2 me ye seedha Android system settings se judega — tab tak toggle demo hai.',
  battery: 'Android background apps ko daba deta hai. Yahan set karo ki Vani kab soti hai aur kab jagti hai.',
  triggers: 'Har trigger ka ek cooldown hota hai taaki Vani baar-baar pareshan na kare.',
  screenlock: 'Agar koi galat chehra ya pattern try kare to Vani photo le sakti hai. (Demo UI)',
  sos: 'Emergency me Vani tumhare trusted contacts ko location ke saath message kar sakti hai. (Demo UI)',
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
    { kind: 'toggle', id: 'battery.lowPowerMode', title: 'Battery saver', sub: 'Vani chalte waqt sabse zyada battery khane wale hisse band kare', def: false },
    { kind: 'toggle', id: 'battery.keepInSaver', title: 'Saver me bhi chalu rakho', sub: 'Har ek battery khaata hai; zaroorat na ho to band rehne do', def: false },
    { kind: 'toggle', id: 'battery.keepWake', title: '"Hey Vani" sunta rahe', sub: 'Standby mic aur wake models. Off = sirf button se jagegi', def: true },
    { kind: 'toggle', id: 'battery.keepScreenSense', title: 'Screen ki samajh chalu rakho', sub: 'Har app switch par screen lookup aur text check', def: false },
    { kind: 'toggle', id: 'battery.keepGuardianPerSentence', title: 'Voice Guardian har sentence check kare', sub: 'Off = sirf wake word par check aur enrolment chalta rahega', def: false },
    { kind: 'toggle', id: 'battery.keep3d', title: '3D character rakho', sub: 'Off = Home par 3D character ki jagah orb/portrait dikhega', def: true },
    { kind: 'toggle', id: 'perm.batteryUnrestricted', title: 'Unrestricted battery', sub: 'Android Vani ko background me na sulaye', def: false },
    { kind: 'slider', id: 'battery.idleSleepMin', title: 'Idle sleep', sub: 'Itne minute kuch na ho to Vani so jaye', min: 1, max: 30, step: 1, unit: 'min', def: 5 },
    { kind: 'toggle', id: 'battery.sleepWhenIdle', title: 'Screen off par sone do', sub: 'Battery bachane ka best tarika', def: true },
    {
      kind: 'info',
      title: 'Saver kya badalta hai',
      body: 'Jab Battery saver ON hota hai: Voice Guardian per-sentence check band, screen text lookup band, aur 3D character ki jagah orb dikhega — jab tak upar alag se ON na rakho. "Hey Vani" chalu rehta hai jab tak upar band na karo.',
    },
  ],
  triggers: [
    { kind: 'toggle', id: 'trg.lowBattery', title: 'Battery critical (10%)', sub: 'Har discharge me ek baar urgent charging reminder', def: true },
    { kind: 'toggle', id: 'trg.batteryLow20', title: 'Battery low (20%)', sub: '20% par Hinglish voice alert (native receiver)', def: true },
    { kind: 'toggle', id: 'trg.batteryFull', title: 'Battery full (100%)', sub: 'Fully charged hone par alert (native receiver)', def: true },
    { kind: 'toggle', id: 'trg.chargingDisconnect', title: 'Charging disconnect hone par', sub: 'Charger nikalne par alert (native receiver)', def: true },
    { kind: 'toggle', id: 'trg.batterySaverOn', title: 'Battery saver on', sub: 'Phone saver me jaane par alert', def: false },
    { kind: 'toggle', id: 'trg.batterySaverOff', title: 'Battery saver off', sub: 'Normal power wapas aane par alert', def: false },
    { kind: 'toggle', id: 'trg.headphonesIn', title: 'Headphones lage', sub: 'Audio wired/headset par switch hone par', def: false },
    { kind: 'toggle', id: 'trg.headphonesOut', title: 'Headphones nikle', sub: 'Headphones hatne par volume guard', def: false },
    { kind: 'toggle', id: 'trg.btConnect', title: 'Bluetooth device connect hua', sub: 'Earbuds ya speaker judne par', def: false },
    { kind: 'toggle', id: 'trg.btDisconnect', title: 'Bluetooth device disconnect hua', sub: 'Device hatne par bataye', def: false },
    { kind: 'toggle', id: 'trg.wifiConnect', title: 'Wi-Fi connect hua', sub: 'Default OFF — network din bhar badalte rehte hain', def: false },
    { kind: 'toggle', id: 'trg.wifiDisconnect', title: 'Wi-Fi disconnect hua', sub: 'Offline mode ke liye alert', def: false },
    { kind: 'toggle', id: 'trg.airplaneOn', title: 'Airplane mode on/off', sub: 'Signal band ya chalu hone par', def: false },
    { kind: 'toggle', id: 'trg.newNotification', title: 'Naya notification aane par', sub: 'Zaroori alerts ka summary sunaye', def: false },
    { kind: 'toggle', id: 'trg.charging', title: 'Charging lagne par', sub: 'Din ka summary aur reminders', def: false },
    { kind: 'toggle', id: 'trg.screenUnlock', title: 'Screen unlock hone par', sub: 'Aaj ka pehla greeting', def: false },
    { kind: 'slider', id: 'trg.cooldownMin', title: 'Trigger cooldown', sub: 'Do triggers ke beech kam se kam gap', min: 5, max: 120, step: 5, unit: 'min', def: 15 },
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
