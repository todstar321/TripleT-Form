import { optimizeCloudinaryUrl } from "../utils/cloudinary";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import confetti from "canvas-confetti";
import {
  X,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Lock,
  Unlock,
  RotateCcw,
  FastForward,
  Sparkles,
  Palette,
  Crown,
  Users,
  User,
  Zap,
  FlaskConical,
  ArrowRight,
  CheckCircle2,
  Clock
} from "lucide-react";
import { bgAudio } from "../utils/backgroundAudio";
import { luckyDrawAudio, CONTEST_REVEAL_AUDIO_CONFIG } from "../utils/luckyDrawAudio";

const getInitials = (name = "") => {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name).slice(0, 2).toUpperCase() || "?";
};

const getBalloonSize = (count) => {
  if (count <= 1) return 180;
  if (count <= 2) return 155;
  if (count <= 4) return 132;
  if (count <= 6) return 116;
  if (count <= 10) return 100;
  if (count <= 16) return 86;
  if (count <= 24) return 74;
  if (count <= 36) return 64;
  if (count <= 52) return 56;
  return 48;
};

const buildDemoTeams = (people) => {
  const names = [
    "ทีมแสงจันทร์",
    "ทีมไฟสีทอง",
    "ทีมซุปตาร์ 2026",
    "ทีมดรีมทีม",
    "ทีมเปลวเพลิง",
    "ทีมดาวเหนือ"
  ];
  const count = Math.min(names.length, Math.max(2, Math.floor(people.length / 4)));
  const chunk = Math.max(1, Math.floor(people.length / count));
  return names.slice(0, count).map((name, idx) => {
    const members = people.slice(idx * chunk, (idx + 1) * chunk);
    return {
      id: `demo_team_${idx + 1}`,
      name,
      members,
      photoUrl: members.find((m) => m.photoUrl)?.photoUrl || null,
      beautyTotal: 0,
      creativityTotal: 0,
      overallTotal: 0,
      isDemo: true
    };
  });
};

const formatMmSs = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
};

