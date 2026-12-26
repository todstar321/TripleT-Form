import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Upload,
  RotateCcw,
  Sparkles,
  Users,
  CheckCircle2,
  Gift,
  Armchair,
  Shirt,
  Image as ImageIcon,
  Eye,
  EyeOff,
  X,
  Camera,
  Loader2,
  UserCheck,
  Snowflake,
  Bell,
  BellOff,
  Play,
  Plus,
  Square,
  Circle,
  Shapes,
  Music
} from "lucide-react";
import { uploadToCloudinary, optimizeCloudinaryUrl } from "../utils/cloudinary";

const PHOTO_WALL_STORAGE_KEY = "sme_fan_photo_wall_config_v1";
const DEFAULT_ARRIVAL_YOUTUBE_URL = "https://youtu.be/3ZztMvjubZc";

function extractYouTubeId(url = "") {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  const patterns = [
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/
  ];
  for (const p of patterns) {
    const m = trimmed.match(p);
    if (m && m[1]) return m[1];
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  return "";
}

// Generate clean, festive SVG portrait avatars as data URLs (100% offline-safe, zero broken links)
function makeDemoAvatarDataUrl(initials, bgFrom, bgTo, accent = "#ffffff") {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgFrom}"/>
        <stop offset="100%" stop-color="${bgTo}"/>
      </linearGradient>
      <radialGradient id="s" cx="28%" cy="22%" r="60%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.32)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
      </radialGradient>
    </defs>
    <rect width="400" height="400" fill="url(#g)"/>
    <rect width="400" height="400" fill="url(#s)"/>
    <circle cx="200" cy="148" r="64" fill="rgba(255,255,255,0.24)" stroke="rgba(255,255,255,0.55)" stroke-width="4"/>
    <path d="M92 360 C92 268, 308 268, 308 360 Z" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
    <text x="200" y="168" text-anchor="middle" font-family="Prompt, sans-serif" font-size="56" font-weight="800" fill="${accent}">${initials}</text>
    <circle cx="72" cy="76" r="6" fill="rgba(255,255,255,0.65)"/>
    <circle cx="332" cy="96" r="4.5" fill="rgba(255,255,255,0.55)"/>
    <circle cx="318" cy="240" r="5" fill="rgba(255,255,255,0.5)"/>
    <circle cx="62" cy="230" r="4" fill="rgba(255,255,255,0.45)"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_MEMBERS_SEED = [
  { ticketNo: "TEST-001", name: "ทีป์ชลิต ทองจันทร์", nickname: "ผอ.โต๊ด", club: "สงสพัท", c1: "#ec4899", c2: "#6366f1", init: "โต๊ด" },
  { ticketNo: "TEST-002", name: "วิกรานต์ ทั่วยาบัตร", nickname: "อาม", club: "สงสพัท", c1: "#06b6d4", c2: "#2563eb", init: "อาม" },
  { ticketNo: "TEST-003", name: "บัญชุสา เดชาปกรณ์ชัย", nickname: "แอ๊ด", club: "สงสพัท", c1: "#f59e0b", c2: "#ef4444", init: "แอ๊ด" },
  { ticketNo: "TEST-004", name: "พิชัย จงไพรัตน์", nickname: "ฟุก", club: "สงสพัท", c1: "#10b981", c2: "#0d9488", init: "ฟุก" },
  { ticketNo: "TEST-005", name: "วิฑูรย์ ตันติพิมลพันธ์", nickname: "ทอง", club: "สงสพัท", c1: "#8b5cf6", c2: "#d946ef", init: "ทอง" },
  { ticketNo: "TEST-006", name: "อรฉาย แก้วกาธร", nickname: "แอ๋ว", club: "โรตารี่", c1: "#f43f5e", c2: "#fb923c", init: "แอ๋ว" },
  { ticketNo: "TEST-007", name: "พรกมล ยงยศยิ่ง", nickname: "ก้อย", club: "สงสพัท", c1: "#3b82f6", c2: "#8b5cf6", init: "ก้อย" },
  { ticketNo: "TEST-008", name: "ธนากร สมบูรณ์", nickname: "บอล", club: "โรตารี่", c1: "#14b8a6", c2: "#06b6d4", init: "บอล" },
  { ticketNo: "TEST-009", name: "สุนิสา วงศ์สวัสดิ์", nickname: "นุ่น", club: "สงสพัท", c1: "#e11d48", c2: "#9333ea", init: "นุ่น" },
  { ticketNo: "TEST-010", name: "กิตติศักดิ์ แซ่ตั้ง", nickname: "เจ", club: "สงสพัท", c1: "#f97316", c2: "#eab308", init: "เจ" },
  { ticketNo: "TEST-011", name: "ปิยะพร วัฒนา", nickname: "มิ้นท์", club: "โรตารี่", c1: "#22c55e", c2: "#06b6d4", init: "มิ้นท์" },
  { ticketNo: "TEST-012", name: "ณัฐพล ศรีสุวรรณ", nickname: "ต้น", club: "สงสพัท", c1: "#6366f1", c2: "#0ea5e9", init: "ต้น" }
].map((m) => ({
  ticketNo: m.ticketNo,
  name: m.name,
  nickname: m.nickname,
  club: m.club,
  checkedIn: true,
  photoUrl: makeDemoAvatarDataUrl(m.init, m.c1, m.c2)
}));

// Harmonious pastel gradient palettes for name badges (with crisp dark text for high contrast)
const PASTEL_BADGE_THEMES = [
  { bg: "linear-gradient(135deg, #fce7f3 0%, #e0e7ff 100%)", border: "rgba(244, 114, 182, 0.75)", text: "#1e1b4b", sub: "#be185d" },
  { bg: "linear-gradient(135deg, #cffafe 0%, #dbeafe 100%)", border: "rgba(56, 189, 248, 0.75)", text: "#0c4a6e", sub: "#0369a1" },
  { bg: "linear-gradient(135deg, #fef3c7 0%, #fee2e2 100%)", border: "rgba(251, 146, 60, 0.75)", text: "#431407", sub: "#c2410c" },
  { bg: "linear-gradient(135deg, #d1fae5 0%, #ccfbf1 100%)", border: "rgba(52, 211, 153, 0.75)", text: "#064e3b", sub: "#047857" },
  { bg: "linear-gradient(135deg, #ede9fe 0%, #fae8ff 100%)", border: "rgba(192, 132, 252, 0.75)", text: "#2e1065", sub: "#7e22ce" },
  { bg: "linear-gradient(135deg, #ffe4e6 0%, #ffedd5 100%)", border: "rgba(251, 113, 133, 0.75)", text: "#4c0519", sub: "#be123c" },
  { bg: "linear-gradient(135deg, #dbeafe 0%, #ede9fe 100%)", border: "rgba(129, 140, 248, 0.75)", text: "#1e1b4b", sub: "#4338ca" },
  { bg: "linear-gradient(135deg, #ccfbf1 0%, #cffafe 100%)", border: "rgba(45, 212, 191, 0.75)", text: "#134e4a", sub: "#0f766e" }
];

function getPastelBadgeTheme(member, fallbackSeed = 0) {
  const key = member?.ticketNo || member?.name || String(fallbackSeed);
  const seed = hashString(key);
  return PASTEL_BADGE_THEMES[seed % PASTEL_BADGE_THEMES.length];
}

// Format member display label:
// - สงสพัท / SME FAN members -> "FAN <ชื่อเล่น>" (e.g. "FAN ผอ.โต๊ด")
// - Honored guests (โรตารี่ / อื่นๆ) -> "คุณ <ชื่อเล่น>" (e.g. "คุณ แอ๋ว")
function formatMemberDisplayName(member) {
  if (!member) return "";
  const rawNick = (member.nickname || "").trim();
  const rawName = (member.name || "").trim();
  const base = rawNick || rawName;
  if (!base) return "";
  const isFanMember = (member.club || "").includes("สงสพัท");
  if (isFanMember) {
    return base.toUpperCase().startsWith("FAN") ? base : `FAN ${base}`;
  }
  return base.startsWith("คุณ") ? base : `คุณ ${base}`;
}

const DEFAULT_CONFIG = {
  bgImageUrl: "",
  bgOpacity: 75, // default 75% intensity as requested
  photoSize: "auto", // "auto" | "sm" | "md" | "lg"
  overallScalePct: 100, // 60% - 160% live scale control for venue projector
  photoShape: "mixed", // "square" | "circle" | "mixed"
  speed: "medium", // "slow" | "medium" | "fast"
  showCaptions: true,
  showStatsHud: true,
  showEdgeLights: true,
  showSnow: true,
  playChime: true,
  arrivalSoundUrl: DEFAULT_ARRIVAL_YOUTUBE_URL,
  arrivalSpotlightSec: 2, // 0 = off, 1 | 2 | 3 | 5 seconds big center spotlight
  arrivalSpotlightSizePx: 360, // 220px - 560px adjustable big center welcome size
  onlyCheckedIn: true
};

// Magical crystal/bell chime synthesized with Web Audio API (no external audio file needed)
let chimeAudioCtx = null;
function playBellChime(isArrival = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!chimeAudioCtx || chimeAudioCtx.state === "closed") {
      chimeAudioCtx = new AudioCtx();
    }
    if (chimeAudioCtx.state === "suspended") {
      chimeAudioCtx.resume().catch(() => {});
    }
    const ctx = chimeAudioCtx;
    const now = ctx.currentTime;

    // Entry chime: sparkling festive bell chord; Arrival chime: gentle two-note ding-dong
    const notes = isArrival
      ? [
          { freq: 1046.5, start: 0, dur: 0.75, vol: 0.14 },     // C6
          { freq: 1318.51, start: 0.14, dur: 1.05, vol: 0.16 }  // E6
        ]
      : [
          { freq: 783.99, start: 0, dur: 1.1, vol: 0.13 },      // G5
          { freq: 1046.5, start: 0.11, dur: 1.25, vol: 0.16 },  // C6
          { freq: 1318.51, start: 0.22, dur: 1.4, vol: 0.14 },  // E6
          { freq: 1567.98, start: 0.34, dur: 1.75, vol: 0.15 }  // G6
        ];

    notes.forEach(({ freq, start, dur, vol }) => {
      // Fundamental bell tone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.05);

      // Subtle crystalline harmonic overtone
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(freq * 2.0, now + start);
      overGain.gain.setValueAtTime(0.0001, now + start);
      overGain.gain.exponentialRampToValueAtTime(vol * 0.28, now + start + 0.01);
      overGain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur * 0.55);
      overtone.connect(overGain);
      overGain.connect(ctx.destination);
      overtone.start(now + start);
      overtone.stop(now + start + dur * 0.6);
    });
  } catch (e) {
    // Gracefully ignore if browser blocks audio before user gesture
  }
}

