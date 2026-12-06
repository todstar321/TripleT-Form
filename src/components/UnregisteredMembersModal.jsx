import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  X,
  Share2,
  Download,
  Printer,
  RefreshCw,
  UserX,
  Users,
  CheckCircle2,
  FileText,
  Layers,
  ArrowDown,
  Copy,
  Check,
  Edit3
} from "lucide-react";
import html2canvas from "html2canvas";
import { cleanPhoneNumber, formatPhoneNumber } from "../utils/phoneFormatter";

const THAI_MONTHS_FULL = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

// Thai title prefixes sorted longest-first so "นางสาว" is stripped before "นาง"
const KNOWN_PREFIXES = [
  "พ.ต.อ.(พิเศษ)", "พ.อ.(พิเศษ)", "น.อ.(พิเศษ) อ.", "น.อ.(พิเศษ)",
  "ศ.เกียรติคุณ", "ร.อ. ร.น.", "ร.ท. ร.น.", "ร.ต. ร.น.",
  "นางสาว", "เด็กชาย", "เด็กหญิง", "อาจารย์",
  "พล.ต.อ.", "พล.ต.ท.", "พล.ต.ต.", "พล.ร.อ.", "พล.ร.ท.", "พล.ร.ต.",
  "พล.อ.อ.", "พล.อ.ท.", "พล.อ.ต.", "พ.ต.อ.", "พ.ต.ท.", "พ.ต.ต.",
  "ร.ต.อ.", "ร.ต.ท.", "ร.ต.ต.", "จ.ส.อ.", "ศ.นพ.", "รศ.นพ.", "ผศ.นพ.",
  "ศ.พญ.", "รศ.พญ.", "ผศ.พญ.", "รศ.ดร.", "ผศ.ดร.", "ศ.ดร.", "อ.ดร.",
  "พล.อ.", "พล.ท.", "พล.ต.", "พ.อ.", "พ.ท.", "พ.ต.", "ร.อ.", "ร.ท.", "ร.ต.",
  "น.อ.", "น.ท.", "น.ต.", "ด.ต.", "ด.ช.", "ด.ญ.", "ทพญ.", "นพ.", "พญ.",
  "ทพ.", "ภก.", "ภญ.", "รศ.", "ผศ.", "ดร.", "ผอ.", "นาย", "นาง", "คุณ", "ศ.", "อ."
];