const ContestRevealStage = ({
  isOpen,
  onClose,
  registrations = [],
  checkedInList = [],
  contestTeams = [],
  allJudgeVotes = [],
  individualLeaderboard = [],
  teamLeaderboard = [],
  initialCategory = "individual",
  soundEnabled = true,
  onToggleSound
}) => {
  const containerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Stage mode
  const [category, setCategory] = useState(initialCategory); // "individual" | "team"
  const [stagePhase, setStagePhase] = useState("voting"); // "voting" | "closed" | "revealing" | "revealed"
  const [isDemoMode, setIsDemoMode] = useState(false);

  // Demo simulation state (never touches real DB / localStorage)
  const [demoVotedRecords, setDemoVotedRecords] = useState([]); // [{ ticketNo, name, nickname, photoUrl, club, votedAt, order }]
  const [demoVotedCandidateIds, setDemoVotedCandidateIds] = useState([]); // candidate ids that got at least 1 vote
  const [demoAutoRunning, setDemoAutoRunning] = useState(false);
  const [demoWinnerOverride, setDemoWinnerOverride] = useState({ individual: null, team: null });
  const demoTimerRef = useRef(null);

  // Reveal animation state
  const [elapsedSec, setElapsedSec] = useState(0);
  const [countdownNum, setCountdownNum] = useState(null);
  const [spinCandidate, setSpinCandidate] = useState(null);
  const [revealAudioError, setRevealAudioError] = useState(false);
  const revealStartMsRef = useRef(null);
  const elapsedOffsetRef = useRef(0);
  const revealRafRef = useRef(null);
  const spinTimeoutRef = useRef(null);

  // Eligible voters = checked-in attendees ONLY (fallback to all registrations if 0 checked in)
  const usingFallbackVoters = checkedInList.length === 0 && registrations.length > 0;
  const eligibleVoters = useMemo(
    () => (checkedInList.length > 0 ? checkedInList : registrations),
    [checkedInList, registrations]
  );

  // Candidates pool for current category
  const demoTeamsList = useMemo(
    () => buildDemoTeams(eligibleVoters.length > 0 ? eligibleVoters : registrations),
    [eligibleVoters, registrations]
  );

  const candidates = useMemo(() => {
    if (category === "individual") {
      return eligibleVoters.map((p) => ({
        id: p.ticketNo,
        ticketNo: p.ticketNo,
        name: p.name,
        nickname: p.nickname || "",
        club: p.club || "",
        photoUrl: p.photoUrl || null
      }));
    }
    const sourceTeams = contestTeams.length > 0 ? contestTeams : isDemoMode ? demoTeamsList : [];
    return sourceTeams.map((t) => ({
      id: t.id,
      name: t.name,
      club: `${t.members?.length || 0} สมาชิก`,
      photoUrl: t.photoUrl || t.members?.find((m) => m.photoUrl)?.photoUrl || null,
      members: t.members || []
    }));
  }, [category, eligibleVoters, contestTeams, isDemoMode, demoTeamsList]);

  // Real voted candidate IDs (from actual judge votes)
  const realVotedCandidateIds = useMemo(() => {
    const idSet = new Set();
    allJudgeVotes.forEach((vote) => {
      const cat = category === "individual" ? vote.scores?.individual : vote.scores?.team;
      if (!cat) return;
      Object.entries(cat.beauty || {}).forEach(([id, val]) => {
        if (Number(val) > 0) idSet.add(id);
      });
      Object.entries(cat.creativity || {}).forEach(([id, val]) => {
        if (Number(val) > 0) idSet.add(id);
      });
    });
    return Array.from(idSet);
  }, [allJudgeVotes, category]);

  // Real voter records (matched against eligibleVoters when judgeName matches or listed)
  const realVotedRecords = useMemo(() => {
    const seen = new Set();
    const records = [];
    allJudgeVotes.forEach((vote, idx) => {
      const key = vote.judgeId || vote.judgeName || `vote_${idx}`;
      if (seen.has(key)) return;
      seen.add(key);
      const matched = eligibleVoters.find(
        (v) =>
          v.name === vote.judgeName ||
          (vote.judgeName && v.nickname && vote.judgeName.includes(v.nickname))
      );
      records.push({
        ticketNo: matched?.ticketNo || `J-${String(idx + 1).padStart(2, "0")}`,
        name: matched?.name || vote.judgeName || `ผู้โหวต #${idx + 1}`,
        nickname: matched?.nickname || "",
        photoUrl: matched?.photoUrl || null,
        club: matched?.club || "กรรมการ",
        votedAt: vote.updatedAt
          ? new Date(vote.updatedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) + " น."
          : "โหวตแล้ว",
        order: idx + 1
      });
    });
    return records;
  }, [allJudgeVotes, eligibleVoters]);

  // Active voted records & voted candidates depending on demo mode
  const activeVotedRecords = isDemoMode ? demoVotedRecords : realVotedRecords;
  const votedKeySet = useMemo(
    () => new Set(activeVotedRecords.map((r) => r.ticketNo)),
    [activeVotedRecords]
  );

  const pendingVoters = useMemo(
    () => eligibleVoters.filter((v) => !votedKeySet.has(v.ticketNo)),
    [eligibleVoters, votedKeySet]
  );

  const totalEligible = Math.max(1, eligibleVoters.length);
  const votedCount = isDemoMode
    ? demoVotedRecords.length
    : Math.min(eligibleVoters.length, realVotedRecords.length);
  const votedPct = eligibleVoters.length > 0 ? Math.min(100, Math.round((votedCount / totalEligible) * 100)) : 0;
  const pendingPct = Math.max(0, 100 - votedPct);
  const isOverHalf = votedPct > 50;

  // Balloons shown on the left (candidates who received at least 1 vote)
  const balloonCandidates = useMemo(() => {
    const ids = new Set(isDemoMode ? demoVotedCandidateIds : realVotedCandidateIds);
    return candidates.filter((c) => ids.has(c.id));
  }, [candidates, isDemoMode, demoVotedCandidateIds, realVotedCandidateIds]);

  const balloonSize = getBalloonSize(balloonCandidates.length);

  // Determine winners for both award types (beauty & creativity)
  const awardWinners = useMemo(() => {
    if (isDemoMode) {
      const pool = candidates;
      if (pool.length === 0) return { beauty: null, creativity: null, isSameWinner: false };
      const saved = demoWinnerOverride[category];
      if (saved && pool.some((c) => c.id === saved.beauty?.id) && pool.some((c) => c.id === saved.creativity?.id)) {
        return {
          beauty: saved.beauty,
          creativity: saved.creativity,
          isSameWinner: saved.beauty.id === saved.creativity.id
        };
      }
      const b = pool[0];
      const c = pool.length > 1 ? pool[1] : pool[0];
      return {
        beauty: { ...b, score: 25 },
        creativity: { ...c, score: 24 },
        isSameWinner: b.id === c.id
      };
    }

    const board = category === "individual" ? individualLeaderboard : teamLeaderboard;
    const beautyWinner = [...board].sort((a, b) => b.beautyTotal - a.beautyTotal || b.overallTotal - a.overallTotal)[0] || null;
    const creativityWinner = [...board].sort((a, b) => b.creativityTotal - a.creativityTotal || b.overallTotal - a.overallTotal)[0] || null;
    return {
      beauty: beautyWinner && beautyWinner.beautyTotal > 0 ? { ...beautyWinner, score: beautyWinner.beautyTotal } : null,
      creativity: creativityWinner && creativityWinner.creativityTotal > 0 ? { ...creativityWinner, score: creativityWinner.creativityTotal } : null,
      isSameWinner: Boolean(beautyWinner && creativityWinner && beautyWinner.id === creativityWinner.id)
    };
  }, [isDemoMode, category, candidates, demoWinnerOverride, individualLeaderboard, teamLeaderboard]);

  // Stop all timers & reveal audio cleanly
  const stopRevealSequence = useCallback(() => {
    if (revealRafRef.current) {
      cancelAnimationFrame(revealRafRef.current);
      revealRafRef.current = null;
    }
    if (spinTimeoutRef.current) {
      clearTimeout(spinTimeoutRef.current);
      spinTimeoutRef.current = null;
    }
    revealStartMsRef.current = null;
    elapsedOffsetRef.current = 0;
    luckyDrawAudio.stop();
    bgAudio.unduck();
  }, []);

  const stopDemoAuto = useCallback(() => {
    if (demoTimerRef.current) {
      clearInterval(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    setDemoAutoRunning(false);
  }, []);

  // Init / reset on open
  useEffect(() => {
    if (isOpen) {
      setCategory(initialCategory);
      setStagePhase("voting");
      setElapsedSec(0);
      setCountdownNum(null);
      setRevealAudioError(false);
      // Auto-suggest demo mode if no real votes exist yet
      if (allJudgeVotes.length === 0) {
        setIsDemoMode(true);
      }
      luckyDrawAudio.warmup();
    } else {
      stopDemoAuto();
      stopRevealSequence();
    }
  }, [isOpen, initialCategory, allJudgeVotes.length, stopDemoAuto, stopRevealSequence]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopDemoAuto();
      stopRevealSequence();
    };
  }, [stopDemoAuto, stopRevealSequence]);

  // Listen to browser fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser rejects fullscreen
    }
  };

  // Add N simulated votes immediately
  const addSimulatedVotes = useCallback(
    (count = 1) => {
      setDemoVotedRecords((prev) => {
        const used = new Set(prev.map((r) => r.ticketNo));
        const available = eligibleVoters.filter((v) => !used.has(v.ticketNo));
        if (available.length === 0) return prev;
        const next = [...prev];
        for (let i = 0; i < Math.min(count, available.length); i++) {
          const pickIdx = Math.floor(Math.random() * available.length);
          const picked = available.splice(pickIdx, 1)[0];
          next.push({
            ticketNo: picked.ticketNo,
            name: picked.name,
            nickname: picked.nickname || "",
            photoUrl: picked.photoUrl || null,
            club: picked.club || "",
            votedAt: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) + " น.",
            order: next.length + 1
          });
        }
        return next;
      });

      setDemoVotedCandidateIds((prev) => {
        if (candidates.length === 0) return prev;
        const next = new Set(prev);
        for (let i = 0; i < count; i++) {
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          if (pick) next.add(pick.id);
        }
        return Array.from(next);
      });
    },
    [eligibleVoters, candidates]
  );

  // Auto-run demo voting timer
  useEffect(() => {
    if (!demoAutoRunning) return;
    if (pendingVoters.length === 0) {
      stopDemoAuto();
      return;
    }
    demoTimerRef.current = setInterval(() => {
      addSimulatedVotes(1);
    }, 900);
    return () => {
      if (demoTimerRef.current) {
        clearInterval(demoTimerRef.current);
        demoTimerRef.current = null;
      }
    };
  }, [demoAutoRunning, pendingVoters.length, addSimulatedVotes, stopDemoAuto]);

  const handleResetDemo = () => {
    stopDemoAuto();
    stopRevealSequence();
    setDemoVotedRecords([]);
    setDemoVotedCandidateIds([]);
    setDemoWinnerOverride({ individual: null, team: null });
    setStagePhase("voting");
    setElapsedSec(0);
    setCountdownNum(null);
  };

  // Pick randomized demo winners (mix of same/different to showcase both behaviors)
  const prepareDemoWinnersForCategory = useCallback(
    (cat) => {
      const pool =
        cat === "individual"
          ? eligibleVoters.map((p) => ({
              id: p.ticketNo,
              name: p.name,
              nickname: p.nickname || "",
              club: p.club || "",
              photoUrl: p.photoUrl || null
            }))
          : (contestTeams.length > 0 ? contestTeams : demoTeamsList).map((t) => ({
              id: t.id,
              name: t.name,
              club: `${t.members?.length || 0} สมาชิก`,
              photoUrl: t.photoUrl || t.members?.find((m) => m.photoUrl)?.photoUrl || null,
              members: t.members || []
            }));

      if (pool.length === 0) return;
      const beautyPick = pool[Math.floor(Math.random() * pool.length)];
      // 35% chance same winner wins both awards so user can see both cases
      const isSame = pool.length === 1 || Math.random() < 0.35;
      const others = pool.filter((p) => p.id !== beautyPick.id);
      const creativityPick = isSame ? beautyPick : others[Math.floor(Math.random() * others.length)];

      setDemoWinnerOverride((prev) => ({
        ...prev,
        [cat]: {
          beauty: { ...beautyPick, score: 25 },
          creativity: { ...creativityPick, score: isSame ? 25 : 23 }
        }
      }));
    },
    [eligibleVoters, contestTeams, demoTeamsList]
  );

  // Fire celebratory confetti
  const fireRevealConfetti = useCallback(() => {
    confetti({ particleCount: 110, spread: 80, origin: { y: 0.55 } });
    setTimeout(() => {
      confetti({ particleCount: 70, angle: 60, spread: 60, origin: { x: 0, y: 0.65 } });
      confetti({ particleCount: 70, angle: 120, spread: 60, origin: { x: 1, y: 0.65 } });
    }, 300);
    setTimeout(() => {
      confetti({ particleCount: 60, spread: 100, origin: { y: 0.35 } });
    }, 700);
  }, []);

  // Start the curtain reveal with YouTube music, accelerating spin, and 9..1 countdown
  const handleStartReveal = useCallback(
    (startAtSec = 0) => {
      stopDemoAuto();
      stopRevealSequence();
      setRevealAudioError(false);

      if (isDemoMode) {
        prepareDemoWinnersForCategory(category);
      }

      const pool = candidates.length > 0 ? candidates : eligibleVoters;
      if (pool.length === 0) return;

      setStagePhase("revealing");
      setElapsedSec(startAtSec);
      setCountdownNum(null);
      setSpinCandidate(pool[0]);

      const { videoId, durationSec, countdownStartSec, countdownFrom, revealAtSec } =
        CONTEST_REVEAL_AUDIO_CONFIG;

      revealStartMsRef.current = Date.now();
      elapsedOffsetRef.current = startAtSec;

      if (soundEnabled) {
        bgAudio.duck();
      }

      luckyDrawAudio.play({
        videoId,
        startSec: startAtSec,
        durationSec: Math.max(1, durationSec - startAtSec),
        muted: !soundEnabled,
        onEnded: () => {
          bgAudio.unduck();
        },
        onError: () => {
          setRevealAudioError(true);
          bgAudio.unduck();
        }
      });

      // Accelerating spin loop: starts slow (~420ms) and accelerates smoothly down to ~50ms
      let lastIdx = -1;
      const scheduleSpin = () => {
        if (!revealStartMsRef.current) return;
        const nowElapsed = elapsedOffsetRef.current + (Date.now() - revealStartMsRef.current) / 1000;
        if (nowElapsed >= revealAtSec) return;

        let nextIdx = Math.floor(Math.random() * pool.length);
        if (pool.length > 1 && nextIdx === lastIdx) {
          nextIdx = (nextIdx + 1) % pool.length;
        }
        lastIdx = nextIdx;
        setSpinCandidate(pool[nextIdx]);

        // Progress from 0 -> 1 over [0, revealAtSec]
        const progress = Math.min(1, nowElapsed / revealAtSec);
        // Quadratic ease-in acceleration: 420ms -> 50ms
        const delayMs = Math.max(50, Math.round(420 - 370 * Math.pow(progress, 1.45)));
        spinTimeoutRef.current = setTimeout(scheduleSpin, delayMs);
      };
      scheduleSpin();

      // Master clock for progress bar + 9..1 countdown + exact reveal
      const tick = () => {
        if (!revealStartMsRef.current) return;
        const nowElapsed = elapsedOffsetRef.current + (Date.now() - revealStartMsRef.current) / 1000;
        setElapsedSec(Math.min(nowElapsed, durationSec));

        if (nowElapsed >= countdownStartSec && nowElapsed < revealAtSec) {
          const remaining = Math.ceil(revealAtSec - nowElapsed);
          setCountdownNum(Math.min(countdownFrom, Math.max(1, remaining)));
        } else {
          setCountdownNum(null);
        }

        if (nowElapsed >= revealAtSec) {
          if (spinTimeoutRef.current) {
            clearTimeout(spinTimeoutRef.current);
            spinTimeoutRef.current = null;
          }
          setCountdownNum(null);
          setStagePhase("revealed");
          fireRevealConfetti();
          return;
        }

        revealRafRef.current = requestAnimationFrame(tick);
      };
      revealRafRef.current = requestAnimationFrame(tick);
    },
    [
      stopDemoAuto,
      stopRevealSequence,
      isDemoMode,
      prepareDemoWinnersForCategory,
      category,
      candidates,
      eligibleVoters,
      soundEnabled,
      fireRevealConfetti
    ]
  );

  // Skip forward to 43s during reveal (so user can test countdown immediately)
  const handleSkipToCountdown = () => {
    handleStartReveal(43);
  };

  // Switch between individual & team
  const handleSwitchCategory = (nextCat) => {
    stopDemoAuto();
    stopRevealSequence();
    setCategory(nextCat);
    setStagePhase("voting");
    setElapsedSec(0);
    setCountdownNum(null);
    if (isDemoMode) {
      setDemoVotedCandidateIds([]);
    }
  };

  if (!isOpen) return null;

  const { durationSec, countdownStartSec, revealAtSec } = CONTEST_REVEAL_AUDIO_CONFIG;
  const revealProgressPct = Math.min(100, (elapsedSec / revealAtSec) * 100);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[100] bg-slate-950 text-white flex flex-col overflow-hidden select-none"
    >
      <style>{`
        @keyframes balloonFloat {
          0%, 100% { transform: translateY(0px) rotate(-1deg); }
          50% { transform: translateY(-10px) rotate(1.5deg); }
        }
        @keyframes winnerPop {
          0% { opacity: 0; transform: scale(0.45) translateY(40px); }
          65% { opacity: 1; transform: scale(1.06) translateY(-6px); }
          100% { opacity: 1; transform: scale(1) translateY(0px); }
        }
        @keyframes countPulse {
          0% { transform: scale(0.6); opacity: 0.25; }
          35% { transform: scale(1.15); opacity: 1; }
          100% { transform: scale(0.95); opacity: 0.85; }
        }
      `}</style>

      {/* Velvet Stage Ambient Background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/4 w-[420px] h-[420px] bg-rose-600/20 rounded-full blur-[120px]" />
        <div className="absolute top-1/3 right-1/4 w-[380px] h-[380px] bg-amber-500/15 rounded-full blur-[130px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(255,255,255,0.06),_transparent_60%)]" />
      </div>

      {/* Top Header Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 bg-slate-950/85 border-b border-white/10 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center shadow-lg">
            <Crown className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-black text-sm sm:text-base tracking-tight flex items-center gap-2">
              <span>เวทีโหวต & ม่านเฉลยผลประกวด</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                  stagePhase === "voting"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                    : stagePhase === "closed"
                    ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
                    : stagePhase === "revealing"
                    ? "bg-rose-500/25 text-rose-200 border-rose-400/50 animate-pulse"
                    : "bg-sky-500/20 text-sky-300 border-sky-400/40"
                }`}
              >
                {stagePhase === "voting" && "● เปิดรับโหวต"}
                {stagePhase === "closed" && "🔒 ปิดโหวต • รอเปิดม่าน"}
                {stagePhase === "revealing" && "🎵 กำลังเปิดม่าน..."}
                {stagePhase === "revealed" && "🎉 เฉลยผลแล้ว"}
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              {usingFallbackVoters
                ? `ยังไม่มีผู้เช็กอิน • ใช้รายชื่อทั้งหมด (${eligibleVoters.length} คน) สำหรับเตรียม/ทดสอบ`
                : `ผู้มีสิทธิ์โหวตในงาน: ${eligibleVoters.length} คน`}
            </div>
          </div>
        </div>

        {/* Category Switcher */}
        <div className="flex items-center gap-1.5 bg-slate-900/90 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => handleSwitchCategory("individual")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              category === "individual"
                ? "bg-rose-500 text-white shadow-md"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>ประกวดเดี่ยว</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchCategory("team")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              category === "team"
                ? "bg-rose-500 text-white shadow-md"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>ประกวดกลุ่ม</span>
          </button>
        </div>

        {/* Utility Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (typeof onToggleSound === "function") onToggleSound();
            }}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 cursor-pointer"
            title={soundEnabled ? "ปิดเสียง" : "เปิดเสียง"}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 cursor-pointer"
            title={isFullscreen ? "ออกจากเต็มจอ" : "ขยายเต็มจอ"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              stopDemoAuto();
              stopRevealSequence();
              onClose();
            }}
            className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 cursor-pointer"
            title="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Demo / Simulation Bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2 bg-amber-500/10 border-b border-amber-400/25 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stopDemoAuto();
              setIsDemoMode((v) => !v);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
              isDemoMode
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-900 text-amber-300 border-amber-400/40 hover:bg-slate-800"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{isDemoMode ? "โหมดทดสอบ: เปิดอยู่" : "โหมดทดสอบ: ปิด (ใช้ข้อมูลจริง)"}</span>
          </button>
          <span className="hidden md:inline text-amber-200/80">
            ใช้ซ้อมดูก่อนวันงานได้จริง ไม่กระทบคะแนนกรรมการจริง
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isDemoMode && (stagePhase === "voting" || stagePhase === "closed") && (
            <>
              <button
                type="button"
                onClick={() => setDemoAutoRunning((v) => !v)}
                disabled={pendingVoters.length === 0}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                {demoAutoRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{demoAutoRunning ? "หยุดจำลอง" : "จำลองโหวตอัตโนมัติ"}</span>
              </button>
              <button
                type="button"
                onClick={() => addSimulatedVotes(5)}
                disabled={pendingVoters.length === 0}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Zap className="w-3 h-3" />
                <span>+5 คนโหวตทันที</span>
              </button>
            </>
          )}

          {stagePhase === "revealing" && elapsedSec < countdownStartSec - 2 && (
            <button
              type="button"
              onClick={handleSkipToCountdown}
              className="px-2.5 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/45 border border-rose-400/50 text-rose-100 font-bold flex items-center gap-1 cursor-pointer"
            >
              <FastForward className="w-3 h-3" />
              <span>ข้ามไปวินาทีที่ 43 (ดูนับ 9–1)</span>
            </button>
          )}

          {isDemoMode && (
            <button
              type="button"
              onClick={handleResetDemo}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>รีเซ็ตจำลอง</span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN CONTENT */}
      <main className="relative z-10 flex-1 overflow-hidden">
        {/* PHASE: VOTING or CLOSED */}
        {(stagePhase === "voting" || stagePhase === "closed") && (
          <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5 overflow-hidden">
            {/* LEFT: Balloon Field (Candidates who received votes) */}
            <section className="lg:col-span-7 relative rounded-3xl border border-amber-400/25 bg-gradient-to-b from-slate-900/80 via-slate-950/90 to-slate-950 overflow-hidden flex flex-col">
              {/* Decorative Curtain Drape Edges */}
              <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-rose-950/80 to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-rose-950/80 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-rose-950/70 to-transparent" />

              <div className="relative z-10 flex items-center justify-between px-5 pt-4 pb-2">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-amber-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    <span>
                      ลูกโป่งผู้ถูกโหวต ({category === "individual" ? "รายบุคคล" : "กลุ่ม"})
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    ซ่อนคะแนนจนกว่าจะเปิดม่าน • ยิ่งคนถูกโหวตเยอะ ลูกโป่งจะค่อยๆ เล็กลงให้พอดีจอ
                  </p>
                </div>
                <div className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-bold font-mono text-white">
                  {balloonCandidates.length} / {candidates.length}
                </div>
              </div>

              {/* Floating Balloon Arena */}
              <div className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-6 flex flex-wrap items-center justify-center content-center gap-3 sm:gap-4">
                {balloonCandidates.length === 0 ? (
                  <div className="text-center space-y-3 py-12 px-6">
                    <div className="w-24 h-24 rounded-full bg-rose-500/15 border-2 border-dashed border-rose-400/40 mx-auto flex items-center justify-center">
                      <Crown className="w-10 h-10 text-rose-300/70" />
                    </div>
                    <div className="text-base font-bold text-slate-200">
                      ยังไม่มีลูกโป่งผู้ถูกโหวตลอยขึ้นมา
                    </div>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      เมื่อมีคนเริ่มโหวต รูปของผู้ที่ถูกโหวตจะลอยขึ้นมาเหมือนลูกโป่งที่นี่
                      {isDemoMode && " — ลองกดปุ่ม “จำลองโหวตอัตโนมัติ” ด้านบนได้เลย!"}
                    </p>
                  </div>
                ) : (
                  balloonCandidates.map((cand, idx) => (
                    <div
                      key={cand.id}
                      style={{
                        width: `${balloonSize}px`,
                        animation: `balloonFloat ${3.2 + (idx % 5) * 0.45}s ease-in-out ${(idx % 7) * 0.2}s infinite`
                      }}
                      className="flex flex-col items-center transition-all duration-500 group"
                      title={cand.name}
                    >
                      <div
                        style={{
                          width: `${balloonSize}px`,
                          height: `${balloonSize}px`
                        }}
                        className="relative rounded-full overflow-hidden border-[3px] border-amber-300/80 shadow-[0_12px_30px_-8px_rgba(251,191,36,0.45)] bg-gradient-to-br from-rose-500/40 via-amber-500/30 to-slate-800 flex items-center justify-center transition-all duration-500 group-hover:scale-110"
                      >
                        {cand.photoUrl ? (
                          <img
                            src={optimizeCloudinaryUrl(cand.photoUrl, { width: 320, crop: "limit", quality: "auto:good" })}
                            alt={cand.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span
                            style={{ fontSize: `${Math.max(14, Math.round(balloonSize * 0.3))}px` }}
                            className="font-black text-amber-100"
                          >
                            {getInitials(cand.name)}
                          </span>
                        )}
                        <div className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/10 to-white/30" />
                      </div>
                      <div
                        className={`mt-1 px-2 py-0.5 rounded-full bg-slate-900/90 border border-white/10 text-white font-bold truncate max-w-full ${
                          balloonSize < 64 ? "text-[9px]" : "text-[11px]"
                        }`}
                      >
                        {cand.nickname || cand.name}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Closed Curtain Overlay inside Left Panel */}
              {stagePhase === "closed" && (
                <div className="absolute inset-0 z-20 bg-gradient-to-b from-rose-950/95 via-slate-950/95 to-rose-950/95 backdrop-blur-sm flex flex-col items-center justify-center text-center p-6 space-y-5">
                  <div className="w-20 h-20 rounded-full bg-amber-500/20 border-2 border-amber-400/60 flex items-center justify-center shadow-[0_0_50px_rgba(251,191,36,0.35)]">
                    <Lock className="w-9 h-9 text-amber-300" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-2xl sm:text-3xl font-black text-amber-300">
                      ปิดโหวตเรียบร้อยแล้ว!
                    </h3>
                    <p className="text-sm text-slate-300 max-w-md">
                      พร้อมเปิดม่านเฉลยผล <strong>{category === "individual" ? "การประกวดเดี่ยว" : "การประกวดกลุ่ม"}</strong> พร้อมเพลงเร้าอารมณ์ความยาว 1:16 นาที
                      (นับถอยหลัง 9–1 ที่วินาทีที่ 45)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleStartReveal(0)}
                      className="px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-slate-950 font-black text-base shadow-[0_0_40px_rgba(251,191,36,0.5)] hover:scale-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-slate-950" />
                      <span>เปิดม่านเฉลยผล (พร้อมเพลง)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStagePhase("voting")}
                      className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-sm font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-4 h-4" />
                      <span>เปิดรับโหวตต่อ</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* RIGHT: Voters Split Panel (50/50 -> 75/25 once >50% voted) */}
            <aside className="lg:col-span-5 rounded-3xl border border-white/15 bg-slate-900/80 backdrop-blur-md flex flex-col overflow-hidden p-4 gap-3">
              {/* Progress Header */}
              <div className="space-y-2 shrink-0">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-emerald-300">
                    โหวตแล้ว {votedPct}% ({votedCount} คน)
                  </span>
                  <span className="text-slate-400">
                    ยังไม่โหวต {pendingPct}% ({pendingVoters.length} คน)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-slate-800 overflow-hidden flex border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-500"
                    style={{ width: `${votedPct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span>สัดส่วนตาราง: {isOverHalf ? "75% / 25% (เกินครึ่งแล้ว)" : "50% / 50%"}</span>
                  <span>เลื่อนเมาส์ดูรายชื่อได้ทั้งบนและล่าง</span>
                </div>
              </div>

              {/* Dynamic Split Container */}
              <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden">
                {/* TOP: VOTED */}
                <div
                  style={{ flexBasis: isOverHalf ? "75%" : "50%" }}
                  className="min-h-0 flex flex-col rounded-2xl border border-emerald-400/30 bg-emerald-950/25 overflow-hidden transition-[flex-basis] duration-700"
                >
                  <div className="px-3.5 py-2 bg-emerald-500/15 border-b border-emerald-400/20 flex items-center justify-between shrink-0">
                    <span className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>โหวตแล้ว (เรียงตามลำดับ)</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-200">{votedPct}%</span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                    {activeVotedRecords.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500 py-6">
                        ยังไม่มีผู้ลงคะแนนโหวต
                      </div>
                    ) : (
                      activeVotedRecords.map((voter, idx) => (
                        <div
                          key={`${voter.ticketNo}_${idx}`}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-400/20"
                        >
                          <span className="w-6 text-center text-[10px] font-mono font-black text-emerald-300">
                            #{idx + 1}
                          </span>
                          {voter.photoUrl ? (
                            <img
                              src={optimizeCloudinaryUrl(voter.photoUrl, { width: 120, crop: "limit", quality: "auto:eco" })}
                              alt={voter.name}
                              className="w-8 h-8 rounded-full object-cover border border-emerald-300/60 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-emerald-500/30 border border-emerald-300/50 flex items-center justify-center text-[10px] font-black text-emerald-100 shrink-0">
                              {getInitials(voter.name)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate">
                              {voter.name} {voter.nickname && <span className="text-emerald-300">({voter.nickname})</span>}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {voter.ticketNo} {voter.club && `• ${voter.club}`}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-200/80 shrink-0">
                            {voter.votedAt}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* BOTTOM: NOT VOTED YET */}
                <div
                  style={{ flexBasis: isOverHalf ? "25%" : "50%" }}
                  className="min-h-0 flex flex-col rounded-2xl border border-slate-700 bg-slate-950/60 overflow-hidden transition-[flex-basis] duration-700"
                >
                  <div className="px-3.5 py-2 bg-slate-800/70 border-b border-white/10 flex items-center justify-between shrink-0">
                    <span className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      <span>ยังไม่โหวต</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-300">{pendingPct}%</span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {pendingVoters.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs font-bold text-emerald-300 py-4">
                        🎉 ทุกคนโหวตครบ 100% แล้ว!
                      </div>
                    ) : (
                      pendingVoters.map((voter, idx) => (
                        <div
                          key={voter.ticketNo}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/5"
                        >
                          <span className="w-6 text-center text-[10px] font-mono text-slate-500">
                            {idx + 1}
                          </span>
                          {voter.photoUrl ? (
                            <img
                              src={optimizeCloudinaryUrl(voter.photoUrl, { width: 120, crop: "limit", quality: "auto:eco" })}
                              alt={voter.name}
                              className="w-7 h-7 rounded-full object-cover opacity-75 shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                              {getInitials(voter.name)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-300 truncate">
                              {voter.name} {voter.nickname && <span className="text-slate-400">({voter.nickname})</span>}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{voter.ticketNo}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="shrink-0 pt-1">
                {stagePhase === "voting" ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopDemoAuto();
                      setStagePhase("closed");
                    }}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white font-black text-sm shadow-lg shadow-rose-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>ปิดโหวต & เตรียมเปิดม่าน ({category === "individual" ? "เดี่ยว" : "กลุ่ม"})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartReveal(0)}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    <span>เปิดม่านเฉลยผลทันที</span>
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* PHASE: REVEALING (Accelerating spin + 9..1 countdown at 45s) */}
        {stagePhase === "revealing" && (
          <div className="h-full relative flex flex-col items-center justify-center p-6 overflow-hidden">
            {/* Velvet spotlight pulse */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-rose-950/70 via-slate-950 to-slate-950" />
            <div
              className="pointer-events-none absolute w-[560px] h-[560px] rounded-full bg-amber-400/15 blur-[130px] transition-transform duration-300"
              style={{ transform: `scale(${1 + (revealProgressPct / 100) * 0.45})` }}
            />

            {/* Spinning Candidate Background */}
            <div className="relative z-10 flex flex-col items-center text-center space-y-5">
              <div className="text-xs sm:text-sm font-black tracking-widest uppercase px-4 py-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200">
                {countdownNum !== null
                  ? "เตรียมพบกับผู้ชนะเลิศทั้ง 2 รางวัล!"
                  : `กำลังสุ่มหมุนภาพผู้เข้าประกวด (${category === "individual" ? "รายบุคคล" : "กลุ่ม"})`}
              </div>

              <div className="relative">
                <div
                  className={`w-52 h-52 sm:w-72 sm:h-72 rounded-full overflow-hidden border-[6px] border-amber-400 shadow-[0_0_80px_rgba(251,191,36,0.5)] bg-slate-900 flex items-center justify-center transition-all ${
                    countdownNum !== null ? "opacity-35 blur-[2px] scale-95" : "opacity-100 scale-100"
                  }`}
                >
                  {spinCandidate?.photoUrl ? (
                    <img
                      src={optimizeCloudinaryUrl(spinCandidate.photoUrl, { width: 360, crop: "limit", quality: "auto:good" })}
                      alt={spinCandidate.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-6xl font-black text-amber-200">
                      {getInitials(spinCandidate?.name || "")}
                    </span>
                  )}
                </div>

                {/* Big 9..1 Countdown Overlay */}
                {countdownNum !== null && (
                  <div
                    key={countdownNum}
                    style={{ animation: "countPulse 0.9s ease-out forwards" }}
                    className="absolute inset-0 flex items-center justify-center"
                  >
                    <span className="text-[120px] sm:text-[170px] font-black leading-none text-amber-300 drop-shadow-[0_0_45px_rgba(251,191,36,0.9)]">
                      {countdownNum}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-2xl sm:text-4xl font-black text-white">
                  {spinCandidate?.name}
                  {spinCandidate?.nickname && (
                    <span className="text-amber-300 ml-2">({spinCandidate.nickname})</span>
                  )}
                </div>
                <div className="text-xs sm:text-sm text-slate-300">{spinCandidate?.club}</div>
              </div>

              {revealAudioError && (
                <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3 py-1 rounded-full">
                  โหลดเสียง YouTube ไม่สำเร็จ — แต่การนับถอยหลังและเฉลยผลยังทำงานต่อตามปกติ
                </div>
              )}
            </div>

            {/* Bottom Progress Bar */}
            <div className="relative z-10 w-full max-w-2xl mt-8 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                <span>{formatMmSs(elapsedSec)} / {formatMmSs(durationSec)}</span>
                <span className="text-amber-300">
                  {elapsedSec < countdownStartSec
                    ? `นับถอยหลัง 9–1 ที่วินาที 0:${countdownStartSec}`
                    : `กำลังเปิดม่านเฉลยผล!`}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-yellow-200 transition-all duration-75"
                  style={{ width: `${revealProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* PHASE: REVEALED (Show BOTH awards simultaneously — 2 cards even if same winner!) */}
        {stagePhase === "revealed" && (
          <div className="h-full overflow-y-auto flex flex-col items-center justify-center p-5 sm:p-8 gap-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/50 text-amber-200 font-black text-xs sm:text-sm">
                <Crown className="w-4 h-4 text-amber-300" />
                <span>
                  ขอแสดงความยินดีกับผู้ชนะเลิศ ({category === "individual" ? "ประเภทประกวดเดี่ยว" : "ประเภทประกวดกลุ่ม"})
                </span>
              </span>
              {awardWinners.isSameWinner && awardWinners.beauty && (
                <div>
                  <span className="inline-block mt-1 px-4 py-1 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 text-white font-black text-xs shadow-lg">
                    🏆 คว้ารางวัลชนะเลิศทั้ง 2 ประเภทรวด!
                  </span>
                </div>
              )}
            </div>

            {/* 2 Winners Side-by-Side (ALWAYS renders 2 photos/cards) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-5xl">
              {/* Beauty Award Card */}
              <div
                style={{ animation: "winnerPop 0.7s cubic-bezier(0.22,1,0.36,1) both" }}
                className="rounded-3xl border-2 border-amber-300/80 bg-gradient-to-b from-amber-500/20 via-slate-900/95 to-slate-950 p-6 sm:p-8 flex flex-col items-center text-center space-y-4 shadow-[0_0_60px_rgba(251,191,36,0.28)]"
              >
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md">
                  <Sparkles className="w-4 h-4" />
                  <span>ชนะเลิศความสวยงาม</span>
                </div>
                <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-3xl overflow-hidden border-4 border-amber-300 shadow-2xl bg-slate-800 flex items-center justify-center">
                  {awardWinners.beauty?.photoUrl ? (
                    <img
                      src={optimizeCloudinaryUrl(awardWinners.beauty.photoUrl, { width: 400, crop: "limit", quality: "auto:good" })}
                      alt={awardWinners.beauty.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-5xl font-black text-amber-200">
                      {getInitials(awardWinners.beauty?.name || "?")}
                    </span>
                  )}
                </div>
                {awardWinners.beauty ? (
                  <div className="space-y-1">
                    <div className="text-2xl sm:text-3xl font-black text-white">
                      {awardWinners.beauty.name}
                    </div>
                    {awardWinners.beauty.nickname && (
                      <div className="text-lg font-bold text-amber-300">
                        ({awardWinners.beauty.nickname})
                      </div>
                    )}
                    <div className="text-xs text-slate-300">{awardWinners.beauty.club}</div>
                    <div className="pt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-black text-sm font-mono">
                      <span>{awardWinners.beauty.score} คะแนน</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-400">ยังไม่มีคะแนนรางวัลความสวยงาม</div>
                )}
              </div>

              {/* Creativity Award Card */}
              <div
                style={{ animation: "winnerPop 0.7s cubic-bezier(0.22,1,0.36,1) 0.12s both" }}
                className="rounded-3xl border-2 border-rose-400/80 bg-gradient-to-b from-rose-500/20 via-slate-900/95 to-slate-950 p-6 sm:p-8 flex flex-col items-center text-center space-y-4 shadow-[0_0_60px_rgba(244,63,94,0.28)]"
              >
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500 text-white font-black text-xs sm:text-sm shadow-md">
                  <Palette className="w-4 h-4" />
                  <span>ชนะเลิศความคิดสร้างสรรค์</span>
                </div>
                <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-3xl overflow-hidden border-4 border-rose-300 shadow-2xl bg-slate-800 flex items-center justify-center">
                  {awardWinners.creativity?.photoUrl ? (
                    <img
                      src={optimizeCloudinaryUrl(awardWinners.creativity.photoUrl, { width: 400, crop: "limit", quality: "auto:good" })}
                      alt={awardWinners.creativity.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-5xl font-black text-rose-200">
                      {getInitials(awardWinners.creativity?.name || "?")}
                    </span>
                  )}
                </div>
                {awardWinners.creativity ? (
                  <div className="space-y-1">
                    <div className="text-2xl sm:text-3xl font-black text-white">
                      {awardWinners.creativity.name}
                    </div>
                    {awardWinners.creativity.nickname && (
                      <div className="text-lg font-bold text-rose-300">
                        ({awardWinners.creativity.nickname})
                      </div>
                    )}
                    <div className="text-xs text-slate-300">{awardWinners.creativity.club}</div>
                    <div className="pt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 font-black text-sm font-mono">
                      <span>{awardWinners.creativity.score} คะแนน</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-400">ยังไม่มีคะแนนรางวัลความคิดสร้างสรรค์</div>
                )}
              </div>
            </div>

            {/* Post-Reveal Navigation */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {category === "individual" ? (
                <button
                  type="button"
                  onClick={() => handleSwitchCategory("team")}
                  className="px-6 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 text-white font-black text-sm shadow-lg hover:scale-105 transition-all flex items-center gap-2 cursor-pointer"
                >
                  <span>ถัดไป: เปิดม่านผลประกวดกลุ่ม</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSwitchCategory("individual")}
                  className="px-6 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 text-white font-black text-sm shadow-lg hover:scale-105 transition-all flex items-center gap-2 cursor-pointer"
                >
                  <User className="w-4 h-4" />
                  <span>กลับไปดูผลประกวดเดี่ยว</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleStartReveal(0)}
                className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-sm flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>เปิดม่านซ้ำอีกครั้ง</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopRevealSequence();
                  setStagePhase("voting");
                }}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-bold text-sm cursor-pointer"
              >
                กลับหน้าลูกโป่งโหวต
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default ContestRevealStage;