const SIZE_CLASSES = {
  sm: { box: "w-28 sm:w-32", img: "w-28 h-28 sm:w-32 sm:h-32", text: "text-[10px]", sub: "text-[9px]" },
  md: { box: "w-36 sm:w-44", img: "w-36 h-36 sm:w-44 sm:h-44", text: "text-xs", sub: "text-[10px]" },
  lg: { box: "w-44 sm:w-56", img: "w-44 h-44 sm:w-56 sm:h-56", text: "text-sm", sub: "text-[11px]" }
};

const SPEED_DURATIONS = {
  slow: [24, 34],
  medium: [16, 25],
  fast: [10, 16]
};

// Deterministic pseudo-random helper so each member gets a stable, well-spread lane
function hashString(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// Compress local fallback image to keep localStorage safe if Cloudinary isn't configured
function compressImageToDataUrl(file, maxWidth = 1920, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function MemberScreensaverWall({
  eventConfig,
  setEventConfig,
  registrations = [],
  checkedInCount = 0,
  totalCount = 0,
  giftCount = 0,
  shirtReceivedCount = 0,
  shirtTotalCount = 0,
  seatingStats = { bookedCount: 0, openCapacity: 0 }
}) {
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const snowCanvasRef = useRef(null);
  const prevPhotoCountRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytContainerIdRef = useRef(`yt-arrival-sound-${Math.random().toString(36).slice(2, 9)}`);
  const ytReadyRef = useRef(false);
  const ytFailedRef = useRef(false);

  // Load persisted config (eventConfig -> localStorage -> defaults)
  const [config, setConfig] = useState(() => {
    try {
      const saved = localStorage.getItem(PHOTO_WALL_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : {};
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        ...(eventConfig?.photoWallConfig || {})
      };
    } catch {
      return {
        ...DEFAULT_CONFIG,
        ...(eventConfig?.photoWallConfig || {})
      };
    }
  });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isControlsOpen, setIsControlsOpen] = useState(true);
  const [isUploadingBg, setIsUploadingBg] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [spotlightMember, setSpotlightMember] = useState(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoExtraCount, setDemoExtraCount] = useState(0);
  const [activeArrival, setActiveArrival] = useState(null); // { member, phase: "in" | "out", exitX, exitY, exitRot, isCircle }
  const seenTicketSetRef = useRef(null);
  const arrivalQueueRef = useRef([]);
  const arrivalTimersRef = useRef([]);
  const isShowingArrivalRef = useRef(false);

  // Persist config changes
  const updateConfig = (patch) => {
    setConfig((prev) => {
      const next = typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
      try {
        localStorage.setItem(PHOTO_WALL_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.warn("Could not save photo wall config to localStorage:", e);
      }
      if (setEventConfig) {
        setEventConfig((prevEvent) => ({
          ...(prevEvent || {}),
          photoWallConfig: next
        }));
      }
      return next;
    });
  };

  // Listen to browser fullscreen changes (handles Esc key)
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      const active = Boolean(fsEl && fsEl === containerRef.current);
      setIsFullscreen(active);
      // Automatically collapse controls drawer when entering fullscreen for a clean stage view
      if (active) setIsControlsOpen(false);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      if (fsEl) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      } else if (containerRef.current) {
        if (containerRef.current.requestFullscreen) await containerRef.current.requestFullscreen();
        else if (containerRef.current.webkitRequestFullscreen) await containerRef.current.webkitRequestFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen error:", err);
    }
  };

  // Upload custom background image
  const handleBackgroundFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError("");
    setIsUploadingBg(true);
    try {
      // Compress background image before uploading to avoid huge 2-5MB PNG bandwidth burn
      let uploadPayload = file;
      try {
        uploadPayload = await compressImageToDataUrl(file, 1600, 0.82);
      } catch {
        uploadPayload = file;
      }
      // Try Cloudinary first, fallback to compressed Data URL
      let uploadedUrl = "";
      try {
        uploadedUrl = await uploadToCloudinary(uploadPayload, {}, "photo_wall_bg");
      } catch {
        uploadedUrl = "";
      }
      if (!uploadedUrl || !uploadedUrl.startsWith("http")) {
        uploadedUrl = typeof uploadPayload === "string" ? uploadPayload : await compressImageToDataUrl(file, 1600, 0.8);
      }
      updateConfig({ bgImageUrl: uploadedUrl });
    } catch (err) {
      console.error("Failed to load background image:", err);
      setUploadError("ไม่สามารถโหลดรูปภาพได้ กรุณาลองไฟล์ JPG/PNG อื่น");
    } finally {
      setIsUploadingBg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Filter member photos to display
  const totalWithPhotoCount = useMemo(
    () => registrations.filter((r) => Boolean(r.photoUrl)).length,
    [registrations]
  );

  const displayedMembers = useMemo(() => {
    if (isDemoMode) {
      const extras = Array.from({ length: demoExtraCount }, (_, idx) => {
        const num = DEMO_MEMBERS_SEED.length + idx + 1;
        const palette = [
          ["#ec4899", "#f59e0b"],
          ["#06b6d4", "#10b981"],
          ["#8b5cf6", "#3b82f6"],
          ["#f43f5e", "#a855f7"]
        ][idx % 4];
        return {
          ticketNo: `TEST-${String(num).padStart(3, "0")}`,
          name: `สมาชิกทดสอบ #${num}`,
          nickname: `ใหม่ ${num}`,
          club: idx % 2 === 0 ? "สงสพัท" : "โรตารี่",
          checkedIn: true,
          photoUrl: makeDemoAvatarDataUrl(`#${num}`, palette[0], palette[1])
        };
      });
      return [...DEMO_MEMBERS_SEED, ...extras];
    }
    return registrations.filter((r) => {
      if (!r.photoUrl) return false;
      if (config.onlyCheckedIn && !r.checkedIn) return false;
      return true;
    });
  }, [registrations, config.onlyCheckedIn, isDemoMode, demoExtraCount]);

  const handleToggleDemoMode = (nextState) => {
    clearArrivalTimers();
    arrivalQueueRef.current = [];
    isShowingArrivalRef.current = false;
    setActiveArrival(null);
    // Reset seen set so switching into/out of demo mode won't pop up all 12 cards at once
    seenTicketSetRef.current = null;
    setIsDemoMode(nextState);
    if (!nextState) setDemoExtraCount(0);
    if (nextState && config.playChime) {
      playBellChime(false);
    }
  };

  // Compute stable floating lanes, timings, and dynamic size variations for each member photo
  const floatItems = useMemo(() => {
    const [minDur, maxDur] = SPEED_DURATIONS[config.speed] || SPEED_DURATIONS.medium;
    const count = displayedMembers.length;
    if (count === 0) return [];

    // Spread cards across 4–82% horizontal space so frames don't clip awkwardly on right edge
    const laneCount = Math.min(Math.max(count, 4), 10);
    const sizeTiers = ["sm", "md", "lg"];

    return displayedMembers.map((member, idx) => {
      const seed = hashString(member.ticketNo || member.name || String(idx));
      const laneIdx = idx % laneCount;
      const baseLeft = 4 + (laneIdx / Math.max(laneCount - 1, 1)) * 78;
      const jitter = ((seed % 11) - 5) * 1.4;
      const leftPct = Math.max(2, Math.min(82, baseLeft + jitter));

      const durRange = maxDur - minDur;
      const duration = minDur + ((seed % 100) / 100) * durRange;

      // Distribute initial negative delays evenly so screen is full immediately upon opening
      const delay = -(((idx / Math.max(count, 1)) * duration) + ((seed % 17) * 0.45));

      const swayX = ((seed % 2 === 0 ? 1 : -1) * (16 + (seed % 26)));
      const tiltStart = ((seed % 7) - 3) * 1.2;
      const tiltMid = -tiltStart * 0.85;
      const tiltEnd = tiltStart * 0.65;
      const borderDelay = -((seed % 60) / 10);

      // Dynamic automatic size tier + organic breathing scale keyframes (multiplied by overallScalePct)
      const isAutoSize = config.photoSize === "auto";
      const tier = isAutoSize ? sizeTiers[seed % sizeTiers.length] : (SIZE_CLASSES[config.photoSize] ? config.photoSize : "md");
      const sizePreset = SIZE_CLASSES[tier];
      const globalMult = Math.max(0.55, Math.min(1.65, Number(config.overallScalePct ?? 100) / 100));

      const scaleStart = (isAutoSize ? (0.68 + ((seed % 30) / 100)) : 0.92) * globalMult;
      const scaleMidA = (isAutoSize ? (seed % 2 === 0 ? 1.18 : 0.78) : 1.02) * globalMult;
      const scaleMidB = (isAutoSize ? (seed % 2 === 0 ? 0.80 : 1.15) : 0.98) * globalMult;
      const scalePeak = (isAutoSize ? (seed % 3 === 0 ? 1.24 : 0.92) : 1.03) * globalMult;
      const scaleEnd = (isAutoSize ? (0.72 + (((seed >> 3) % 28) / 100)) : 0.94) * globalMult;

      // Larger photos slightly higher z-index for natural depth layering
      const zIndex = 10 + (tier === "lg" ? 8 : tier === "md" ? 4 : 0) + (idx % 6);

      // Frame shape: square | circle | mixed
      const isCircle =
        config.photoShape === "circle"
          ? true
          : config.photoShape === "square"
            ? false
            : (seed % 2 === 0);

      const badgeTheme = getPastelBadgeTheme(member, seed);

      return {
        member,
        leftPct,
        duration,
        delay,
        swayX,
        tiltStart,
        tiltMid,
        tiltEnd,
        borderDelay,
        scaleStart,
        scaleMidA,
        scaleMidB,
        scalePeak,
        scaleEnd,
        sizePreset,
        isCircle,
        badgeTheme,
        zIndex
      };
    });
  }, [displayedMembers, config.speed, config.photoSize, config.photoShape, config.overallScalePct]);

  // YouTube IFrame Player API setup for custom arrival sound (default: https://youtu.be/3ZztMvjubZc)
  const arrivalVideoId = useMemo(
    () => extractYouTubeId(config.arrivalSoundUrl || ""),
    [config.arrivalSoundUrl]
  );

  useEffect(() => {
    ytReadyRef.current = false;
    ytFailedRef.current = false;
    if (!arrivalVideoId) return;

    let isCancelled = false;

    const createPlayer = () => {
      if (isCancelled || !window.YT || !window.YT.Player) return;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === "function") {
        try {
          ytPlayerRef.current.destroy();
        } catch (e) {}
      }
      try {
        ytPlayerRef.current = new window.YT.Player(ytContainerIdRef.current, {
          height: "1",
          width: "1",
          videoId: arrivalVideoId,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0
          },
          events: {
            onReady: (ev) => {
              ytReadyRef.current = true;
              try {
                ev.target.setVolume(100);
              } catch (e) {}
            },
            onError: () => {
              ytFailedRef.current = true;
            }
          }
        });
      } catch (e) {
        ytFailedRef.current = true;
      }
    };

    if (window.YT && window.YT.Player) {
      createPlayer();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(tag);
      }
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === "function") prevCallback();
        createPlayer();
      };
    }

    return () => {
      isCancelled = true;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === "function") {
        try {
          ytPlayerRef.current.destroy();
        } catch (e) {}
        ytPlayerRef.current = null;
      }
    };
  }, [arrivalVideoId]);

  const playArrivalSound = () => {
    if (arrivalVideoId && ytPlayerRef.current && ytReadyRef.current && !ytFailedRef.current) {
      try {
        ytPlayerRef.current.unMute();
        ytPlayerRef.current.setVolume(100);
        ytPlayerRef.current.seekTo(0, true);
        ytPlayerRef.current.playVideo();
        return;
      } catch (e) {
        // Fall through to Web Audio chime
      }
    }
    playBellChime(true);
  };

  const clearArrivalTimers = () => {
    arrivalTimersRef.current.forEach((id) => clearTimeout(id));
    arrivalTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearArrivalTimers();
  }, []);

  const showNextArrival = () => {
    if (isShowingArrivalRef.current) return;
    const nextMember = arrivalQueueRef.current.shift();
    if (!nextMember) return;

    const holdSec = Number(config.arrivalSpotlightSec ?? 2);
    if (holdSec <= 0) {
      arrivalQueueRef.current = [];
      return;
    }

    isShowingArrivalRef.current = true;
    const seed = hashString(nextMember.ticketNo || nextMember.name || String(Date.now()));
    const dirOptions = [
      { x: "-38vw", y: "-26vh", rot: -14 },
      { x: "38vw", y: "-26vh", rot: 14 },
      { x: "-42vw", y: "10vh", rot: -18 },
      { x: "42vw", y: "10vh", rot: 18 },
      { x: "-30vw", y: "-36vh", rot: -10 },
      { x: "30vw", y: "-36vh", rot: 10 }
    ];
    const dir = dirOptions[seed % dirOptions.length];
    const isCircle =
      config.photoShape === "circle"
        ? true
        : config.photoShape === "square"
          ? false
          : (seed % 2 === 0);

    setActiveArrival({
      member: nextMember,
      phase: "in",
      exitX: dir.x,
      exitY: dir.y,
      exitRot: `${dir.rot}deg`,
      isCircle
    });

    const holdMs = holdSec * 1000;
    const exitTimer = setTimeout(() => {
      setActiveArrival((prev) => (prev ? { ...prev, phase: "out" } : null));
      const doneTimer = setTimeout(() => {
        setActiveArrival(null);
        isShowingArrivalRef.current = false;
        showNextArrival();
      }, 740);
      arrivalTimersRef.current.push(doneTimer);
    }, holdMs);
    arrivalTimersRef.current.push(exitTimer);
  };

  // Play magical entry bell chime when entering this tab
  useEffect(() => {
    if (config.playChime) {
      playBellChime(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Detect newly arrived members (real check-ins OR demo "+1" button) -> sound + big center pop-in!
  useEffect(() => {
    const keys = displayedMembers.map((m) => m.ticketNo || m.name);

    // First load or mode switch baseline: record existing without spamming popups
    if (seenTicketSetRef.current === null) {
      seenTicketSetRef.current = new Set(keys);
      prevPhotoCountRef.current = displayedMembers.length;
      return;
    }

    const newlyAdded = displayedMembers.filter((m) => {
      const k = m.ticketNo || m.name;
      return !seenTicketSetRef.current.has(k);
    });

    seenTicketSetRef.current = new Set(keys);

    if (newlyAdded.length > 0 && displayedMembers.length >= (prevPhotoCountRef.current || 0)) {
      if (config.playChime) {
        playArrivalSound();
      }
      if (Number(config.arrivalSpotlightSec ?? 2) > 0) {
        newlyAdded.forEach((m) => arrivalQueueRef.current.push(m));
        showNextArrival();
      }
    }

    prevPhotoCountRef.current = displayedMembers.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedMembers, config.playChime, config.arrivalSpotlightSec, config.photoShape]);

  // Smooth 60fps falling snow canvas effect
  useEffect(() => {
    if (!config.showSnow) return;
    const canvas = snowCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    let animId = null;
    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const flakeCount = Math.min(120, Math.max(55, Math.round((width * height) / 14000)));
    const flakes = Array.from({ length: flakeCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 3.6,
      speedY: 0.45 + Math.random() * 1.15,
      driftPhase: Math.random() * Math.PI * 2,
      driftSpeed: 0.008 + Math.random() * 0.018,
      driftAmp: 0.35 + Math.random() * 0.9,
      opacity: 0.38 + Math.random() * 0.57,
      twinkle: i % 5 === 0
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.driftPhase += f.driftSpeed;
        f.x += Math.sin(f.driftPhase) * f.driftAmp;
        f.y += f.speedY;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 8) f.x = -8;
        if (f.x < -8) f.x = width + 8;

        const alpha = f.twinkle
          ? f.opacity * (0.65 + 0.35 * Math.sin(f.driftPhase * 3))
          : f.opacity;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.fill();

        // Soft sparkle halo for larger foreground snowflakes
        if (f.r > 3.2) {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * 2.1, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(224, 242, 254, ${(alpha * 0.22).toFixed(2)})`;
          ctx.fill();
        }
      }
      animId = requestAnimationFrame(render);
    };
    animId = requestAnimationFrame(render);

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(container);
    window.addEventListener("resize", resize);

    return () => {
      if (animId) cancelAnimationFrame(animId);
      if (observer) observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [config.showSnow]);

  const checkInPct = totalCount > 0 ? Math.round((checkedInCount / totalCount) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-slate-950 select-none ${
        isFullscreen ? "h-screen w-screen" : "h-[calc(100vh-128px)] min-h-[580px]"
      }`}
    >
      {/* ========================================================== */}
      {/* 1. BACKGROUND LAYER (Adjustable opacity, default 75%)      */}
      {/* ========================================================== */}
      <div className="absolute inset-0 bg-slate-950" />

      {config.bgImageUrl ? (
        <img
          src={optimizeCloudinaryUrl(config.bgImageUrl, { width: 1600, quality: "auto:good" })}
          alt="ฉากหลัง"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300 pointer-events-none"
          style={{ opacity: Math.max(0.05, Math.min(1, (config.bgOpacity ?? 75) / 100)) }}
        />
      ) : (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            opacity: Math.max(0.15, Math.min(1, (config.bgOpacity ?? 75) / 100)),
            background:
              "radial-gradient(circle at 20% 20%, rgba(236, 72, 153, 0.35) 0%, transparent 45%), " +
              "radial-gradient(circle at 80% 15%, rgba(56, 189, 248, 0.35) 0%, transparent 45%), " +
              "radial-gradient(circle at 50% 85%, rgba(245, 158, 11, 0.28) 0%, transparent 50%), " +
              "linear-gradient(135deg, #020617 0%, #0f172a 45%, #1e1b4b 100%)"
          }}
        />
      )}

      {/* Soft ambient vignette so corners & HUD stay legible */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at center, transparent 42%, rgba(2, 6, 23, 0.42) 100%)"
        }}
      />

      {/* Festive subtle side edge neon light bars (สลับสีซ้าย-ขวา) */}
      {config.showEdgeLights && (
        <>
          <div
            className="absolute top-0 bottom-0 left-0 w-1.5 sm:w-2 pointer-events-none photo-wall-edge-glow z-20"
            style={{
              background:
                "linear-gradient(180deg, #f43f5e, #facc15, #10b981, #06b6d4, #a855f7, #f43f5e)",
              boxShadow: "0 0 24px rgba(168, 85, 247, 0.6)"
            }}
          />
          <div
            className="absolute top-0 bottom-0 right-0 w-1.5 sm:w-2 pointer-events-none photo-wall-edge-glow z-20"
            style={{
              background:
                "linear-gradient(180deg, #06b6d4, #a855f7, #f43f5e, #facc15, #10b981, #06b6d4)",
              boxShadow: "0 0 24px rgba(6, 182, 212, 0.6)",
              animationDelay: "-4s"
            }}
          />
        </>
      )}

      {/* Hidden YouTube Player for custom arrival sound */}
      <div className="fixed -left-[9999px] -top-[9999px] w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none" aria-hidden="true">
        <div id={ytContainerIdRef.current} />
      </div>

      {/* ========================================================== */}
      {/* 2. FLOATING MEMBER PHOTOS LAYER (ALWAYS 100% OPACITY)      */}
      {/* ========================================================== */}
      <div className="absolute inset-0 overflow-hidden z-10">
        {floatItems.map(({ member, leftPct, duration, delay, swayX, tiltStart, tiltMid, tiltEnd, borderDelay, scaleStart, scaleMidA, scaleMidB, scalePeak, scaleEnd, sizePreset, isCircle, badgeTheme, zIndex }) => (
          <div
            key={member.ticketNo || member.name}
            className="photo-wall-floater group cursor-pointer"
            style={{
              left: `${leftPct}%`,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
              zIndex,
              "--sway-x": `${swayX}px`,
              "--tilt-start": `${tiltStart}deg`,
              "--tilt-mid": `${tiltMid}deg`,
              "--tilt-end": `${tiltEnd}deg`,
              "--scale-start": `${scaleStart}`,
              "--scale-mid-a": `${scaleMidA}`,
              "--scale-mid-b": `${scaleMidB}`,
              "--scale-peak": `${scalePeak}`,
              "--scale-end": `${scaleEnd}`
            }}
            onClick={() => setSpotlightMember({ ...member, isCircle, badgeTheme })}
            title={`คลิกเพื่อดูรูป ${member.name || ""} ${member.nickname ? `(${member.nickname})` : ""}`}
          >
            {isCircle ? (
              <div className="flex flex-col items-center transition-transform duration-300 group-hover:scale-110">
                <div
                  className={`photo-wall-rgb-frame p-[4px] sm:p-[4.5px] rounded-full ${sizePreset.box}`}
                  style={{ animationDelay: `${borderDelay}s` }}
                >
                  <div className="rounded-full overflow-hidden bg-slate-950 aspect-square">
                    <img
                      src={optimizeCloudinaryUrl(member.photoUrl, { width: 320, crop: "limit", quality: "auto:eco" })}
                      alt={member.name || "สมาชิก"}
                      className="w-full h-full object-cover opacity-100 block"
                      loading="eager"
                      decoding="async"
                      draggable={false}
                    />
                  </div>
                </div>
                {config.showCaptions && (
                  <div
                    className="mt-1.5 px-3 py-0.5 rounded-full shadow-lg text-center max-w-[168px] border"
                    style={{
                      background: badgeTheme.bg,
                      borderColor: badgeTheme.border,
                      boxShadow: "0 4px 14px rgba(0, 0, 0, 0.25)"
                    }}
                  >
                    <div
                      className={`font-extrabold truncate leading-tight ${sizePreset.text}`}
                      style={{ color: badgeTheme.text }}
                    >
                      {formatMemberDisplayName(member)}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Colorful cycling glowing square/card border frame */
              <div
                className={`photo-wall-rgb-frame p-[3.5px] sm:p-[4px] rounded-2xl transition-transform duration-300 group-hover:scale-110 ${sizePreset.box}`}
                style={{ animationDelay: `${borderDelay}s` }}
              >
                <div className="rounded-[12px] overflow-hidden bg-slate-950 flex flex-col">
                  <img
                    src={optimizeCloudinaryUrl(member.photoUrl, { width: 320, crop: "limit", quality: "auto:eco" })}
                    alt={member.name || "สมาชิก"}
                    className={`${sizePreset.img} object-cover opacity-100 block`}
                    loading="eager"
                    decoding="async"
                    draggable={false}
                  />
                  {config.showCaptions && (
                    <div
                      className="px-2 py-1.5 text-center border-t"
                      style={{
                        background: badgeTheme.bg,
                        borderColor: badgeTheme.border
                      }}
                    >
                      <div
                        className={`font-extrabold truncate leading-tight ${sizePreset.text}`}
                        style={{ color: badgeTheme.text }}
                      >
                        {formatMemberDisplayName(member)}
                      </div>
                      <div
                        className={`font-mono font-bold truncate leading-tight ${sizePreset.sub}`}
                        style={{ color: badgeTheme.sub }}
                      >
                        {member.ticketNo || ""}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Magical Falling Snow Overlay */}
      {config.showSnow && (
        <canvas
          ref={snowCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
        />
      )}

      {/* ========================================================== */}
      {/* 3. TOP-LEFT TITLE BADGE (Event Name)                       */}
      {/* ========================================================== */}
      <div className="absolute top-3 left-3 sm:top-5 sm:left-5 z-30 pointer-events-none">
        <div className="bg-slate-950/65 backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-xl flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-fuchsia-500 via-amber-400 to-cyan-400 p-[2px] shrink-0">
            <div className="w-full h-full rounded-[10px] bg-slate-950 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-white tracking-tight truncate max-w-[180px] sm:max-w-[260px] flex items-center space-x-1.5">
              <span className="truncate">{eventConfig?.eventTitle || "งานสังสรรค์ปีใหม่ SME FAN 2026"}</span>
              {isDemoMode && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[9px] font-black shrink-0">
                  DEMO
                </span>
              )}
            </div>
            <div className="text-[10px] sm:text-[11px] text-emerald-300 font-semibold flex items-center space-x-1.5">
              <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isDemoMode ? "bg-amber-400" : "bg-emerald-400"}`} />
              <span>{isDemoMode ? `โหมดทดสอบ • แสดง ${floatItems.length} รูป` : `ภาพสมาชิกเข้างาน • แสดง ${floatItems.length} รูป`}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================== */}
      {/* 4. TOP-RIGHT LIVE SUMMARY HUD ("สรุปด้านมุมขวา")            */}
      {/* ========================================================== */}
      {config.showStatsHud && (
        <div className="absolute top-3 right-3 sm:top-5 sm:right-5 z-30 pointer-events-none">
          <div className="bg-slate-950/70 backdrop-blur-xl border border-white/15 rounded-2xl p-3 sm:p-4 shadow-2xl min-w-[175px] sm:min-w-[225px] space-y-2.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="text-[10px] sm:text-[11px] font-extrabold text-amber-300 tracking-wide uppercase">
                สรุปสดหน้างาน
              </span>
              <span className="text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded-md border border-emerald-500/30">
                {checkInPct}%
              </span>
            </div>

            {/* Checked-in */}
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="flex items-center space-x-1.5 text-slate-300">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
                <span>เข้างาน</span>
              </span>
              <span className="font-mono font-black text-emerald-300">
                {checkedInCount}
                <span className="text-slate-400 font-semibold text-[11px]">/{totalCount}</span>
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden -mt-1">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, checkInPct))}%` }}
              />
            </div>

            {/* Gifts */}
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="flex items-center space-x-1.5 text-slate-300">
                <Gift className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
                <span>ของขวัญ</span>
              </span>
              <span className="font-mono font-black text-amber-300">
                {giftCount} <span className="text-[10px] text-amber-200/80 font-normal">ชิ้น</span>
              </span>
            </div>

            {/* Seats */}
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="flex items-center space-x-1.5 text-slate-300">
                <Armchair className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
                <span>ที่นั่ง/โต๊ะ</span>
              </span>
              <span className="font-mono font-black text-sky-300">
                {seatingStats.bookedCount}
                <span className="text-slate-400 font-semibold text-[11px]">/{seatingStats.openCapacity}</span>
              </span>
            </div>

            {/* Shirts */}
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="flex items-center space-x-1.5 text-slate-300">
                <Shirt className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-400" />
                <span>รับเสื้อ</span>
              </span>
              <span className="font-mono font-black text-teal-300">
                {shirtReceivedCount}
                <span className="text-slate-400 font-semibold text-[11px]">/{shirtTotalCount}</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* 5. BOTTOM-LEFT CONTROLS & FULLSCREEN TOOLBAR               */}
      {/* ========================================================== */}
      <div className="absolute bottom-3 left-3 sm:bottom-5 sm:left-5 z-30 flex flex-col items-start space-y-2 max-w-[calc(100vw-24px)]">
        {/* Expanded Settings Panel */}
        {isControlsOpen && (
          <div className="w-full sm:w-80 bg-slate-950/85 backdrop-blur-xl border border-white/15 rounded-2xl p-3.5 sm:p-4 shadow-2xl space-y-3 text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center space-x-2">
                <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                <span className="text-xs sm:text-sm font-black">ตั้งค่าหน้าภาพสมาชิก</span>
              </div>
              <button
                type="button"
                onClick={() => setIsControlsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="ซ่อนแถบตั้งค่า"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Background Upload */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 flex items-center space-x-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-fuchsia-400" />
                <span>รูปฉากหลัง (เต็มจอ)</span>
              </label>
              <div className="flex items-center space-x-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleBackgroundFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingBg}
                  className="flex-1 flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md transition-all disabled:opacity-60 cursor-pointer"
                >
                  {isUploadingBg ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>กำลังอัปโหลด...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>{config.bgImageUrl ? "เปลี่ยนรูปฉากหลัง" : "อัปโหลดรูปฉากหลัง"}</span>
                    </>
                  )}
                </button>
                {config.bgImageUrl && (
                  <button
                    type="button"
                    onClick={() => updateConfig({ bgImageUrl: "" })}
                    className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/10 text-slate-200 hover:text-rose-200 text-xs font-bold transition-all cursor-pointer"
                    title="กลับไปใช้ฉากหลังเริ่มต้น"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {uploadError && (
                <p className="text-[11px] text-rose-300">{uploadError}</p>
              )}
            </div>

            {/* Background Opacity Slider (ภาพคนยังเข้ม 100% เสมอ) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-300">ความเข้มฉากหลัง (ภาพคน 100%)</span>
                <span className="font-mono font-black text-amber-300">{config.bgOpacity}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={config.bgOpacity}
                onChange={(e) => updateConfig({ bgOpacity: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            {/* Photo Shape, Size & Speed */}
            <div className="space-y-2">
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-300">ทรงกรอบรูป</span>
                <div className="flex rounded-xl bg-white/5 p-0.5 border border-white/10 gap-0.5">
                  {[
                    { id: "square", label: "สี่เหลี่ยม", Icon: Square },
                    { id: "circle", label: "วงกลม", Icon: Circle },
                    { id: "mixed", label: "คละกัน", Icon: Shapes }
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateConfig({ photoShape: id })}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 ${
                        config.photoShape === id
                          ? "bg-fuchsia-500 text-white shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-300">ขนาดรูป</span>
                <div className="flex rounded-xl bg-white/5 p-0.5 border border-white/10">
                  {[
                    { id: "auto", label: "อัตโนมัติ" },
                    { id: "sm", label: "เล็ก" },
                    { id: "md", label: "กลาง" },
                    { id: "lg", label: "ใหญ่" }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateConfig({ photoSize: opt.id })}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        config.photoSize === opt.id
                          ? "bg-cyan-500 text-slate-950 shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Overall Floating Size Scale Slider */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-300">ปรับขนาดภาพรวม</span>
                  <span className="font-mono font-black text-cyan-300">{config.overallScalePct ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={160}
                  step={5}
                  value={config.overallScalePct ?? 100}
                  onChange={(e) => updateConfig({ overallScalePct: Number(e.target.value) })}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-300">ความเร็วลอย</span>
                <div className="flex rounded-xl bg-white/5 p-0.5 border border-white/10">
                  {[
                    { id: "slow", label: "ช้า" },
                    { id: "medium", label: "ปกติ" },
                    { id: "fast", label: "เร็ว" }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateConfig({ speed: opt.id })}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        config.speed === opt.id
                          ? "bg-emerald-500 text-slate-950 shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Arrival Center Spotlight Duration */}
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-300">โชว์คนใหม่กลางจอ (วินาที)</span>
                <div className="flex rounded-xl bg-white/5 p-0.5 border border-white/10">
                  {[
                    { id: 0, label: "ปิด" },
                    { id: 1, label: "1 วิ" },
                    { id: 2, label: "2 วิ" },
                    { id: 3, label: "3 วิ" },
                    { id: 5, label: "5 วิ" }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateConfig({ arrivalSpotlightSec: opt.id })}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        Number(config.arrivalSpotlightSec ?? 2) === opt.id
                          ? "bg-amber-400 text-slate-950 shadow-sm"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Arrival Center Spotlight Size Slider */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-300">ขนาดรูปคนใหม่กลางจอ</span>
                  <span className="font-mono font-black text-amber-300">{config.arrivalSpotlightSizePx ?? 360} px</span>
                </div>
                <input
                  type="range"
                  min={220}
                  max={560}
                  step={20}
                  value={config.arrivalSpotlightSizePx ?? 360}
                  onChange={(e) => updateConfig({ arrivalSpotlightSizePx: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Arrival Sound YouTube URL */}
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 flex items-center space-x-1">
                    <Music className="w-3 h-3 text-amber-400" />
                    <span>เสียงเมื่อคนเข้างาน (YouTube)</span>
                  </span>
                  <button
                    type="button"
                    onClick={playArrivalSound}
                    className="text-[10px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                  >
                    ลองฟัง
                  </button>
                </div>
                <input
                  type="text"
                  value={config.arrivalSoundUrl || ""}
                  onChange={(e) => updateConfig({ arrivalSoundUrl: e.target.value })}
                  placeholder="https://youtu.be/..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {/* Toggles */}
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold pt-0.5">
              <button
                type="button"
                onClick={() => updateConfig({ showSnow: !config.showSnow })}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.showSnow
                    ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                <Snowflake className="w-3.5 h-3.5" />
                <span>{config.showSnow ? "หิมะตก: เปิด" : "หิมะตก: ปิด"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !config.playChime;
                  updateConfig({ playChime: next });
                  if (next) playBellChime(false);
                }}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.playChime
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                {config.playChime ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                <span>{config.playChime ? "เสียงกริ่ง: เปิด" : "เสียงกริ่ง: ปิด"}</span>
              </button>

              <button
                type="button"
                onClick={() => updateConfig({ onlyCheckedIn: !config.onlyCheckedIn })}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.onlyCheckedIn
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{config.onlyCheckedIn ? "เฉพาะเข้างาน" : "ทุกคนที่มีรูป"}</span>
              </button>

              <button
                type="button"
                onClick={() => updateConfig({ showCaptions: !config.showCaptions })}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.showCaptions
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                {config.showCaptions ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>ชื่อบนกรอบรูป</span>
              </button>

              <button
                type="button"
                onClick={() => updateConfig({ showStatsHud: !config.showStatsHud })}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.showStatsHud
                    ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>สรุปมุมขวา</span>
              </button>

              <button
                type="button"
                onClick={() => updateConfig({ showEdgeLights: !config.showEdgeLights })}
                className={`flex items-center justify-center space-x-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  config.showEdgeLights
                    ? "bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200"
                    : "bg-white/5 border-white/10 text-slate-300"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>ขอบไฟสลับสี</span>
              </button>
            </div>
          </div>
        )}

        {/* Compact Action Pill Row (Always accessible) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsControlsOpen((prev) => !prev)}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-950/75 hover:bg-slate-900 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-xl transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isControlsOpen ? "ซ่อนตั้งค่า" : "ตั้งค่าฉากหลัง"}</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleDemoMode(!isDemoMode)}
            className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-black shadow-xl transition-all cursor-pointer border ${
              isDemoMode
                ? "bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300 shadow-amber-500/30"
                : "bg-fuchsia-600/90 hover:bg-fuchsia-500 text-white border-fuchsia-300/40 shadow-fuchsia-500/25"
            }`}
            title="เปิด/ปิดโหมดทดสอบภาพสมาชิกจำลอง (ไม่กระทบข้อมูลจริง)"
          >
            {isDemoMode ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>ปิดโหมดทดสอบ</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>โหมดทดสอบ</span>
              </>
            )}
          </button>

          {isDemoMode && (
            <button
              type="button"
              onClick={() => setDemoExtraCount((c) => c + 1)}
              className="flex items-center space-x-1 px-3 py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-bold border border-indigo-300/40 shadow-xl transition-all cursor-pointer"
              title="จำลองสมาชิกใหม่เข้างาน +1 คน (พร้อมเสียงกริ่งเตือน)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>จำลอง +1 คน</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 text-xs font-black shadow-xl shadow-cyan-500/25 transition-all cursor-pointer"
            title={isFullscreen ? "ออกจากโหมดเต็มจอ" : "ขยายเต็มหน้าจอ"}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>ออกจากเต็มจอ</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>ขยายเต็มจอ</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ========================================================== */}
      {/* 5.5 BIG CENTER WELCOME POP-IN FOR NEW ARRIVALS             */}
      {/* ========================================================== */}
      {activeArrival && (() => {
        const arrivalBadge = getPastelBadgeTheme(activeArrival.member);
        const arrivalSize = Math.max(220, Math.min(560, Number(config.arrivalSpotlightSizePx ?? 360)));
        return (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none p-4"
            style={{
              "--exit-x": activeArrival.exitX,
              "--exit-y": activeArrival.exitY,
              "--exit-rot": activeArrival.exitRot
            }}
          >
            <div
              className={
                activeArrival.phase === "out"
                  ? "photo-wall-arrival-exit"
                  : "photo-wall-arrival-enter"
              }
            >
              <div className="flex flex-col items-center">
                <div className="mb-3 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-cyan-400 text-slate-950 text-xs sm:text-sm font-black shadow-2xl tracking-wide flex items-center space-x-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>ยินดีต้อนรับเข้างาน!</span>
                </div>

                {activeArrival.isCircle ? (
                  <div
                    className="photo-wall-rgb-frame p-[7px] rounded-full shadow-2xl"
                    style={{ width: `${arrivalSize}px`, height: `${arrivalSize}px`, maxWidth: "78vw", maxHeight: "78vw" }}
                  >
                    <img
                      src={optimizeCloudinaryUrl(activeArrival.member.photoUrl, { width: 640, crop: "limit", quality: "auto:good" })}
                      alt={activeArrival.member.name || "สมาชิกใหม่"}
                      className="w-full h-full rounded-full object-cover opacity-100 bg-slate-950"
                    />
                  </div>
                ) : (
                  <div
                    className="photo-wall-rgb-frame p-[7px] rounded-3xl shadow-2xl"
                    style={{ width: `${arrivalSize}px`, maxWidth: "78vw" }}
                  >
                    <div className="rounded-[20px] overflow-hidden bg-slate-950 aspect-square">
                      <img
                        src={optimizeCloudinaryUrl(activeArrival.member.photoUrl, { width: 640, crop: "limit", quality: "auto:good" })}
                        alt={activeArrival.member.name || "สมาชิกใหม่"}
                        className="w-full h-full object-cover opacity-100 block"
                      />
                    </div>
                  </div>
                )}

                <div
                  className="mt-3 px-6 py-2.5 rounded-2xl border-2 shadow-2xl text-center"
                  style={{
                    background: arrivalBadge.bg,
                    borderColor: arrivalBadge.border,
                    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)"
                  }}
                >
                  <div
                    className="text-lg sm:text-2xl font-black leading-tight"
                    style={{ color: arrivalBadge.text }}
                  >
                    {formatMemberDisplayName(activeArrival.member)}
                  </div>
                  {activeArrival.member.name && activeArrival.member.nickname && (
                    <div
                      className="text-xs sm:text-sm font-bold opacity-80 leading-tight mt-0.5"
                      style={{ color: arrivalBadge.text }}
                    >
                      {activeArrival.member.name}
                    </div>
                  )}
                  <div className="mt-1 flex items-center justify-center space-x-2 text-xs">
                    <span
                      className="font-mono font-extrabold px-2.5 py-0.5 rounded-md bg-white/70 border"
                      style={{ color: arrivalBadge.sub, borderColor: arrivalBadge.border }}
                    >
                      {activeArrival.member.ticketNo}
                    </span>
                    {activeArrival.member.club && (
                      <span className="font-bold" style={{ color: arrivalBadge.text }}>
                        {activeArrival.member.club}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================== */}
      {/* 6. SPOTLIGHT MODAL WHEN CLICKING A FLOATING PHOTO          */}
      {/* ========================================================== */}
      {spotlightMember && (() => {
        const sBadge = spotlightMember.badgeTheme || getPastelBadgeTheme(spotlightMember);
        return (
          <div
            className="absolute inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setSpotlightMember(null)}
          >
            {spotlightMember.isCircle ? (
              <div className="flex flex-col items-center space-y-3" onClick={(e) => e.stopPropagation()}>
                <div className="relative photo-wall-rgb-frame p-[6px] rounded-full w-72 h-72 sm:w-80 sm:h-80 shadow-2xl">
                  <img
                    src={optimizeCloudinaryUrl(spotlightMember.photoUrl, { width: 640, crop: "limit", quality: "auto:good" })}
                    alt={spotlightMember.name || "สมาชิก"}
                    className="w-full h-full rounded-full object-cover opacity-100 bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => setSpotlightMember(null)}
                    className="absolute top-2 right-2 p-2 rounded-full bg-slate-950/80 hover:bg-slate-900 text-white border border-white/25 cursor-pointer"
                    title="ปิด"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div
                  className="border-2 rounded-2xl px-5 py-3 text-center space-y-1 shadow-xl"
                  style={{ background: sBadge.bg, borderColor: sBadge.border }}
                >
                  <div className="text-lg font-black" style={{ color: sBadge.text }}>
                    {formatMemberDisplayName(spotlightMember)}
                  </div>
                  {spotlightMember.name && spotlightMember.nickname && (
                    <div className="text-xs font-bold opacity-80" style={{ color: sBadge.text }}>
                      {spotlightMember.name}
                    </div>
                  )}
                  <div className="flex items-center justify-center space-x-2 text-xs">
                    <span
                      className="font-mono font-extrabold px-2 py-0.5 rounded-md bg-white/70 border"
                      style={{ color: sBadge.sub, borderColor: sBadge.border }}
                    >
                      {spotlightMember.ticketNo}
                    </span>
                    {spotlightMember.club && (
                      <span className="font-bold" style={{ color: sBadge.text }}>{spotlightMember.club}</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="photo-wall-rgb-frame p-[5px] rounded-3xl max-w-sm w-full shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="bg-slate-950 rounded-[19px] overflow-hidden">
                  <div className="relative">
                    <img
                      src={optimizeCloudinaryUrl(spotlightMember.photoUrl, { width: 640, crop: "limit", quality: "auto:good" })}
                      alt={spotlightMember.name || "สมาชิก"}
                      className="w-full aspect-square object-cover opacity-100"
                    />
                    <button
                      type="button"
                      onClick={() => setSpotlightMember(null)}
                      className="absolute top-3 right-3 p-2 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white border border-white/20 cursor-pointer"
                      title="ปิด"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    className="p-4 text-center space-y-1 border-t"
                    style={{ background: sBadge.bg, borderColor: sBadge.border }}
                  >
                    <div className="text-lg font-black" style={{ color: sBadge.text }}>
                      {spotlightMember.name}
                      {spotlightMember.nickname ? ` (${spotlightMember.nickname})` : ""}
                    </div>
                    <div className="flex items-center justify-center space-x-2 text-xs">
                      <span
                        className="font-mono font-extrabold px-2 py-0.5 rounded-md bg-white/70 border"
                        style={{ color: sBadge.sub, borderColor: sBadge.border }}
                      >
                        {spotlightMember.ticketNo}
                      </span>
                      {spotlightMember.club && (
                        <span className="font-bold" style={{ color: sBadge.text }}>{spotlightMember.club}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
