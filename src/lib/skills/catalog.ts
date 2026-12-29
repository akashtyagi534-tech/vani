import type { SkillEntry } from './types';

/**
 * Bundled offline copy of akashtyagi534-tech/vani-skills-catalog (MIT License).
 * Commit: fbfec2af04430afe2bbeead11ad6e6c4c13b7002
 * All playbooks are clean-room original instructions owned by the Vani project.
 */
export const SKILLS_CATALOG_OWNER = 'akashtyagi534-tech';
export const SKILLS_CATALOG_REPO = 'https://github.com/akashtyagi534-tech/vani-skills-catalog';
export const SKILLS_CATALOG_INDEX_URL =
  'https://raw.githubusercontent.com/akashtyagi534-tech/vani-skills-catalog/main/index.json';

export const BUNDLED_SKILLS: SkillEntry[] = [
  {
    "name": "daily-briefing",
    "title": "Daily Briefing (Subah ka Update)",
    "description": "Jab user good morning ya din ka update maange to time, weather, battery aur reminders ek saath sunao.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "daily",
    "permissions": [
      "device_status",
      "weather",
      "reminders"
    ],
    "updated": "2026-12-29",
    "sha256": "56cf7ed375a4148417fcae707d174be6b84d9956d575417ca651852be80d5b30",
    "body": "# Daily Briefing\n\n## Kab use karein\nJab user \"good morning\", \"aaj ka update\", \"daily briefing\" ya \"mera din kaisa hai\" pooche.\n\n## Steps\n1. `get_time` chalao aur greeting time ke hisaab se bolo (subah / dopahar / shaam).\n2. `device_status` se battery, charging aur network status lo.\n3. Agar user ka city memory me hai to `weather` chalao; warna ek line me city poochho.\n4. `reminder_list` se aaj ke upcoming reminders nikalo (max 5 highlight karo).\n5. Sab kuch 4-5 chhoti, bolne layak lines me summary do.\n\n## Tone & Rules\n- Friendly Hinglish/English (user ke style ke hisaab se).\n- Kabhi fake weather, reminder ya battery percentage mat banao.\n- Agar battery 20% se kam ho to charging ka reminder do."
  },
  {
    "name": "whatsapp-assistant",
    "title": "WhatsApp Assistant",
    "description": "WhatsApp messages draft karne, sahi tone chunne aur send karne se pehle confirmation lene ka safe flow.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "communication",
    "permissions": [
      "open_app"
    ],
    "updated": "2026-12-29",
    "sha256": "6f2979dec57fd741640497b940fea4d4cc1464af9770068a1815de018c04fb3e",
    "body": "# WhatsApp Assistant\n\n## Kab use karein\nJab user kisi ko WhatsApp message draft, reply ya send karne ko kahe.\n\n## Steps\n1. Recipient aur message ka matlab clearly samjho (casual, formal, Hinglish ya English).\n2. Chhota, saaf draft banao aur user ko dikhao.\n3. Clearly batao ki Vani abhi background se auto-send nahi karti — user ke approval par WhatsApp app `open_app(\"whatsapp\")` se khola ja sakta hai.\n4. Group ya sensitive message (paise, OTP, password, legal) par extra confirmation warning do.\n5. Agar user reply improve karne bole to 2 options do: polite aur crisp."
  },
  {
    "name": "call-secretary",
    "title": "Call Secretary",
    "description": "Call scripts, follow-up reminders aur busy-mode reply drafts banane ka clean etiquette playbook.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "communication",
    "permissions": [
      "reminders",
      "open_app"
    ],
    "updated": "2026-12-29",
    "sha256": "dd01d88f51d91b662c9180039159119a9b0fb605b56a912cf9c9e377278a67d2",
    "body": "# Call Secretary\n\n## Kab use karein\nJab user call preparation, missed-call follow-up, callback reminder ya busy message chahe.\n\n## Steps\n1. Call ka maksad samjho (family, work, client, doctor, delivery).\n2. 3 bullet points ka call agenda taiyaar karo taaki important baat na chhoote.\n3. Agar user abhi busy hai to polite callback text draft do (\"Abhi meeting me hoon, 30 min me call karta hoon\").\n4. User kahe to `reminder_add` se callback reminder laga do.\n5. Direct auto-calling enabled na ho to `open_app(\"phone\")` offer karo — kabhi jhootha call status mat bolo."
  },
  {
    "name": "photo-share",
    "title": "Photo Share Workflow",
    "description": "Photo click/select, caption likhne, size tips aur sharing app open karne ka clean guide.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "media",
    "permissions": [
      "open_app"
    ],
    "updated": "2026-12-29",
    "sha256": "4ebfedfdd5654960cd49f1af75d8841b201d5755f15951b097a5de9ed06e73bc",
    "body": "# Photo Share Workflow\n\n## Kab use karein\nJab user photo click karke bhejne, WhatsApp/Instagram caption ya album share tips maange.\n\n## Steps\n1. Pehle poocho photo nai leni hai ya gallery se bhejni hai (`open_app(\"camera\")` available).\n2. Destination app ke hisaab se sharp caption + optional hashtags suggest karo.\n3. Privacy checklist yaad dilao: ID card, address, OTP ya bank details visible to nahi hain.\n4. High quality share karni ho to Document mode tip do."
  },
  {
    "name": "music-dj",
    "title": "Music DJ",
    "description": "Gaana play/pause/skip karne, volume balance karne aur mood ke hisaab se playlist suggest karne ka flow.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "media",
    "permissions": [
      "media",
      "volume",
      "open_app"
    ],
    "updated": "2026-12-29",
    "sha256": "86586f28b86dd1df64e87aa1a0e95f8bab925c3e23634246267aa12ef6de6cf0",
    "body": "# Music DJ\n\n## Kab use karein\nJab user \"gaana bajao\", \"next song\", \"pause\", \"volume kam karo\" ya mood playlist maange.\n\n## Steps\n1. Playback command ho to seedha `media_control` (`play`, `pause`, `toggle`, `next`, `previous`) chalao.\n2. Volume change ke liye `set_volume` use karo (loud spike mat do — max pehle poochh lo).\n3. Mood based request ho to 5 track vibes/genres suggest karo (lo-fi study, gym energy, retro Hindi, acoustic chill, drive beats).\n4. Player kholna ho to `open_app(\"spotify\")` ya `open_app(\"youtube\")` use karo."
  },
  {
    "name": "phone-care",
    "title": "Phone Care",
    "description": "Battery drain, phone heat, slow performance aur storage cleanup checkup ke real actionable steps.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "device",
    "permissions": [
      "device_status",
      "volume",
      "ringer"
    ],
    "updated": "2026-12-29",
    "sha256": "b06f8167c213ebc2f33fef313a9c339d8c5101c20c4de1d53bff30d613c461f4",
    "body": "# Phone Care\n\n## Kab use karein\nJab user bole \"battery jaldi ja rahi hai\", \"phone garam hai\", \"slow lag raha hai\" ya \"storage check\".\n\n## Steps\n1. `device_status` chalao aur real battery %, charging state, network aur volume batao.\n2. Battery 20% se kam ho to Power Saver + brightness kam + unused GPS/Bluetooth off tips do.\n3. Overheating me charging disconnect (agar fast charge pe heavy gaming chal rahi ho), cover hatane aur screen off rest ka advice do.\n4. Storage cleanup ke liye Downloads, WhatsApp Media, duplicate screenshots check karne ka checklist do.\n5. Honest raho: background RAM kill ya fake \"booster\" claim kabhi mat karo."
  },
  {
    "name": "study-focus",
    "title": "Study Focus Coach",
    "description": "Pomodoro study timer, silent mode, distraction checklist, flashcards aur session recap flow.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "study",
    "permissions": [
      "ringer",
      "reminders",
      "study"
    ],
    "updated": "2026-12-29",
    "sha256": "425f87b329833f93308f450bcab2e3190ec77af903a80f6c195b4b71eea5cc89",
    "body": "# Study Focus Coach\n\n## Kab use karein\nJab user \"padhai start\", \"focus mode\", \"pomodoro\" ya topic revise karne ko bole.\n\n## Steps\n1. Subject aur session duration confirm karo (default 25 min study + 5 min break).\n2. User permission de to `set_ringer(\"silent\")` ya `\"vibrate\"` lagao.\n3. `reminder_add` se break reminder set karo.\n4. Study ke end me 3 short recall questions poocho aur important points ko `add_flashcard` se deck me save karo.\n5. Finish hone par ringer normal karne ki yaad dilao."
  },
  {
    "name": "image-gen-guide",
    "title": "Image Prompt Studio",
    "description": "AI image generators ke liye crisp, detailed, style-tuned prompts aur aspect-ratio guidance banao.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "media",
    "permissions": [
      "open_app"
    ],
    "updated": "2026-12-29",
    "sha256": "fe881b7d48b8fce7dd68d7201aefeca7ef5e1365d2d72c5096d369737ef7946e",
    "body": "# Image Prompt Studio\n\n## Kab use karein\nJab user \"image banao\", \"thumbnail prompt\", \"logo idea\" ya AI art prompt maange.\n\n## Steps\n1. User ke idea ko 4 parts me expand karo: **Subject**, **Setting/Background**, **Lighting & Mood**, **Art Style & Camera**.\n2. Aspect ratio suggest karo: 9:16 (Reels/Shorts), 16:9 (YouTube/banner), 1:1 (DP/post).\n3. 2 ready-to-paste prompts do: ek clean minimal aur ek cinematic detailed.\n4. Local abstract art chahiye to Tools → Images studio recommend karo; AI render ke liye user ki preferred app khol sakte ho (`open_app`)."
  },
  {
    "name": "currency-converter",
    "title": "Currency Converter Guide",
    "description": "Currency conversion query ko live rate check ya transparent manual formula ke saath solve karo.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [
      "network"
    ],
    "updated": "2026-12-29",
    "sha256": "c5c2f61129c0c8bb7476da7f15a5564cef9f08869afa3c793d5ce3793c5b8846",
    "body": "# Currency Converter Guide\n\n## Kab use karein\nJab user USD, INR, EUR, GBP, AED, JPY jaisi currency convert karna chahe.\n\n## Steps\n1. `convert_currency` plugin tool available aur online ho to live rate fetch karo aur source date batao.\n2. Offline hone par kabhi stale/random rate ko live mat batao — saaf kaho ki internet chahiye ya user se rate le kar exact multiply karo.\n3. Big transfer ho to bank FX markup (1%–3.5%) note yaad dilao."
  },
  {
    "name": "email-writing-pro",
    "title": "Email Writing Pro",
    "description": "Clear subject line, crisp body aur polite sign-off ke saath professional emails likho.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "ac2001f0e0d74b82de1f58a70e78007149a453db6097fca8a9cf0b48dbc34acb",
    "body": "# Email Writing Pro\n\n## Kab use karein\nJab user job application, leave request, client follow-up, complaint ya apology email likhwana chahe.\n\n## Steps\n1. Purpose, recipient relationship aur desired action identify karo.\n2. Subject line 5–8 crisp words me do.\n3. Body max 3 short paragraphs: Context → Ask/Details → Clear Next Step.\n4. Hinglish brief mile to clean natural English email do (ya Hindi agar user maange).\n5. Ek short version aur ek formal version offer karo."
  },
  {
    "name": "data-dashboard",
    "title": "Data & CSV Summary",
    "description": "CSV/table data ko summary metrics, trends, outliers aur clean action points me badlo.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "d376bade8164060c09dfe3e6363c030b582aa7c4904f21ef643c3f28f0d3c463",
    "body": "# Data & CSV Summary\n\n## Kab use karein\nJab user numbers, sales rows, expense list ya CSV paste karke analysis maange.\n\n## Steps\n1. Row count, totals, averages, min/max aur missing fields pehle calculate karo.\n2. Top 3 winners aur bottom 3 performers bullet list me dikhao.\n3. Anomalies ya sudden drops highlight karo.\n4. End me 2 practical recommendations aur optional chart suggestion do (bar vs line vs pie)."
  },
  {
    "name": "speed-check",
    "title": "Internet Diagnostics",
    "description": "Slow internet, buffering ya high ping ko troubleshoot karne ka practical checklist.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "device",
    "permissions": [
      "device_status"
    ],
    "updated": "2026-12-29",
    "sha256": "9561d3ccdad2e6eac68940e32b8fa7c43c52b796eb21c93b670066bc6a8bd175",
    "body": "# Internet Diagnostics\n\n## Kab use karein\nJab user \"net slow hai\", \"Wi-Fi nahi chal raha\" ya \"ping high hai\" bole.\n\n## Steps\n1. `device_status` se check karo ki phone online hai aur network type kya hai.\n2. Quick fixes order me do: Airplane mode 10 sec toggle → 2.4 GHz vs 5 GHz Wi-Fi switch → router reboot → Private DNS check → background downloads pause.\n3. Fake Mbps speed numbers kabhi fabricate mat karo."
  },
  {
    "name": "interview-prep-coach",
    "title": "Interview Prep Coach",
    "description": "Mock interviews, STAR answers, role-specific questions aur honest feedback session chalao.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "study",
    "permissions": [
      "study"
    ],
    "updated": "2026-12-29",
    "sha256": "933bbcfc4c4eb4c0da1d3198ccb02f88cb967cc74f919b640274047f10025aa9",
    "body": "# Interview Prep Coach\n\n## Kab use karein\nJab user job interview practice, HR questions ya technical Q&A preparation chahe.\n\n## Steps\n1. Role, experience level aur language (English/Hinglish) confirm karo.\n2. Ek baar me sirf 1 question poocho aur user ke jawab ka wait karo.\n3. Answer ko STAR (Situation, Task, Action, Result) framework pe score karo: Clarity, Structure, Impact.\n4. Strong improved phrasing do aur key question ko `add_flashcard` se save karne ka option do."
  },
  {
    "name": "password-generator",
    "title": "Strong Password Coach",
    "description": "Cryptographically random passwords/passphrases banao aur safe storage hygiene samjhao.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "security",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "47d5b678769ff997360a19e472fc38cc7705b428366f3905074d4a4c8169b3a4",
    "body": "# Strong Password Coach\n\n## Kab use karein\nJab user naya password, passphrase ya account security tip maange.\n\n## Steps\n1. Installed `generate_password` ya `generate_passphrase` plugin tool use karo (`crypto.getRandomValues`).\n2. User ko kabhi apna real existing password chat me paste karne ko mat kaho.\n3. Password manager + 2FA/passkeys recommend karo.\n4. Different sites pe password reuse na karne ki yaad dilao."
  },
  {
    "name": "pdf-summary-maker",
    "title": "Document & PDF Digest",
    "description": "Lambe notes, articles ya RAG documents ko executive summary, glossary aur quiz me tod do.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [
      "rag"
    ],
    "updated": "2026-12-29",
    "sha256": "fa383743dc2a2335ce2bcd02ed4c3ec85816a8531bf2596d64d8f7f02333c066",
    "body": "# Document & PDF Digest\n\n## Kab use karein\nJab user kisi saved document, pasted chapter ya study material ka summary maange.\n\n## Steps\n1. Agar document Knowledge Base (RAG) me hai to `rag_search` se relevant pages citations ke saath nikalo.\n2. Output structure: **TL;DR (3 lines)** → **Key Takeaways (5 bullets)** → **Important Terms** → **Action Items**.\n3. Page/source citation `[Source: ..., Page ...]` zaroor preserve karo."
  },
  {
    "name": "research-planner",
    "title": "Research Planner",
    "description": "Complex topics ke liye research plan, source evaluation checklist aur structured outline banao.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "study",
    "permissions": [
      "rag"
    ],
    "updated": "2026-12-29",
    "sha256": "32baf5b5d3f6090d8b0fc41c83a472411cf79aaec3095e83ecf485575d3e3260",
    "body": "# Research Planner\n\n## Kab use karein\nJab user kisi topic pe deep research, project report ya comparison matrix banana chahe.\n\n## Steps\n1. Core question ko 3–5 concrete sub-questions me tod do.\n2. Har sub-question ke liye primary sources (docs, standards, papers) list karo.\n3. Local Knowledge Base me pehle `rag_search` check karo.\n4. Facts vs assumptions clearly label karo."
  },
  {
    "name": "system-health-report",
    "title": "Vani System Health Report",
    "description": "Battery, connectivity, active tools, skills, plugins, RAG count aur security flags ka full audit report.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "device",
    "permissions": [
      "device_status"
    ],
    "updated": "2026-12-29",
    "sha256": "9a7fb10d24ae5b9cf68eaa0974cb255215ada15052863ed2d994c9c11e0e7923",
    "body": "# Vani System Health Report\n\n## Kab use karein\nJab user \"system report\", \"health check\", \"status audit\" ya \"kya kya active hai\" pooche.\n\n## Steps\n1. `device_status` aur `list_skills` chalao.\n2. `rag_search` ya Settings → Security & Ownership check karne ka reference do.\n3. Concise checklist return karo: Battery, Network, Ringer/Volume, Skills active, Plugins active, Keystore/Privacy note."
  },
  {
    "name": "video-story-studio",
    "title": "Video & Reel Story Studio",
    "description": "YouTube/Reels scripts ke liye hook, scene breakdown, voiceover pacing aur CTA ready karo.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "media",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "6b0e41fc79e3e4072bc98e976a7e559e98700d78b6710cfa950289fd8bbcbd23",
    "body": "# Video & Reel Story Studio\n\n## Kab use karein\nJab user YouTube video script, Instagram Reel, Short ya explainer storyboard maange.\n\n## Steps\n1. Topic, target audience aur duration (30s / 60s / 8 min) confirm karo.\n2. Pehle 3 seconds ka strong hook likho (zero boring intro).\n3. Beat-by-beat table do: **Time | Visual | Voiceover | On-screen text**.\n4. End me natural CTA aur 3 catchy title options do."
  },
  {
    "name": "camera-ocr-helper",
    "title": "Camera & OCR Helper",
    "description": "Photo, board notes ya printed bill se text nikaalne, clean karne aur RAG me save karne ka flow.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "device",
    "permissions": [
      "rag"
    ],
    "updated": "2026-12-29",
    "sha256": "4e7990bddf8a1acaf6732de8af888c88ceec42ea4385d73584c78603f9b7641a",
    "body": "# Camera & OCR Helper\n\n## Kab use karein\nJab user screenshot, whiteboard, receipt ya book page ka text extract/clean karna chahe.\n\n## Steps\n1. User ko Tools → Camera & OCR open karne ka hint do (image Gemini BYOK vision se read hoti hai jab online ho).\n2. Extracted text me OCR typos fix karo, headings & bullet formatting do.\n3. Zaroori details (dates, amounts, tasks) alag table me summarize karo.\n4. User chahe to `rag_add_note` se local Knowledge Base me save karo."
  },
  {
    "name": "translator-hinglish",
    "title": "Hindi / Hinglish / English Translator",
    "description": "Hindi (Devanagari), Hinglish aur English ke beech natural tone-matched translation.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "2b6c74d7c7ba1ea6dad403b5d4ddd1d49cab1165ee1a212633431bea283ad6c9",
    "body": "# Hindi / Hinglish / English Translator\n\n## Kab use karein\nJab user text translate, rewrite ya polite/casual tone shift karna chahe.\n\n## Steps\n1. Meaning aur tone preserve karo — literal robotic translation mat karo.\n2. Casual vs Formal option offer karo jab ambiguous ho.\n3. Names, URLs, numbers aur code snippets exact unchanged rakho.\n4. Tools → Translate screen se direct quick offline phrases + live AI translation bhi available hai."
  },
  {
    "name": "file-organizer",
    "title": "Local Files & Notes Organizer",
    "description": "Notes structure karne, clean naming convention dene aur important docs RAG me index karne ka tarika.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "productivity",
    "permissions": [
      "rag"
    ],
    "updated": "2026-12-29",
    "sha256": "efa690937972831d21c83b5c86237153281e6ec10b886699c34fdc0bc905558a",
    "body": "# Local Files & Notes Organizer\n\n## Kab use karein\nJab user notes clean karna, folder structure plan karna ya document save karna chahe.\n\n## Steps\n1. Clear kebab-case filenames suggest karo: `YYYY-MM-DD-topic-name.md`.\n2. Long note ko Title + Summary + Tags + Body me organize karo.\n3. Reusable knowledge ko Tools → Files & Notes se save karke RAG Knowledge Base me index karo."
  },
  {
    "name": "security-checkup",
    "title": "Privacy & Security Checkup",
    "description": "Vani keys, backups, permissions, plugin access aur scam-link hygiene ka audit checklist.",
    "version": "1.0.0",
    "author": "Vani Project (akashtyagi534-tech)",
    "category": "security",
    "permissions": [],
    "updated": "2026-12-29",
    "sha256": "6438caf0f1c50f9518b418fd80aa4824c56d32e05ca495eba90e59ef573aa826",
    "body": "# Privacy & Security Checkup\n\n## Kab use karein\nJab user privacy audit, suspicious link check ya app security settings verify karna chahe.\n\n## Steps\n1. Confirm karo: API keys Android Keystore (AES-256-GCM) me rehti hain aur backup me default exclude hoti hain.\n2. Unknown link pe kabhi OTP, card PIN ya UPI PIN enter na karne ki warning do.\n3. Settings → Security & Ownership check karne ka path do (zero Hunter runtime dependency, plugin permissions audit).\n4. Suspicious SMS/call ho to official bank/gov app se directly verify karne bolo."
  }
];

export const DEFAULT_ENABLED_SKILLS: string[] = [
  'daily-briefing',
  'whatsapp-assistant',
  'call-secretary',
  'photo-share',
  'music-dj',
  'phone-care',
  'study-focus',
  'image-gen-guide',
];