export function normalizeThaiName(rawName, explicitPrefix = "") {
  if (!rawName) return "";
  let s = String(rawName).trim();

  if (explicitPrefix && s.startsWith(explicitPrefix)) {
    s = s.slice(explicitPrefix.length).trim();
  }

  for (const prefix of KNOWN_PREFIXES) {
    if (s.startsWith(prefix)) {
      const rest = s.slice(prefix.length);
      // Strip if followed by whitespace, or if prefix ends with a dot, or for common prefixes
      if (!rest || /^\s/.test(rest) || prefix.endsWith(".") || ["นาย", "นางสาว", "นาง", "คุณ"].includes(prefix)) {
        s = rest.trim();
        break;
      }
    }
  }

  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Determine whether a member from eventConfig.members has already registered
 * in registrations (matching by memberCode, normalized full name, or member phone).
 */
export function isMemberRegistered(member, registrations = []) {
  if (!member || !registrations || registrations.length === 0) return false;

  const mCode = (member.memberCode || member.code || "").trim().toLowerCase();
  const mNormName = normalizeThaiName(member.name);
  const mCompactName = mNormName.replace(/\s+/g, "");
  const mPhone = cleanPhoneNumber(member.phone);

  return registrations.some((r) => {
    if (!r) return false;

    // 1. Exact memberCode match (when both exist)
    const rCode = (r.memberCode || "").trim().toLowerCase();
    if (mCode && rCode && mCode === rCode) return true;

    // 2. Normalized name match (strips Thai prefixes and collapses spaces)
    const rNormName = normalizeThaiName(r.name, r.prefix || r.guestTitle || "");
    if (mNormName && rNormName) {
      if (mNormName === rNormName) return true;
      if (mCompactName && mCompactName === rNormName.replace(/\s+/g, "")) return true;
    }

    // 3. Phone number match for non-guest registrations (avoids false positives when a member registers a guest with their own phone)
    const isGuestReg =
      r.regType === "guest" ||
      r.regType === "แขก" ||
      r.regType === "บุคคลทั่วไป/แขก";
    if (!isGuestReg && mPhone.length >= 9) {
      const rPhone = cleanPhoneNumber(r.phone);
      if (rPhone.length >= 9 && mPhone === rPhone) return true;
    }

    return false;
  });
}

/**
 * Compute club-by-club breakdown of registered and unregistered members.
 */
export function getUnregisteredMembersByClub(eventConfig = {}, registrations = []) {
  const clubs =
    eventConfig?.clubs && eventConfig.clubs.length > 0
      ? eventConfig.clubs
      : ["สงสพัท", "โรตารี่"];
  const allMembers = (eventConfig?.members || []).filter(
    (m) => m && ((m.name && m.name.trim()) || (m.memberCode && m.memberCode.trim()))
  );

  const byClub = {};
  let totalMembers = 0;
  let totalRegistered = 0;
  let totalUnregistered = 0;

  clubs.forEach((club) => {
    const clubMembers = allMembers.filter((m) => m.club === club);
    const unregistered = clubMembers.filter((m) => !isMemberRegistered(m, registrations));
    const registeredCount = clubMembers.length - unregistered.length;

    byClub[club] = {
      club,
      total: clubMembers.length,
      registeredCount,
      unregisteredCount: unregistered.length,
      unregisteredMembers: unregistered
    };

    totalMembers += clubMembers.length;
    totalRegistered += registeredCount;
    totalUnregistered += unregistered.length;
  });

  return {
    clubs,
    byClub,
    totalMembers,
    totalRegistered,
    totalUnregistered
  };
}

function getThaiExtractionTime(d = new Date()) {
  const day = d.getDate();
  const month = THAI_MONTHS_FULL[d.getMonth()];
  const rawYear = d.getFullYear();
  const year = rawYear > 2500 ? rawYear : rawYear + 543;
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const seconds = String(d.getSeconds()).padStart(2, "0");

  return {
    dateStr: `ข้อมูล ณ วันที่ ${day} ${month} ${year}`,
    timeStr: `ดึงข้อมูลเวลา ${hours}.${minutes}.${seconds} น.`,
    fullStr: `ข้อมูล ณ วันที่ ${day} ${month} ${year} ดึงข้อมูลเวลา ${hours}.${minutes}.${seconds} น.`
  };
}

// 25 rows fit crisply on 794x1123px A4 sheet with Thai-safe padding and no cutoff
const ROWS_PER_PAGE = 25;
const NOTES_STORAGE_KEY = "triple_t_unregistered_member_notes_v1";

function getClubTheme(clubName = "") {
  if (clubName.includes("โรตารี่")) {
    return {
      headerBg: "#dc2626",
      badgeBg: "#fee2e2",
      badgeText: "#b91c1c",
      badgeBorder: "#fca5a5",
      pillActiveBg: "bg-rose-600 text-white border-rose-500 shadow-rose-900/40"
    };
  }
  if (clubName.includes("สงสพัท")) {
    return {
      headerBg: "#2563eb",
      badgeBg: "#dbeafe",
      badgeText: "#1d4ed8",
      badgeBorder: "#93c5fd",
      pillActiveBg: "bg-blue-600 text-white border-blue-500 shadow-blue-900/40"
    };
  }
  return {
    headerBg: "#059669",
    badgeBg: "#d1fae5",
    badgeText: "#047857",
    badgeBorder: "#6ee7b7",
    pillActiveBg: "bg-emerald-600 text-white border-emerald-500 shadow-emerald-900/40"
  };
}

export default function UnregisteredMembersModal({
  isOpen,
  onClose,
  eventConfig = {},
  registrations = [],
  initialClub
}) {
  const breakdown = useMemo(
    () => getUnregisteredMembersByClub(eventConfig, registrations),
    [eventConfig, registrations]
  );

  const [selectedClubView, setSelectedClubView] = useState(
    initialClub && breakdown.clubs.includes(initialClub)
      ? initialClub
      : breakdown.clubs[0] || "สงสพัท"
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [zoomMode, setZoomMode] = useState("fit"); // 'fit' | 'actual'
  const [showShareOptions, setShowShareOptions] = useState(false);
  const [showNotesEditor, setShowNotesEditor] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [printTimestamp, setPrintTimestamp] = useState(() => getThaiExtractionTime());

  // Optional remarks per member (saved in localStorage)
  const [memberNotes, setMemberNotes] = useState(() => {
    try {
      const saved = localStorage.getItem(NOTES_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const containerRef = useRef(null);
  const [containerWidth, setContainerWidth] = useState(
    typeof window !== "undefined" ? window.innerWidth : 800
  );

  // Sync selected club & timestamp when opened
  useEffect(() => {
    if (!isOpen) return;
    setPrintTimestamp(getThaiExtractionTime());
    if (initialClub && breakdown.clubs.includes(initialClub)) {
      setSelectedClubView(initialClub);
    }

    const updateWidth = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.clientWidth);
      } else {
        setContainerWidth(window.innerWidth);
      }
    };

    updateWidth();
    const rafId = requestAnimationFrame(updateWidth);
    window.addEventListener("resize", updateWidth);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateWidth);
    };
  }, [isOpen, initialClub]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 4000);
  };

  const getNoteKey = (member) =>
    member.id || `${member.club}_${member.memberCode || ""}_${member.name || ""}`;

  const handleNoteChange = (member, value) => {
    const key = getNoteKey(member);
    setMemberNotes((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const scale = useMemo(() => {
    if (zoomMode === "actual") return 1;
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const margin = isMobile ? 8 : 32;
    const available = Math.max(280, containerWidth - margin);
    return Math.min(1, available / 794);
  }, [containerWidth, zoomMode]);

  // Build A4 pages separated strictly by club
  const a4Pages = useMemo(() => {
    const targetClubs =
      selectedClubView === "ALL" ? breakdown.clubs : [selectedClubView];
    const pages = [];
    let globalPageNumber = 1;

    targetClubs.forEach((club) => {
      const clubData = breakdown.byClub[club] || {
        club,
        total: 0,
        registeredCount: 0,
        unregisteredCount: 0,
        unregisteredMembers: []
      };
      const items = clubData.unregisteredMembers;
      const theme = getClubTheme(club);

      if (items.length === 0) {
        pages.push({
          pageNumber: globalPageNumber++,
          club,
          theme,
          items: [],
          startIndex: 1,
          clubPageIndex: 1,
          clubTotalPages: 1,
          totalInClub: clubData.total,
          registeredCount: clubData.registeredCount,
          unregisteredCount: 0
        });
        return;
      }

      const clubTotalPages = Math.ceil(items.length / ROWS_PER_PAGE);
      for (let i = 0; i < clubTotalPages; i++) {
        const slice = items.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE);
        pages.push({
          pageNumber: globalPageNumber++,
          club,
          theme,
          items: slice,
          startIndex: i * ROWS_PER_PAGE + 1,
          clubPageIndex: i + 1,
          clubTotalPages,
          totalInClub: clubData.total,
          registeredCount: clubData.registeredCount,
          unregisteredCount: items.length
        });
      }
    });

    return pages;
  }, [breakdown, selectedClubView]);

  // Flat list of currently displayed unregistered members (for Notes Editor)
  const activeMembersForNotes = useMemo(() => {
    const targetClubs =
      selectedClubView === "ALL" ? breakdown.clubs : [selectedClubView];
    const result = [];
    targetClubs.forEach((club) => {
      const list = breakdown.byClub[club]?.unregisteredMembers || [];
      list.forEach((m, idx) => result.push({ ...m, _clubIndex: idx + 1 }));
    });
    return result;
  }, [breakdown, selectedClubView]);

  const eventTitle = eventConfig?.eventName || "งานสังสรรค์ปีใหม่ SME FAN 2026";

  // Build standardized LINE share summary message for a single club
  const buildClubShareMessage = (clubName, total, registeredCount, unregisteredCount) =>
    `${eventTitle}\n` +
    `${printTimestamp.dateStr} ${printTimestamp.timeStr}\n` +
    `━━━━━━━━━━\n` +
    `SME FAN ${clubName}\n` +
    `• สมาชิกทั้งหมด: ${total} ท่าน\n` +
    `• ลงทะเบียนแล้ว: ${registeredCount} ท่าน\n` +
    `• ยังไม่สมัคร: ${unregisteredCount} ท่าน\n` +
    `━━━━━━━━━━`;

  // Summary text attached when sharing to LINE
  const lineSummaryText = useMemo(() => {
    if (selectedClubView === "ALL") {
      const clubBlocks = breakdown.clubs.map((c) => {
        const d = breakdown.byClub[c] || {
          total: 0,
          registeredCount: 0,
          unregisteredCount: 0
        };
        return (
          `SME FAN ${c}\n` +
          `• สมาชิกทั้งหมด: ${d.total} ท่าน\n` +
          `• ลงทะเบียนแล้ว: ${d.registeredCount} ท่าน\n` +
          `• ยังไม่สมัคร: ${d.unregisteredCount} ท่าน`
        );
      });
      return (
        `${eventTitle}\n` +
        `${printTimestamp.dateStr} ${printTimestamp.timeStr}\n` +
        `━━━━━━━━━━\n` +
        `${clubBlocks.join("\n━━━━━━━━━━\n")}\n` +
        `━━━━━━━━━━`
      );
    }

    const d = breakdown.byClub[selectedClubView] || {
      total: 0,
      registeredCount: 0,
      unregisteredCount: 0
    };
    return buildClubShareMessage(
      selectedClubView,
      d.total,
      d.registeredCount,
      d.unregisteredCount
    );
  }, [selectedClubView, breakdown, eventTitle, printTimestamp]);

  const handleCopySummary = () => {
    navigator.clipboard?.writeText(lineSummaryText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  // Safely release Canvas memory on iOS Safari
  const releaseCanvas = (canvas) => {
    if (!canvas) return;
    try {
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, 1, 1);
    } catch {
      // ignore
    }
  };

  // Render an A4 sheet element into a crisp offscreen canvas
  const renderPageToCanvas = async (pageElement, scaleFactor = 2) => {
    if (document.fonts) {
      try {
        await document.fonts.ready;
      } catch {
        // ignore
      }
    }

    const offscreen = document.createElement("div");
    offscreen.style.position = "fixed";
    offscreen.style.left = "0";
    offscreen.style.top = "0";
    offscreen.style.width = "794px";
    offscreen.style.height = "1123px";
    offscreen.style.zIndex = "-9999";
    offscreen.style.opacity = "0";
    offscreen.style.pointerEvents = "none";

    const clone = pageElement.cloneNode(true);
    clone.style.transform = "none";
    clone.style.position = "static";
    clone.style.top = "auto";
    clone.style.left = "auto";
    clone.style.width = "794px";
    clone.style.minHeight = "1123px";
    clone.style.height = "1123px";
    clone.style.margin = "0";

    offscreen.appendChild(clone);
    document.body.appendChild(offscreen);

    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    await new Promise((resolve) => setTimeout(resolve, 60));

    try {
      return await html2canvas(clone, {
        scale: scaleFactor,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        width: 794,
        height: 1123,
        windowWidth: 794,
        windowHeight: 1123,
        onclone: (clonedDoc) => {
          const style = clonedDoc.createElement("style");
          style.innerHTML = `
            body, table, td, th, span, div { font-family: 'Prompt', 'Plus Jakarta Sans', sans-serif !important; }
          `;
          clonedDoc.head.appendChild(style);
        }
      });
    } finally {
      if (offscreen.parentNode) {
        offscreen.parentNode.removeChild(offscreen);
      }
    }
  };

  const triggerDownloadFile = (file) => {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const buildPageFilename = (page) => {
    const padNum = String(page.pageNumber).padStart(2, "0");
    const cleanClub = (page.club || "สมาชิก").replace(/[\s/\\:]+/g, "_");
    return `${padNum}_สมาชิกที่ยังไม่สมัคร_สนาม${cleanClub}_หน้า${page.clubPageIndex}.png`;
  };

  // Share a single A4 page directly to LINE as PNG image
  const handleShareSinglePage = async (page) => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      setProgressText(`กำลังสร้างภาพรายงาน สนาม ${page.club} (หน้า ${page.clubPageIndex}/${page.clubTotalPages})...`);
      const el = document.getElementById(`unreg-a4-page-${page.pageNumber}`);
      if (!el) return;

      const canvas = await renderPageToCanvas(el, 2);
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      releaseCanvas(canvas);

      const file = new File([blob], buildPageFilename(page), { type: "image/png" });
      const pageSummary = buildClubShareMessage(
        page.club,
        page.totalInClub,
        page.registeredCount,
        page.unregisteredCount
      );

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        setProgressText("กำลังเปิดหน้าต่างแชร์เข้า LINE...");
        await navigator.share({
          title: `สมาชิกที่ยังไม่สมัคร - สนาม ${page.club}`,
          text: pageSummary,
          files: [file]
        });
      } else {
        triggerDownloadFile(file);
        showToast("บันทึกรูปภาพลงเครื่องแล้ว สามารถส่งรูปเข้า LINE ได้ทันทีครับ");
        window.open(
          `https://line.me/R/msg/text/?${encodeURIComponent(pageSummary)}`,
          "_blank"
        );
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Share single page error:", err);
      }
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Download a single A4 page PNG
  const handleDownloadSinglePage = async (page) => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      setProgressText(`กำลังบันทึกรูป สนาม ${page.club} (หน้า ${page.clubPageIndex})...`);
      const el = document.getElementById(`unreg-a4-page-${page.pageNumber}`);
      if (!el) return;

      const canvas = await renderPageToCanvas(el, 2);
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      releaseCanvas(canvas);

      const file = new File([blob], buildPageFilename(page), { type: "image/png" });
      triggerDownloadFile(file);
      showToast(`บันทึกรูปภาพ ${file.name} เรียบร้อยแล้ว`);
    } catch (err) {
      console.error("Download single page error:", err);
      alert("เกิดข้อผิดพลาดในการบันทึกรูปภาพ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Share ALL displayed pages as separated PNG images to LINE
  const handleShareSeparatedImages = async () => {
    if (isProcessing || a4Pages.length === 0) return;
    setShowShareOptions(false);
    setIsProcessing(true);

    try {
      const files = [];
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังสร้างภาพแผ่นที่ ${i + 1}/${a4Pages.length} (สนาม ${page.club})...`);
        const el = document.getElementById(`unreg-a4-page-${page.pageNumber}`);
        if (el) {
          const canvas = await renderPageToCanvas(el, 2);
          const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
          releaseCanvas(canvas);
          files.push(
            new File([blob], buildPageFilename(page), {
              type: "image/png",
              lastModified: Date.now() + i * 5000
            })
          );
        }
      }

      if (files.length === 0) return;

      if (navigator.canShare && navigator.canShare({ files })) {
        setProgressText("กำลังเปิดหน้าต่างแชร์เข้า LINE...");
        await navigator.share({
          title:
            selectedClubView === "ALL"
              ? "รายชื่อสมาชิกที่ยังไม่สมัคร (ทุกสนาม)"
              : `รายชื่อสมาชิกที่ยังไม่สมัคร — สนาม ${selectedClubView}`,
          text: lineSummaryText,
          files
        });
      } else {
        setProgressText("กำลังดาวน์โหลดรูปภาพทั้งหมดลงเครื่อง...");
        for (const f of files) {
          triggerDownloadFile(f);
          await new Promise((r) => setTimeout(r, 350));
        }
        showToast(`บันทึกรูปภาพทั้ง ${files.length} แผ่นแล้ว สามารถส่งเข้า LINE ได้ทันทีครับ`);
        window.open(
          `https://line.me/R/msg/text/?${encodeURIComponent(lineSummaryText)}`,
          "_blank"
        );
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Share separated images error:", err);
      }
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Share ALL displayed pages merged vertically into 1 long continuous PNG image to LINE
  const handleShareMergedImage = async (downloadOnly = false) => {
    if (isProcessing || a4Pages.length === 0) return;
    setShowShareOptions(false);
    setIsProcessing(true);

    try {
      const canvases = [];
      const scaleFactor = a4Pages.length > 2 ? 1.5 : 2;
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังเตรียมแผ่นที่ ${i + 1}/${a4Pages.length}...`);
        const el = document.getElementById(`unreg-a4-page-${page.pageNumber}`);
        if (el) {
          const c = await renderPageToCanvas(el, scaleFactor);
          canvases.push(c);
        }
      }

      if (canvases.length === 0) return;

      setProgressText("กำลังรวมภาพเป็น 1 รูปยาว...");
      const width = canvases[0].width;
      const totalHeight = canvases.reduce((sum, c) => sum + c.height, 0);

      const merged = document.createElement("canvas");
      merged.width = width;
      merged.height = totalHeight;
      const ctx = merged.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, totalHeight);

      let y = 0;
      for (const c of canvases) {
        ctx.drawImage(c, 0, y);
        y += c.height;
        releaseCanvas(c);
      }

      const blob = await new Promise((res) => merged.toBlob(res, "image/png"));
      releaseCanvas(merged);

      const cleanClub =
        selectedClubView === "ALL"
          ? "ทุกสนาม"
          : `สนาม${selectedClubView.replace(/[\s/\\:]+/g, "_")}`;
      const file = new File(
        [blob],
        `สมาชิกที่ยังไม่สมัคร_${cleanClub}.png`,
        { type: "image/png" }
      );

      if (downloadOnly) {
        triggerDownloadFile(file);
        showToast(`บันทึกรูปภาพ ${file.name} เรียบร้อยแล้ว`);
      } else if (navigator.canShare && navigator.canShare({ files: [file] })) {
        setProgressText("กำลังเปิดหน้าต่างแชร์เข้า LINE...");
        await navigator.share({
          title: `รายชื่อสมาชิกที่ยังไม่สมัคร (${cleanClub})`,
          text: lineSummaryText,
          files: [file]
        });
      } else {
        triggerDownloadFile(file);
        showToast("บันทึกรูปภาพลงเครื่องแล้ว สามารถส่งรูปเข้า LINE ได้ทันทีครับ");
        window.open(
          `https://line.me/R/msg/text/?${encodeURIComponent(lineSummaryText)}`,
          "_blank"
        );
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Share merged image error:", err);
      }
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Primary "แชร์เข้า LINE" button click handler
  const handlePrimaryLineShare = () => {
    if (a4Pages.length <= 1) {
      handleShareSinglePage(a4Pages[0]);
    } else {
      setShowShareOptions(true);
    }
  };

  const activeClubStats =
    selectedClubView === "ALL"
      ? {
          total: breakdown.totalMembers,
          registeredCount: breakdown.totalRegistered,
          unregisteredCount: breakdown.totalUnregistered
        }
      : breakdown.byClub[selectedClubView] || {
          total: 0,
          registeredCount: 0,
          unregisteredCount: 0
        };

  const renderPageContent = (page) => {
    return (
      <>
        <div>
          {/* Top Document Header */}
          <div className="flex items-start justify-between pb-2.5 border-b-2 border-slate-900">
            <div className="space-y-0.5">
              <div className="flex items-center space-x-2">
                <span
                  className="inline-block px-2 py-0.5 rounded text-[10px] font-bold text-white"
                  style={{ backgroundColor: page.theme.headerBg }}
                >
                  สนาม {page.club}
                </span>
                <span className="text-[11px] font-bold text-slate-600">
                  {eventTitle}
                </span>
              </div>
              <h1 className="text-lg font-black text-slate-900 tracking-tight pt-0.5">
                รายชื่อสมาชิกที่ยังไม่สมัคร (สนาม {page.club})
              </h1>
              <p className="text-[11px] text-slate-600 font-medium">
                สมาชิกทั้งหมด{" "}
                <strong className="text-slate-900">{page.totalInClub}</strong>{" "}
                ท่าน • ลงทะเบียนแล้ว{" "}
                <strong className="text-emerald-700">{page.registeredCount}</strong>{" "}
                ท่าน • ยังไม่สมัคร{" "}
                <strong className="text-rose-600">{page.unregisteredCount}</strong>{" "}
                ท่าน
              </p>
            </div>

            <div className="text-right space-y-0.5 shrink-0">
              <div className="px-2.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] font-bold text-slate-800">
                หน้า {page.clubPageIndex} / {page.clubTotalPages}
              </div>
              <div className="text-[10px] font-mono text-slate-600 leading-tight pt-0.5">
                <div>{printTimestamp.dateStr}</div>
                <div className="font-bold text-slate-800">{printTimestamp.timeStr}</div>
              </div>
            </div>
          </div>

          {/* Info strip */}
          <div className="py-1.5 px-0.5 flex items-center justify-between text-[11px] text-slate-600 border-b border-slate-200 mb-2">
            <span>
              สังกัด: <strong className="text-slate-900">สนาม {page.club}</strong>{" "}
              (เฉพาะสมาชิกที่ยังไม่ได้ลงทะเบียน)
            </span>
            {page.items.length > 0 && (
              <span className="font-mono text-[10.5px]">
                ลำดับที่ {page.startIndex} - {page.startIndex + page.items.length - 1} จาก{" "}
                {page.unregisteredCount} ท่าน
              </span>
            )}
          </div>

          {/* 5-Column Unregistered Members Table */}
          <table className="w-full text-[11.5px] border-collapse">
            <thead>
              <tr
                className="text-white text-left font-bold"
                style={{ backgroundColor: page.theme.headerBg }}
              >
                <th className="py-2 px-1.5 text-center w-14 border border-slate-300">
                  ลำดับ
                </th>
                <th className="py-2 px-3 border border-slate-300">
                  ชื่อจริง
                </th>
                <th className="py-2 px-2 text-center w-24 border border-slate-300">
                  ชื่อเล่น
                </th>
                <th className="py-2 px-2 text-center w-32 border border-slate-300">
                  เบอร์โทร
                </th>
                <th className="py-2 px-3 w-40 border border-slate-300">
                  หมายเหตุ
                </th>
              </tr>
            </thead>
            <tbody>
              {page.items.length > 0 ? (
                page.items.map((member, rIdx) => {
                  const rowNum = page.startIndex + rIdx;
                  const noteText = memberNotes[getNoteKey(member)] || "";
                  return (
                    <tr
                      key={member.id || `${page.club}_${rowNum}`}
                      className={`border-b border-slate-300 ${
                        rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                      }`}
                    >
                      <td className="pt-1.5 pb-2.5 px-1.5 text-center font-bold font-mono text-slate-600 border-x border-slate-200 align-middle">
                        {rowNum}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-3 border-r border-slate-200 align-middle">
                        <span className="font-bold text-slate-900 block leading-snug">
                          {member.name || "-"}
                        </span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2 text-center border-r border-slate-200 align-middle">
                        <span className="font-semibold text-slate-800 block leading-snug">
                          {member.nickname || "-"}
                        </span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2 text-center font-mono text-slate-800 text-[11px] border-r border-slate-200 align-middle whitespace-nowrap">
                        {member.phone ? formatPhoneNumber(member.phone) : "-"}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2.5 border-r border-slate-200 align-middle">
                        <span className="text-[11px] text-slate-700 block leading-snug min-h-[16px]">
                          {noteText}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="py-16 text-center text-emerald-700 font-bold text-sm border border-slate-200 bg-emerald-50/50"
                  >
                    🎉 สมาชิกสนาม {page.club} ลงทะเบียนครบทุกท่านแล้ว! (ไม่มีผู้ค้างสมัคร)
                  </td>
                </tr>
              )}
            </tbody>
            {page.items.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                  <td
                    colSpan={5}
                    className="pt-2 pb-2.5 px-3 text-right text-slate-900 text-[11px] border-x border-b border-slate-300"
                  >
                    {page.clubTotalPages > 1 ? (
                      <span>
                        หน้านี้ {page.items.length} ท่าน • รวมสมาชิกสนาม {page.club} ที่ยังไม่สมัครทั้งหมด{" "}
                        <strong className="text-rose-700 font-mono text-xs">
                          {page.unregisteredCount}
                        </strong>{" "}
                        ท่าน (จากสมาชิกทั้งหมด {page.totalInClub} ท่าน)
                      </span>
                    ) : (
                      <span>
                        รวมสมาชิกสนาม {page.club} ที่ยังไม่สมัครทั้งหมด{" "}
                        <strong className="text-rose-700 font-mono text-xs">
                          {page.unregisteredCount}
                        </strong>{" "}
                        ท่าน (สมัครแล้ว {page.registeredCount} / {page.totalInClub} ท่าน)
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Bottom A4 Sheet Footer */}
        <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-400 font-mono">
          <span>
            Triple T Form • รายงานสมาชิกที่ยังไม่สมัคร (สนาม {page.club})
          </span>
          <span>
            หน้า {page.clubPageIndex} / {page.clubTotalPages}
          </span>
        </div>
      </>
    );
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-1 sm:p-4"
      onClick={onClose}
    >
      {/* Print-specific styles */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .unreg-print-root, .unreg-print-root * {
            visibility: visible;
          }
          .unreg-print-root {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
          }
          .unreg-a4-sheet {
            page-break-after: always !important;
            break-after: page !important;
            transform: none !important;
            position: static !important;
            width: 210mm !important;
            min-height: 297mm !important;
            margin: 0 auto !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div
        className="relative bg-slate-900 rounded-2xl sm:rounded-3xl border border-white/15 shadow-2xl w-full max-w-5xl max-h-[96vh] flex flex-col overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ========================================================= */}
        {/* STICKY TOP TOOLBAR                                        */}
        {/* ========================================================= */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-3 sm:px-6 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-20">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-400 shrink-0">
              <UserX className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-white truncate">
                  สมาชิกที่ยังไม่สมัคร
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono">
                  ยังไม่สมัคร {activeClubStats.unregisteredCount} / {activeClubStats.total} ท่าน
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono truncate">
                {printTimestamp.fullStr}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 shrink-0">
            {/* Zoom toggle */}
            <button
              type="button"
              onClick={() => setZoomMode(zoomMode === "fit" ? "actual" : "fit")}
              className={`py-1.5 px-2 sm:px-2.5 rounded-xl border text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer ${
                zoomMode === "fit"
                  ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/20"
                  : "bg-indigo-600/30 text-indigo-300 border-indigo-500/50"
              }`}
              title={zoomMode === "fit" ? "ขยายขนาดจริง 100%" : "ย่อให้พอดีจอ"}
            >
              <span>🔍</span>
              <span className="text-[11px]">{zoomMode === "fit" ? "พอดีจอ" : "100%"}</span>
            </button>

            {/* Optional Remarks Editor Toggle */}
            <button
              type="button"
              onClick={() => setShowNotesEditor((prev) => !prev)}
              className={`py-1.5 px-2.5 rounded-xl border text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer ${
                showNotesEditor
                  ? "bg-amber-500 text-slate-950 border-amber-400"
                  : "bg-white/10 hover:bg-white/15 text-slate-200 border-white/15"
              }`}
              title="พิมพ์หมายเหตุเพิ่มเติมก่อนส่งรูปเข้า LINE"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>หมายเหตุ</span>
            </button>

            {/* PRIMARY: Share to LINE as Image */}
            <button
              type="button"
              onClick={handlePrimaryLineShare}
              disabled={isProcessing}
              className="py-1.5 px-3 sm:px-4 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white font-extrabold text-xs flex items-center space-x-1.5 shadow-lg shadow-emerald-950/60 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              title="แชร์รายงานเป็นรูปภาพเข้า LINE ทันที"
            >
              {isProcessing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>แชร์เข้า LINE</span>
            </button>

            {/* Download Image */}
            <button
              type="button"
              onClick={() =>
                a4Pages.length === 1
                  ? handleDownloadSinglePage(a4Pages[0])
                  : handleShareMergedImage(true)
              }
              disabled={isProcessing}
              className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
              title="บันทึกรูปภาพลงเครื่อง"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">บันทึกรูป</span>
            </button>

            {/* Print PDF */}
            <button
              type="button"
              onClick={() => window.print()}
              disabled={isProcessing}
              className="py-1.5 px-2 sm:px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer"
              title="พิมพ์หรือ Save PDF"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">พิมพ์</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CLUB SEPARATION SWITCHER BAR (แยก สงสพัท / โรตารี่)       */}
        {/* ========================================================= */}
        <div className="bg-slate-900/95 px-3 sm:px-6 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center flex-wrap gap-2">
            <span className="text-[11px] font-bold text-slate-400 mr-1">
              เลือกสนาม:
            </span>
            {breakdown.clubs.map((club) => {
              const clubData = breakdown.byClub[club] || {
                total: 0,
                registeredCount: 0,
                unregisteredCount: 0
              };
              const isSelected = selectedClubView === club;
              const theme = getClubTheme(club);

              return (
                <button
                  key={club}
                  type="button"
                  onClick={() => setSelectedClubView(club)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center space-x-2 cursor-pointer ${
                    isSelected
                      ? `${theme.pillActiveBg} shadow-md`
                      : "bg-slate-800/80 text-slate-300 border-white/10 hover:bg-slate-800"
                  }`}
                >
                  <span>⛳ สนาม {club}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    ยังไม่สมัคร {clubData.unregisteredCount}
                  </span>
                </button>
              );
            })}

            {breakdown.clubs.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedClubView("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center space-x-1.5 cursor-pointer ${
                  selectedClubView === "ALL"
                    ? "bg-amber-500 text-slate-950 border-amber-400 shadow-md"
                    : "bg-slate-800/80 text-slate-300 border-white/10 hover:bg-slate-800"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>ทุกสนาม (แยกแผ่น)</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    selectedClubView === "ALL"
                      ? "bg-slate-950/20 text-slate-950"
                      : "bg-white/10 text-slate-200"
                  }`}
                >
                  {breakdown.totalUnregistered}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center space-x-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center space-x-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                สมัครแล้ว{" "}
                <strong className="text-emerald-300 font-mono">
                  {activeClubStats.registeredCount}
                </strong>
              </span>
            </span>
            <span className="inline-flex items-center space-x-1">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span>
                ทั้งหมด{" "}
                <strong className="text-white font-mono">
                  {activeClubStats.total}
                </strong>{" "}
                ท่าน
              </span>
            </span>
          </div>
        </div>

        {/* Optional Inline Remarks Editor Drawer */}
        {showNotesEditor && (
          <div className="bg-slate-950 border-b border-amber-500/30 px-4 sm:px-6 py-3 shrink-0 max-h-56 overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-bold text-amber-300 flex items-center space-x-1.5">
                <Edit3 className="w-3.5 h-3.5" />
                <span>
                  ใส่หมายเหตุเพิ่มเติมในรายงาน (จะแสดงในคอลัมน์ "หมายเหตุ" ของรูปภาพทันที)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowNotesEditor(false)}
                className="text-xs text-slate-400 hover:text-white px-2 py-0.5 rounded bg-white/5"
              >
                ซ่อน
              </button>
            </div>

            {activeMembersForNotes.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                ไม่มีรายชื่อสมาชิกที่ยังไม่สมัครในสนามที่เลือก
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {activeMembersForNotes.map((m) => (
                  <div
                    key={getNoteKey(m)}
                    className="flex items-center space-x-2 bg-slate-900 border border-white/10 rounded-xl px-2.5 py-1.5"
                  >
                    <span className="text-[11px] font-mono text-slate-400 w-6 text-right shrink-0">
                      {m._clubIndex}.
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">
                        {m.name}{" "}
                        {m.nickname && (
                          <span className="text-amber-300 font-normal">
                            ({m.nickname})
                          </span>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={memberNotes[getNoteKey(m)] || ""}
                      onChange={(e) => handleNoteChange(m, e.target.value)}
                      placeholder="เช่น ติดธุระ / โทรตามแล้ว"
                      className="w-36 sm:w-44 px-2 py-1 rounded-lg bg-slate-950 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Processing Banner */}
        {isProcessing && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex items-center justify-center space-x-2 animate-pulse shrink-0">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>{progressText || "กำลังสร้างภาพรายงาน..."}</span>
          </div>
        )}

        {/* Toast Banner */}
        {toastMessage && !isProcessing && (
          <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-center space-x-2 shrink-0">
            <Check className="w-4 h-4" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* ========================================================= */}
        {/* A4 SHEET PREVIEW CONTAINER                                */}
        {/* ========================================================= */}
        <div
          ref={containerRef}
          className="unreg-print-root flex-1 overflow-y-auto px-1 sm:px-6 py-4 sm:py-6 bg-slate-950/75 flex flex-col items-center space-y-5 sm:space-y-8"
        >
          {a4Pages.map((page) => (
            <div key={page.pageNumber} className="w-full flex flex-col items-center">
              {/* Per-Page Header Pill & Direct LINE Share */}
              <div className="mb-2 w-full max-w-[794px] px-1 sm:px-2 flex flex-wrap items-center justify-between gap-2">
                <div
                  className="px-3 py-1 rounded-full text-xs font-bold border flex items-center space-x-2 shadow-sm"
                  style={{
                    backgroundColor: "rgba(15, 23, 42, 0.85)",
                    borderColor: page.theme.headerBg,
                    color: "#ffffff"
                  }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: page.theme.headerBg }}
                  />
                  <span>
                    สนาม {page.club} — หน้า {page.clubPageIndex}/{page.clubTotalPages} (
                    {page.items.length} รายชื่อ)
                  </span>
                </div>

                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleShareSinglePage(page)}
                    disabled={isProcessing}
                    className="py-1 px-2.5 rounded-lg bg-[#06C755]/20 hover:bg-[#06C755]/35 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
                    title="แชร์แผ่นนี้เข้า LINE เป็นรูปภาพ"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>แชร์แผ่นนี้เข้า LINE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSinglePage(page)}
                    disabled={isProcessing}
                    className="py-1 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 text-[11px] font-bold flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
                    title="บันทึกรูปภาพแผ่นนี้"
                  >
                    <Download className="w-3 h-3" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>

              {/* Scaled A4 Sheet */}
              <div className="w-full flex justify-center pb-2 overflow-x-auto">
                <div
                  style={{
                    width: `${794 * scale}px`,
                    height: `${1123 * scale}px`,
                    position: "relative",
                    overflow: "hidden",
                    boxShadow:
                      "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)",
                    borderRadius: "6px"
                  }}
                  className="shrink-0"
                >
                  <div
                    id={`unreg-a4-page-${page.pageNumber}`}
                    className="unreg-a4-sheet bg-white text-slate-900 p-6 flex flex-col justify-between"
                    style={{
                      width: "794px",
                      height: "1123px",
                      minHeight: "1123px",
                      transform: `scale(${scale})`,
                      transformOrigin: "top left",
                      position: "absolute",
                      top: 0,
                      left: 0,
                      boxSizing: "border-box"
                    }}
                  >
                    {renderPageContent(page)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* ========================================================= */}
        {/* BOTTOM BAR                                                */}
        {/* ========================================================= */}
        <div className="bg-slate-950 px-3 sm:px-6 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 shrink-0">
          <div className="flex items-center space-x-2 text-slate-400">
            <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              แสดงรายงานทั้งหมด <strong className="text-white">{a4Pages.length}</strong>{" "}
              แผ่น ({activeClubStats.unregisteredCount} รายชื่อที่ยังไม่สมัคร)
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-semibold flex items-center space-x-1.5 transition-all cursor-pointer"
          >
            {copiedText ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">คัดลอกข้อความสรุปแล้ว</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>คัดลอกข้อความสรุป</span>
              </>
            )}
          </button>
        </div>

        {/* ========================================================= */}
        {/* MULTI-PAGE LINE SHARE OPTIONS DIALOG                      */}
        {/* ========================================================= */}
        {showShareOptions && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowShareOptions(false)}
          >
            <div
              className="w-full max-w-md bg-slate-900 border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-xl bg-[#06C755]/20 border border-[#06C755]/40 flex items-center justify-center text-[#06C755]">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm sm:text-base">
                      เลือกวิธีแชร์รูปเข้า LINE
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      รายงานนี้มีทั้งหมด {a4Pages.length} แผ่น
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShareOptions(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                {/* Option 1: Share Separated Pages */}
                <button
                  type="button"
                  onClick={handleShareSeparatedImages}
                  className="w-full p-4 rounded-2xl bg-[#06C755]/15 hover:bg-[#06C755]/25 border border-[#06C755]/50 text-left transition-all space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-sm text-emerald-300">
                      💬 แชร์แยก {a4Pages.length} รูปเข้า LINE (คมชัดสุด)
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#06C755] text-white">
                      แนะนำ
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    ส่งรูป A4 แยกทีละแผ่น (01 - {String(a4Pages.length).padStart(2, "0")}) ตัวหนังสือใหญ่ชัดเจน อ่านง่ายในมือถือ
                  </p>
                </button>

                {/* Option 2: Share 1 Merged Long Image */}
                <button
                  type="button"
                  onClick={() => handleShareMergedImage(false)}
                  className="w-full p-4 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-left transition-all space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center space-x-2">
                    <ArrowDown className="w-4 h-4 text-indigo-300" />
                    <span className="font-extrabold text-sm text-indigo-200">
                      แชร์รวมเป็น 1 รูปยาวต่อเนื่องเข้า LINE
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    รวมทุกแผ่นเรียงต่อกันเป็นรูปเดียว ป้องกัน LINE ส่งรูปสลับลำดับ
                  </p>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
