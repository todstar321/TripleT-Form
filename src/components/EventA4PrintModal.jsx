import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  X,
  Printer,
  Download,
  Share2,
  Copy,
  Check,
  FileSpreadsheet,
  Building2,
  Users,
  HeartHandshake,
  Calendar,
  Clock,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Layers,
  ArrowDown,
  Send
} from "lucide-react";
import html2canvas from "html2canvas";

const THAI_MONTHS_FULL = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

function getThaiA4ExtractionTime(d = new Date()) {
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

// 20 rows per page guarantees 20 rows + 2 total rows fits cleanly into 1123px A4 height without cut off
const ROWS_PER_PAGE = 20;
// 18 rows per page for shirt summary leaves clean room for the size/gender breakdown card at bottom
const SHIRT_ROWS_PER_PAGE = 18;
const SHIRT_SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];

function sortShirtSizeEntries(sizeMap) {
  return Object.entries(sizeMap)
    .map(([size, count]) => ({ size, count }))
    .sort((a, b) => {
      const idxA = SHIRT_SIZE_ORDER.indexOf(a.size.toUpperCase());
      const idxB = SHIRT_SIZE_ORDER.indexOf(b.size.toUpperCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.size.localeCompare(b.size, "en");
    });
}

function formatShirtSizeBreakdown(entries) {
  if (!entries || entries.length === 0) return "-";
  return entries.map((e) => `${e.size}(${e.count})`).join(", ");
}

function getSponsorTimestampMs(s) {
  if (!s) return Number.MAX_SAFE_INTEGER;
  if (s.createdAt) {
    const parsed = Date.parse(s.createdAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (typeof s.id === "string") {
    const match = s.id.match(/^sp_(\d+)_/);
    if (match) {
      const ms = Number(match[1]);
      if (!Number.isNaN(ms)) return ms;
    }
  }
  if (s.timestamp) {
    const parsed = Date.parse(s.timestamp);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Number.MAX_SAFE_INTEGER;
}

function sortSponsorsForReport(list) {
  return [...(list || [])].sort((a, b) => {
    const isCashA = a?.sponsorType === "cash" || Number(a?.amount) > 0;
    const isCashB = b?.sponsorType === "cash" || Number(b?.amount) > 0;

    // 1. สนับสนุนเป็นจำนวนเงินอยู่ด้านบน สนับสนุนสิ่งของอยู่ด้านล่าง
    if (isCashA !== isCashB) return isCashA ? -1 : 1;

    // 2. เงินสดเรียงจากจำนวนเงินมากไปน้อย
    if (isCashA && isCashB) {
      const amountDiff = (Number(b?.amount) || 0) - (Number(a?.amount) || 0);
      if (amountDiff !== 0) return amountDiff;
    }

    // 3. จำนวนเงินเท่ากัน หรือเป็นสิ่งของ ให้เรียงจากผู้ลงทะเบียนสนับสนุนก่อนขึ้นก่อน
    const timeDiff = getSponsorTimestampMs(a) - getSponsorTimestampMs(b);
    if (timeDiff !== 0) return timeDiff;

    return (a?.name || "").localeCompare(b?.name || "", "th");
  });
}

export default function EventA4PrintModal({
  isOpen,
  onClose,
  registrations = [],
  sponsors = [],
  eventConfig = {},
  autoSendTelegram = false,
  isDirectPrintView = false
}) {
  if (!isOpen && !isDirectPrintView) return null;

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [copiedText, setCopiedText] = useState(false);
  const [printTimestamp, setPrintTimestamp] = useState(() => getThaiA4ExtractionTime());
  const [zoomMode, setZoomMode] = useState("fit"); // 'fit' | 'actual'
  const [showShareModal, setShowShareModal] = useState(false);
  const [preparedShareData, setPreparedShareData] = useState(null); // { files, pageFiles, title, text, reason }
  const [readyShareTab, setReadyShareTab] = useState("topics"); // 'topics' | 'batches'
  const [sharedBatchKeys, setSharedBatchKeys] = useState({});
  const [shareErrorMsg, setShareErrorMsg] = useState("");

  // Ref for scroll container to calculate mobile scale
  const containerRef = useRef(null);
  const [containerWidth, setContainerWidth] = useState(
    typeof window !== "undefined" ? window.innerWidth : 800
  );

  // Refresh timestamp when opened & measure container width
  useEffect(() => {
    if (!isOpen) {
      setPreparedShareData(null);
      setSharedBatchKeys({});
      setShareErrorMsg("");
      return;
    }
    setPrintTimestamp(getThaiA4ExtractionTime());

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
  }, [isOpen]);

  // Auto-trigger Telegram send if requested by caller
  useEffect(() => {
    if (isOpen && autoSendTelegram) {
      const timer = setTimeout(() => {
        handleShareToTelegramSeparated();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [isOpen, autoSendTelegram]);

  // Responsive scale factor: snug fit to screen on mobile, 1.0 on large screens
  const scale = useMemo(() => {
    if (zoomMode === "actual") return 1;
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const margin = isMobile ? 8 : 32;
    const available = Math.max(280, containerWidth - margin);
    return Math.min(1, available / 794);
  }, [containerWidth, zoomMode]);

  // Sort registrations by ticket number
  const sortedRegistrations = useMemo(() => {
    return [...registrations].sort((a, b) => {
      const numA = parseInt((a.ticketNo || "").replace(/\D/g, ""), 10) || 0;
      const numB = parseInt((b.ticketNo || "").replace(/\D/g, ""), 10) || 0;
      return numA - numB;
    });
  }, [registrations]);

  // Consolidated sponsors list (including excess registration payments if not already added)
  const consolidatedSponsorsList = useMemo(() => {
    const list = [...(sponsors || [])];
    const seenExcessTickets = new Set();
    list.forEach((s) => {
      if (s.id && typeof s.id === "string" && s.id.startsWith("reg_excess_")) {
        seenExcessTickets.add(s.id.replace("reg_excess_", ""));
      }
      if (s.source === "registration_excess" || s.source === "เงินสนับสนุนพร้อมลงทะเบียน") {
        if (s.ticketNo) seenExcessTickets.add(s.ticketNo);
      }
    });

    (registrations || []).forEach((r) => {
      const paid = Number(r.paidAmount || 0);
      const fee = Number(r.amount || 500);
      if (paid > fee && !seenExcessTickets.has(r.ticketNo)) {
        const excess = paid - fee;
        seenExcessTickets.add(r.ticketNo);
        list.unshift({
          id: `reg_excess_${r.ticketNo}`,
          ticketNo: r.ticketNo,
          name: r.name,
          nickname: r.nickname || "",
          phone: r.phone || "",
          club: r.club || "สงสพัท",
          organization: r.regType === "member" ? `สมาชิก${r.club || "สงสพัท"}` : (r.club || "แขกผู้มีเกียรติ"),
          sponsorType: "cash",
          amount: excess,
          itemName: "",
          itemQuantity: "",
          itemNote: "",
          source: "เงินสนับสนุนพร้อมลงทะเบียน",
          createdAt: r.createdAt || r.timestamp || ""
        });
      }
    });

    return sortSponsorsForReport(list);
  }, [sponsors, registrations]);

  // Helper to extract registration payment information:
  // 500: blue bold, 250: blue normal, ฟรี: red normal
  // Excess payment goes to sponsorship, registration is capped at fee!
  const getAttendeePaymentInfo = (row) => {
    const isFree = Boolean(
      row?.isFree === true ||
      row?.paymentStatus === "free" ||
      row?.status === "free"
    );

    const fee =
      row?.amount !== undefined && row?.amount !== null && !isNaN(Number(row?.amount))
        ? Number(row.amount)
        : 500;

    if (isFree || fee === 0) {
      return {
        isFree: true,
        text: "ฟรี",
        amount: 0,
        className: "text-red-600 font-normal"
      };
    }

    const rawPaid = Number(row?.paidAmount);
    // If paidAmount is specified and less than fee (e.g. partial payment), use it;
    // if paidAmount >= fee (e.g. 1500 where 1000 is sponsor), registration fee is capped at fee (500)!
    const finalAmount = (!isNaN(rawPaid) && rawPaid > 0 && rawPaid < fee) ? rawPaid : fee;

    let fontClass = "text-blue-700 font-mono";
    if (finalAmount === 500) {
      fontClass += " font-bold";
    } else if (finalAmount === 250) {
      fontClass += " font-normal";
    } else {
      fontClass += " font-normal";
    }

    return {
      isFree: false,
      text: finalAmount.toLocaleString(),
      amount: finalAmount,
      className: fontClass
    };
  };

  // Helper to extract sponsorship information for an attendee
  const getAttendeeSponsorInfo = (row) => {
    if (!row) return { hasSponsor: false, cashAmount: 0, items: [] };

    const norm = (s) => (s || "").replace(/[\u0e4c\s]/g, "").toLowerCase();
    const rowNormName = norm(row.name);
    const rowCleanPhone = (row.phone || "").replace(/\D/g, "");
    const rowTicket = (row.ticketNo || "").trim().toLowerCase();

    const matched = consolidatedSponsorsList.filter((s) => {
      if (!s) return false;
      if (s.ticketNo && s.ticketNo.toLowerCase() === rowTicket) return true;
      if (s.id && typeof s.id === "string" && s.id.includes(rowTicket)) return true;
      if (rowCleanPhone && s.phone && s.phone.replace(/\D/g, "") === rowCleanPhone) return true;
      if (rowNormName && norm(s.name) === rowNormName) return true;
      return false;
    });

    let cashTotal = 0;
    const items = [];
    const seenIds = new Set();

    matched.forEach((s) => {
      if (s.id && seenIds.has(s.id)) return;
      if (s.id) seenIds.add(s.id);

      if (s.sponsorType === "cash" || Number(s.amount) > 0) {
        cashTotal += Number(s.amount) || 0;
      } else if (s.sponsorType === "item" || s.itemName) {
        const itemDesc = s.itemQuantity ? `${s.itemName} (${s.itemQuantity})` : s.itemName;
        if (itemDesc) items.push(itemDesc);
      }
    });

    const rawPaid = Number(row.paidAmount || 0);
    const rawFee = Number(row.amount || 500);
    if (rawPaid > rawFee) {
      const excess = rawPaid - rawFee;
      const alreadyIncluded = matched.some(
        (s) => s.source === "registration_excess" || s.source === "เงินสนับสนุนพร้อมลงทะเบียน" || (s.id && s.id.startsWith("reg_excess_"))
      );
      if (!alreadyIncluded) {
        cashTotal += excess;
      }
    }

    const hasSponsor = cashTotal > 0 || items.length > 0;
    return {
      hasSponsor,
      cashAmount: cashTotal,
      items
    };
  };

  // Helper to find member information by name
  const findMemberInfo = (searchName) => {
    if (!searchName || typeof searchName !== "string") return null;
    const clean = searchName.trim().toLowerCase();
    if (!clean || clean === "-" || clean === "ไม่มี") return null;

    const membersList = eventConfig?.members || [];

    // 1. Exact match on member name
    let match = membersList.find((m) => (m.name || "").trim().toLowerCase() === clean);
    if (match) return match;

    // 2. Contains match
    match = membersList.find((m) => {
      const mName = (m.name || "").trim().toLowerCase();
      return mName && (clean.includes(mName) || mName.includes(clean));
    });
    if (match) return match;

    // 3. Match in registrations
    match = registrations.find((r) => (r.name || "").trim().toLowerCase() === clean);
    if (match) return match;

    match = registrations.find((r) => {
      const rName = (r.name || "").trim().toLowerCase();
      return rName && (clean.includes(rName) || rName.includes(clean));
    });
    return match || null;
  };

  // Helper to format recommender name and nickname
  const formatRecommenderDisplay = (recName) => {
    if (!recName || recName === "-" || recName === "ไม่มี") return "-";
    if (/\(.*?\)/.test(recName)) {
      return recName;
    }
    const cleanName = recName.trim();
    const member = findMemberInfo(cleanName);
    if (member && member.nickname) {
      return `${member.name} (${member.nickname})`;
    }
    return cleanName;
  };

  // 1. Group Data into Categories
  const cat1Items = sortedRegistrations;
  const cat2Items = useMemo(() => {
    return sortedRegistrations.filter((r) => (r.club || "สงสพัท").includes("สงสพัท"));
  }, [sortedRegistrations]);
  const cat3Items = useMemo(() => {
    return sortedRegistrations.filter((r) => (r.club || "").includes("โรตารี่"));
  }, [sortedRegistrations]);

  // แขกรับเชิญและแขกผู้มีเกียรติ (ไม่ใช่สมาชิกแฟนที่ลงทะเบียน)
  const guestItems = useMemo(() => {
    return sortedRegistrations.filter((r) => {
      if (r.regType === "guest" || r.regType === "แขก" || r.regType === "บุคคลทั่วไป/แขก") return true;
      if (r.regType && r.regType !== "member" && r.regType !== "สมาชิก") return true;
      if (r.recommender && r.recommender.trim() && r.recommender.trim() !== "-") {
        const isOfficialMember = (eventConfig?.members || []).some(
          (m) => (m.name || "").trim().toLowerCase() === (r.name || "").trim().toLowerCase()
        );
        if (!isOfficialMember) return true;
      }
      return false;
    });
  }, [sortedRegistrations, eventConfig]);

  // สรุปสมาชิกที่เชิญแขกรับเชิญมา เรียงจากมากสุดไปน้อยสุด
  const inviterSummaryList = useMemo(() => {
    const map = new Map();

    guestItems.forEach((guest) => {
      const rawInviter = guest.recommender || guest.recommenderName || guest.inviter || "";
      const cleanInviter = rawInviter.trim();
      if (!cleanInviter || cleanInviter === "-" || cleanInviter === "ไม่มี") return;

      const baseName = cleanInviter.replace(/\s*\(.*?\)\s*/g, "").trim();
      const member = findMemberInfo(baseName || cleanInviter);

      const key = member ? member.name : (baseName || cleanInviter);
      const displayName = member ? member.name : (baseName || cleanInviter);
      const nickname = member?.nickname || "";
      const club = member?.club || guest.club || "สงสพัท";

      if (!map.has(key)) {
        map.set(key, {
          inviterName: displayName,
          inviterNickname: nickname,
          club: club,
          guests: []
        });
      }

      map.get(key).guests.push({
        ticketNo: guest.ticketNo || "",
        name: guest.name,
        nickname: guest.nickname || "",
        phone: guest.phone || "",
        club: guest.club || club
      });
    });

    const list = Array.from(map.values()).map((item) => ({
      ...item,
      count: item.guests.length
    }));

    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.inviterName.localeCompare(b.inviterName, "th");
    });

    return list;
  }, [guestItems, eventConfig, registrations]);

  // Dynamic Chunking for Inviter Summary pages based on actual A4 pixel height (~877px tbody available)
  const chunkInviterSummary = (items) => {
    if (!items || items.length === 0) return [[]];
    const chunks = [];
    let currentChunk = [];
    let currentHeightPx = 0;
    const MAX_TBODY_HEIGHT_PX = 840; // Leaves ~37px clean breathing room above bottom footer

    for (const item of items) {
      const guestCount = Math.max(1, item.guests?.length || 1);
      // Measured row height: ~18px row padding/border + ~17px per guest line (min 36px for single-guest badge row)
      const estimatedRowHeightPx = Math.max(36, 18 + guestCount * 17);

      if (currentChunk.length > 0 && currentHeightPx + estimatedRowHeightPx > MAX_TBODY_HEIGHT_PX) {
        chunks.push(currentChunk);
        currentChunk = [item];
        currentHeightPx = estimatedRowHeightPx;
      } else {
        currentChunk.push(item);
        currentHeightPx += estimatedRowHeightPx;
      }
    }
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }
    return chunks;
  };

  const cat4Items = consolidatedSponsorsList;

  // เสื้อที่ระลึก: ผู้ได้รับสิทธิ์ทั้งหมด + สรุปยอดแยกตามเพศและไซซ์
  const shirtItems = useMemo(() => {
    return sortedRegistrations.filter((r) => Boolean(r.hasShirt));
  }, [sortedRegistrations]);

  const shirtSummary = useMemo(() => {
    const maleMap = {};
    const femaleMap = {};
    const otherMap = {};
    const allMap = {};
    let maleTotal = 0;
    let femaleTotal = 0;
    let otherTotal = 0;
    let received = 0;
    let songCount = 0;
    let rotaryCount = 0;

    shirtItems.forEach((r) => {
      const size = (r.shirtSize || "L").trim().toUpperCase();
      const gender = (r.shirtGender || "ชาย").trim();
      allMap[size] = (allMap[size] || 0) + 1;

      if (gender.includes("หญิง")) {
        femaleTotal++;
        femaleMap[size] = (femaleMap[size] || 0) + 1;
      } else if (gender.includes("ชาย")) {
        maleTotal++;
        maleMap[size] = (maleMap[size] || 0) + 1;
      } else {
        otherTotal++;
        otherMap[size] = (otherMap[size] || 0) + 1;
      }

      if (r.shirtReceived) received++;
      if ((r.club || "").includes("โรตารี่")) {
        rotaryCount++;
      } else {
        songCount++;
      }
    });

    const total = shirtItems.length;
    return {
      total,
      received,
      remaining: Math.max(0, total - received),
      maleTotal,
      femaleTotal,
      otherTotal,
      maleSizes: sortShirtSizeEntries(maleMap),
      femaleSizes: sortShirtSizeEntries(femaleMap),
      otherSizes: sortShirtSizeEntries(otherMap),
      allSizes: sortShirtSizeEntries(allMap),
      songCount,
      rotaryCount
    };
  }, [shirtItems]);

  // 2. Build Multi-Page A4 Array with Chunking (20 items per page, 18 for shirt summary)
  const a4Pages = useMemo(() => {
    const pages = [];

    const addSectionPages = ({
      categoryId,
      categoryTitle,
      categorySubtitle,
      headerColorType, // 'pink' | 'blue' | 'red' | 'purple' | 'indigo' | 'emerald'
      dataType, // 'registration' | 'guest' | 'inviterSummary' | 'sponsor' | 'shirtSummary'
      items,
      rowsPerPage = ROWS_PER_PAGE
    }) => {
      const sectionRegTotal = (dataType === "registration" || dataType === "guest")
        ? items.reduce((sum, r) => sum + getAttendeePaymentInfo(r).amount, 0)
        : 0;

      const sectionSponsorCashTotal = (dataType === "registration" || dataType === "guest")
        ? items.reduce((sum, r) => sum + getAttendeeSponsorInfo(r).cashAmount, 0)
        : (dataType === "sponsor"
            ? items.filter((s) => s.sponsorType === "cash" || Number(s.amount) > 0).reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
            : 0);

      const sectionSponsorItemCount = dataType === "sponsor"
        ? items.filter((s) => s.sponsorType === "item" || (!s.sponsorType && s.itemName)).length
        : 0;

      const totalPagesForSection = Math.ceil(items.length / rowsPerPage) || 1;

      for (let p = 0; p < totalPagesForSection; p++) {
        const pageItems = items.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
        const pageRegTotal = (dataType === "registration" || dataType === "guest")
          ? pageItems.reduce((sum, r) => sum + getAttendeePaymentInfo(r).amount, 0)
          : 0;

        const pageSponsorCashTotal = (dataType === "registration" || dataType === "guest")
          ? pageItems.reduce((sum, r) => sum + getAttendeeSponsorInfo(r).cashAmount, 0)
          : (dataType === "sponsor"
              ? pageItems.filter((s) => s.sponsorType === "cash" || Number(s.amount) > 0).reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
              : 0);

        pages.push({
          pageNumber: pages.length + 1,
          categoryId,
          categoryTitle,
          categorySubtitle,
          headerColorType,
          dataType,
          sectionPageIndex: p + 1,
          sectionTotalPages: totalPagesForSection,
          pageLabel: totalPagesForSection > 1 ? `หน้า ${p + 1}/${totalPagesForSection}` : "หน้า 1/1",
          items: pageItems,
          totalItemsCount: items.length,
          startIndex: p * rowsPerPage + 1,
          sectionRegGrandTotal: sectionRegTotal,
          pageRegTotalAmount: pageRegTotal,
          sectionSponsorCashGrandTotal: sectionSponsorCashTotal,
          pageSponsorCashTotal: pageSponsorCashTotal,
          sectionSponsorItemGrandTotal: sectionSponsorItemCount
        });
      }
    };

    // หมวด 1: ตารางรายชื่อลงทะเบียน (ทุกสังกัด) - สีชมพู
    addSectionPages({
      categoryId: 1,
      categoryTitle: "ตารางรายชื่อลงทะเบียน (ทุกสังกัด)",
      categorySubtitle: "รายชื่อผู้ลงทะเบียนเข้าร่วมกิจกรรมงานสังสรรค์ปีใหม่ (รวมทุกสังกัด)",
      headerColorType: "pink",
      dataType: "registration",
      items: cat1Items
    });

    // หมวด 2: ตารางรายชื่อลงทะเบียน สงสพัท - สีน้ำเงิน
    addSectionPages({
      categoryId: 2,
      categoryTitle: "ตารางรายชื่อลงทะเบียน สโมสรสงสพัท",
      categorySubtitle: "รายชื่อสมาชิกและแขกผู้มีเกียรติ สโมสรสงสพัท",
      headerColorType: "blue",
      dataType: "registration",
      items: cat2Items
    });

    // หมวด 3: ตารางรายชื่อลงทะเบียน โรตารี่ - สีแดง
    addSectionPages({
      categoryId: 3,
      categoryTitle: "ตารางรายชื่อลงทะเบียน สโมสรโรตารี่",
      categorySubtitle: "รายชื่อสมาชิกและแขกผู้มีเกียรติ สโมสรโรตารี่",
      headerColorType: "red",
      dataType: "registration",
      items: cat3Items
    });

    // หมวด 4: ตารางรายชื่อแขกรับเชิญและแขกผู้มีเกียรติ - สีม่วง
    addSectionPages({
      categoryId: 4,
      categoryTitle: "ตารางรายชื่อแขกรับเชิญและแขกผู้มีเกียรติ",
      categorySubtitle: "สรุปรายชื่อแขกรับเชิญและแขกผู้มีเกียรติ (ไม่ใช่สมาชิกแฟนที่ลงทะเบียน)",
      headerColorType: "purple",
      dataType: "guest",
      items: guestItems
    });

    // หมวด 5: ตารางสรุปสมาชิกที่เชิญแขกรับเชิญ - สีคราม
    const inviterChunks = chunkInviterSummary(inviterSummaryList);
    const totalInviterPages = inviterChunks.length || 1;
    let inviterRunningStart = 1;
    for (let p = 0; p < totalInviterPages; p++) {
      const pageItems = inviterChunks[p] || [];
      pages.push({
        pageNumber: pages.length + 1,
        categoryId: 5,
        categoryTitle: "ตารางสรุปสมาชิกที่เชิญแขกรับเชิญ",
        categorySubtitle: "สรุปจำนวนและรายชื่อแขกรับเชิญของสมาชิก (เรียงจากยอดเชิญมากสุดไปน้อยสุด)",
        headerColorType: "indigo",
        dataType: "inviterSummary",
        sectionPageIndex: p + 1,
        sectionTotalPages: totalInviterPages,
        pageLabel: totalInviterPages > 1 ? `หน้า ${p + 1}/${totalInviterPages}` : "หน้า 1/1",
        items: pageItems,
        totalItemsCount: inviterSummaryList.length,
        startIndex: inviterRunningStart
      });
      inviterRunningStart += pageItems.length;
    }

    // หมวด 6: ตารางผู้สนับสนุนกิจกรรม (ทุกสังกัด) - สีชมพู
    addSectionPages({
      categoryId: 6,
      categoryTitle: "ตารางผู้สนับสนุนกิจกรรม (ทุกสังกัด)",
      categorySubtitle: "รายนามผู้มีจิตศรัทธาร่วมสนับสนุนกิจกรรม ทั้งเงินสดและสิ่งของ",
      headerColorType: "pink",
      dataType: "sponsor",
      items: cat4Items
    });

    // หมวด 7: ตารางสรุปเสื้อที่ระลึก (แผ่นสุดท้าย) - สีเขียวอมฟ้า
    addSectionPages({
      categoryId: 7,
      categoryTitle: "ตารางสรุปเสื้อที่ระลึก",
      categorySubtitle: "รายชื่อผู้ได้รับสิทธิ์และสรุปยอดจำนวนเสื้อที่ระลึก แยกตามเพศและไซซ์",
      headerColorType: "emerald",
      dataType: "shirtSummary",
      items: shirtItems,
      rowsPerPage: SHIRT_ROWS_PER_PAGE
    });

    return pages;
  }, [cat1Items, cat2Items, cat3Items, cat4Items, guestItems, inviterSummaryList, shirtItems]);

  // LINE Share Summary Text
  const lineShareSummaryText = useMemo(() => {
    const songCount = cat2Items.length;
    const rotaryCount = cat3Items.length;

    let count500 = 0;
    let count250 = 0;
    let countFree = 0;
    let otherCount = 0;
    let otherAmount = 0;
    let totalRegFee = 0;

    sortedRegistrations.forEach((row) => {
      const payInfo = getAttendeePaymentInfo(row);
      if (payInfo.isFree || payInfo.amount === 0) {
        countFree++;
      } else if (payInfo.amount === 500) {
        count500++;
        totalRegFee += 500;
      } else if (payInfo.amount === 250) {
        count250++;
        totalRegFee += 250;
      } else {
        otherCount++;
        otherAmount += payInfo.amount;
        totalRegFee += payInfo.amount;
      }
    });

    const guestSongCount = guestItems.filter((r) => (r.club || "สงสพัท").includes("สงสพัท")).length;
    const guestRotaryCount = guestItems.filter((r) => (r.club || "").includes("โรตารี่")).length;

    const top3Inviters = inviterSummaryList.slice(0, 3);
    const formatInviterLine = (inv, idx) => {
      let name = (inv.inviterName || "").trim();
      if (/^(นาย|นางสาว|นาง)\s*/.test(name)) {
        name = name.replace(/^(นาย|นางสาว|นาง)\s*/, "คุณ");
      } else if (!name.startsWith("คุณ")) {
        name = `คุณ${name}`;
      }
      const nick = inv.inviterNickname ? ` (${inv.inviterNickname})` : "";
      return `   ${idx + 1}.${name}${nick} (${inv.count} คน)`;
    };

    const cashSponsors = consolidatedSponsorsList.filter(
      (s) => s.sponsorType === "cash" || Number(s.amount) > 0
    );
    const cashSponsorsTotal = cashSponsors.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

    const itemSponsors = consolidatedSponsorsList.filter(
      (s) => s.sponsorType === "item" || (!s.sponsorType && s.itemName)
    );

    const netTotal = totalRegFee + cashSponsorsTotal;

    let shirtTextSection = `------------------------\n`;
    if (shirtSummary.total > 0) {
      shirtTextSection += `👕 สรุปเสื้อที่ระลึก : ${shirtSummary.total} ตัว\n`;
      if (shirtSummary.maleTotal > 0) {
        shirtTextSection += `  - ชาย (${shirtSummary.maleTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.maleSizes)}\n`;
      }
      if (shirtSummary.femaleTotal > 0) {
        shirtTextSection += `  - หญิง (${shirtSummary.femaleTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.femaleSizes)}\n`;
      }
      if (shirtSummary.otherTotal > 0) {
        shirtTextSection += `  - ทั่วไป (${shirtSummary.otherTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.otherSizes)}\n`;
      }
      shirtTextSection += `  - สถานะรับเสื้อ : รับแล้ว ${shirtSummary.received} / คงเหลือ ${shirtSummary.remaining} ตัว\n`;
    } else {
      shirtTextSection += `👕 สรุปเสื้อที่ระลึก : ยังไม่มีผู้ได้รับสิทธิ์\n`;
    }

    return (
      `สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่\n` +
      `${printTimestamp.dateStr}\n` +
      `${printTimestamp.timeStr}\n` +
      `━━━━━━━━━━\n` +
      `📋 สรุปข้อมูลล่าสุด :\n` +
      `• ผู้ลงทะเบียนรวม ${sortedRegistrations.length} ท่าน\n` +
      `  - สโมสรสงสพัท ${songCount} ท่าน\n` +
      `  - สโมสรโรตารี่ ${rotaryCount} ท่าน\n` +
      `       --v---v---v--\n` +
      `• สรุปยอดชำระจาก ${sortedRegistrations.length} ท่าน\n` +
      `  - ชำระ 500 : ${count500} ท่าน (${(count500 * 500).toLocaleString()} บาท)\n` +
      `  - ชำระ 250 : ${count250} ท่าน (${(count250 * 250).toLocaleString()} บาท)\n` +
      `  - เข้างานฟรี : ${countFree} ท่าน\n` +
      (otherCount > 0 ? `  - ชำระอื่นๆ : ${otherCount} ท่าน (${otherAmount.toLocaleString()} บาท)\n` : "") +
      `ยอดเงินรวมทั้งสิ้น ${totalRegFee.toLocaleString()} บาท\n` +
      `------------------------\n` +
      `• แขกรับเชิญ/ผู้มีเกียรติ ${guestItems.length} ท่าน\n` +
      `  - สโมสรสงสพัท ${guestSongCount} ท่าน\n` +
      `  - สโมสรโรตารี่ ${guestRotaryCount} ท่าน\n` +
      `       --v---v---v--\n` +
      `• ผู้เชิญแขกสูงสุด 3 ท่านแรก \n` +
      (top3Inviters.length > 0
        ? top3Inviters.map((inv, idx) => formatInviterLine(inv, idx)).join("\n") + "\n"
        : "   - ไม่มีข้อมูลผู้เชิญแขก\n") +
      `------------------------\n` +
      `• ผู้สนับสนุนกิจกรรม: ${consolidatedSponsorsList.length} ราย\n` +
      `  - ยอดเงิน (${cashSponsors.length} ท่าน)  ${cashSponsorsTotal.toLocaleString()} บาท\n` +
      `  - ของสนับสนุน/ของขวัญ  ${itemSponsors.length} ท่าน\n` +
      `================\n` +
      `สรุปยอดเงินรับสุทธิ\n` +
      `  - เงินลงทะเบียน ${totalRegFee.toLocaleString()} บาท\n` +
      `  - เงินสนับสนุน  ${cashSponsorsTotal.toLocaleString()} บาท\n` +
      `เงินรับสุทธิ ${netTotal.toLocaleString()} บาท\n` +
      shirtTextSection +
      `━━━━━━━━━━\n` +
      `🔗 ตรวจสอบข้อมูลแบบ Real-time:\n` +
      `https://triple-t-form.vercel.app`
    );
  }, [
    printTimestamp,
    sortedRegistrations,
    cat2Items,
    cat3Items,
    guestItems,
    inviterSummaryList,
    consolidatedSponsorsList,
    shirtSummary
  ]);

  // Handle Copy Summary Text
  const handleCopyText = () => {
    navigator.clipboard.writeText(lineShareSummaryText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  // Safely free up Canvas memory for Safari iOS
  const releaseCanvas = (canvas) => {
    if (!canvas) return;
    try {
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, 1, 1);
    } catch (e) {
      // ignore
    }
  };

  // Convert A4 element to Canvas (Cloned at exact 794x1123 for maximum crispness and baseline fidelity)
  const renderA4PageCanvas = async (pageElement, scaleFactor = 2) => {
    if (document.fonts) {
      try {
        await document.fonts.ready;
      } catch (e) {
        // ignore font ready errors
      }
    }

    const offscreenContainer = document.createElement("div");
    offscreenContainer.style.position = "fixed";
    offscreenContainer.style.left = "0";
    offscreenContainer.style.top = "0";
    offscreenContainer.style.width = "794px";
    offscreenContainer.style.height = "1123px";
    offscreenContainer.style.zIndex = "-9999";
    offscreenContainer.style.opacity = "0";
    offscreenContainer.style.pointerEvents = "none";

    const clone = pageElement.cloneNode(true);
    clone.style.transform = "none";
    clone.style.position = "static";
    clone.style.top = "auto";
    clone.style.left = "auto";
    clone.style.width = "794px";
    clone.style.minHeight = "1123px";
    clone.style.height = "1123px";
    clone.style.margin = "0";

    offscreenContainer.appendChild(clone);
    document.body.appendChild(offscreenContainer);

    // Allow browser layout engine to paint and calculate font metrics
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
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
            img { display: inline-block !important; }
            body, table, td, th, span, div { font-family: 'Prompt', 'Plus Jakarta Sans', sans-serif !important; }
          `;
          clonedDoc.head.appendChild(style);
        }
      });
    } finally {
      if (offscreenContainer.parentNode) {
        offscreenContainer.parentNode.removeChild(offscreenContainer);
      }
    }
  };

  // Safely convert an A4 page element into a PNG Blob (retries at lower scale if mobile RAM returns null)
  const renderPageToPngBlob = async (pageElement, preferredScale = 2) => {
    const canvas = await renderA4PageCanvas(pageElement, preferredScale);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    releaseCanvas(canvas);
    if (blob) return blob;

    // Retry at lighter scale if mobile memory was tight
    const retryCanvas = await renderA4PageCanvas(pageElement, 1.2);
    const retryBlob = await new Promise((res) => retryCanvas.toBlob(res, "image/png"));
    releaseCanvas(retryCanvas);
    return retryBlob;
  };

  // Attempt native Web Share immediately; if gesture expired (NotAllowedError) or >10-file limit hit,
  // return { status: "needs_modal" } so the Ready-to-Share modal opens with a fresh user tap!
  const tryOpenNativeShare = async (files, title, text) => {
    if (!files || files.length === 0) return { status: "empty" };
    let canShareAll = false;
    try {
      canShareAll = Boolean(navigator.canShare && navigator.canShare({ files }));
    } catch (e) {
      canShareAll = false;
    }

    if (!canShareAll) {
      let canShareBatch = false;
      try {
        canShareBatch = Boolean(
          files.length > 10 && navigator.canShare && navigator.canShare({ files: files.slice(0, 10) })
        );
      } catch (e) {
        canShareBatch = false;
      }
      return {
        status: "needs_modal",
        reason: canShareBatch ? "batch_limit" : "unsupported"
      };
    }

    try {
      setProgressText("กำลังเปิดหน้าต่างแชร์เข้า LINE...");
      await navigator.share({ title, text, files });
      return { status: "shared" };
    } catch (err) {
      if (err?.name === "AbortError") {
        return { status: "cancelled" };
      }
      console.warn("Native share deferred to fresh-gesture modal:", err);
      return {
        status: "needs_modal",
        reason: err?.name === "NotAllowedError" ? "gesture_expired" : "share_error"
      };
    }
  };

  // Build per-topic header summary text and short badge preview for topic-by-topic LINE sharing
  const getTopicShortStats = (group) => {
    const firstPage = group.pages?.[0];
    if (group.categoryId === 1) {
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      return `รวม ${cat1Items.length} ท่าน • ค่าลงทะเบียน ฿${regTotal.toLocaleString()}`;
    }
    if (group.categoryId === 2) {
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      return `${cat2Items.length} ท่าน • ค่าลงทะเบียน ฿${regTotal.toLocaleString()}`;
    }
    if (group.categoryId === 3) {
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      return `${cat3Items.length} ท่าน • ค่าลงทะเบียน ฿${regTotal.toLocaleString()}`;
    }
    if (group.categoryId === 4) {
      const guestSong = guestItems.filter((r) => (r.club || "สงสพัท").includes("สงสพัท")).length;
      const guestRotary = guestItems.filter((r) => (r.club || "").includes("โรตารี่")).length;
      return `${guestItems.length} ท่าน (สงสพัท ${guestSong} • โรตารี่ ${guestRotary})`;
    }
    if (group.categoryId === 5) {
      return `${inviterSummaryList.length} ท่าน (เชิญแขกรวม ${guestItems.length} คน)`;
    }
    if (group.categoryId === 6) {
      const cashTotal = consolidatedSponsorsList
        .filter((s) => s.sponsorType === "cash" || Number(s.amount) > 0)
        .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
      const itemCnt = consolidatedSponsorsList.filter(
        (s) => s.sponsorType === "item" || (!s.sponsorType && s.itemName)
      ).length;
      return `${consolidatedSponsorsList.length} ราย • เงินสด ฿${cashTotal.toLocaleString()} • ของ ${itemCnt} รายการ`;
    }
    if (group.categoryId === 7) {
      return `${shirtSummary.total} ตัว (ชาย ${shirtSummary.maleTotal} • หญิง ${shirtSummary.femaleTotal} | รับแล้ว ${shirtSummary.received})`;
    }
    return `${firstPage?.totalItemsCount || 0} รายการ`;
  };

  const buildTopicSummaryText = (group, topicIndex, totalTopics) => {
    const firstPage = group.pages?.[0];
    const lastPage = group.pages?.[group.pages.length - 1];
    const startPad = String(firstPage?.pageNumber || 1).padStart(2, "0");
    const endPad = String(lastPage?.pageNumber || startPad).padStart(2, "0");
    const pageRangeText =
      group.pages.length > 1
        ? `${group.pages.length} แผ่น (แผ่นที่ ${startPad} - ${endPad})`
        : `1 แผ่น (แผ่นที่ ${startPad})`;

    const iconMap = {
      1: "📋",
      2: "🔵",
      3: "🔴",
      4: "🟣",
      5: "🏆",
      6: "🎁",
      7: "👕"
    };
    const icon = iconMap[group.categoryId] || "📄";
    let detailLines = "";

    if (group.categoryId === 1) {
      let c500 = 0;
      let c250 = 0;
      let cFree = 0;
      let totalFee = 0;
      cat1Items.forEach((row) => {
        const p = getAttendeePaymentInfo(row);
        if (p.isFree || p.amount === 0) cFree++;
        else if (p.amount === 500) { c500++; totalFee += 500; }
        else if (p.amount === 250) { c250++; totalFee += 250; }
        else totalFee += p.amount;
      });
      detailLines =
        `• ผู้ลงทะเบียนรวม ${cat1Items.length} ท่าน\n` +
        `  - สโมสรสงสพัท ${cat2Items.length} ท่าน\n` +
        `  - สโมสรโรตารี่ ${cat3Items.length} ท่าน\n` +
        `• ชำระ 500: ${c500} ท่าน | ชำระ 250: ${c250} ท่าน | ฟรี: ${cFree} ท่าน\n` +
        `• ยอดเงินลงทะเบียนรวม: ${totalFee.toLocaleString()} บาท\n`;
    } else if (group.categoryId === 2) {
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      const spTotal = firstPage?.sectionSponsorCashGrandTotal || 0;
      detailLines =
        `• สมาชิกและแขก สโมสรสงสพัท รวม ${cat2Items.length} ท่าน\n` +
        `• ยอดเงินลงทะเบียน: ${regTotal.toLocaleString()} บาท\n` +
        (spTotal > 0 ? `• เงินสนับสนุนเพิ่มเติม: ${spTotal.toLocaleString()} บาท\n` : "");
    } else if (group.categoryId === 3) {
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      const spTotal = firstPage?.sectionSponsorCashGrandTotal || 0;
      detailLines =
        `• สมาชิกและแขก สโมสรโรตารี่ รวม ${cat3Items.length} ท่าน\n` +
        `• ยอดเงินลงทะเบียน: ${regTotal.toLocaleString()} บาท\n` +
        (spTotal > 0 ? `• เงินสนับสนุนเพิ่มเติม: ${spTotal.toLocaleString()} บาท\n` : "");
    } else if (group.categoryId === 4) {
      const guestSong = guestItems.filter((r) => (r.club || "สงสพัท").includes("สงสพัท")).length;
      const guestRotary = guestItems.filter((r) => (r.club || "").includes("โรตารี่")).length;
      const regTotal = firstPage?.sectionRegGrandTotal || 0;
      detailLines =
        `• แขกรับเชิญ/ผู้มีเกียรติ รวม ${guestItems.length} ท่าน\n` +
        `  - สโมสรสงสพัท ${guestSong} ท่าน\n` +
        `  - สโมสรโรตารี่ ${guestRotary} ท่าน\n` +
        `• ยอดเงินลงทะเบียนแขก: ${regTotal.toLocaleString()} บาท\n`;
    } else if (group.categoryId === 5) {
      const top3 = inviterSummaryList.slice(0, 3);
      const topLines =
        top3.length > 0
          ? top3
              .map((inv, idx) => {
                let name = (inv.inviterName || "").trim();
                if (/^(นาย|นางสาว|นาง)\s*/.test(name)) {
                  name = name.replace(/^(นาย|นางสาว|นาง)\s*/, "คุณ");
                } else if (!name.startsWith("คุณ")) {
                  name = `คุณ${name}`;
                }
                const nick = inv.inviterNickname ? ` (${inv.inviterNickname})` : "";
                return `  ${idx + 1}. ${name}${nick} (${inv.count} คน)`;
              })
              .join("\n") + "\n"
          : "  - ยังไม่มีข้อมูลผู้เชิญแขก\n";
      detailLines =
        `• สมาชิกที่เชิญแขกรับเชิญทั้งหมด ${inviterSummaryList.length} ท่าน (รวมแขก ${guestItems.length} ท่าน)\n` +
        `• ผู้เชิญสูงสุด 3 อันดับแรก:\n` +
        topLines;
    } else if (group.categoryId === 6) {
      const cashList = consolidatedSponsorsList.filter(
        (s) => s.sponsorType === "cash" || Number(s.amount) > 0
      );
      const cashTotal = cashList.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
      const itemCnt = consolidatedSponsorsList.filter(
        (s) => s.sponsorType === "item" || (!s.sponsorType && s.itemName)
      ).length;
      detailLines =
        `• ผู้สนับสนุนกิจกรรมทั้งหมด ${consolidatedSponsorsList.length} ราย\n` +
        `  - สนับสนุนเงินสด (${cashList.length} ราย): ${cashTotal.toLocaleString()} บาท\n` +
        `  - สนับสนุนสิ่งของ/ของรางวัล: ${itemCnt} รายการ\n`;
    } else if (group.categoryId === 7) {
      detailLines =
        `• ผู้ได้รับสิทธิ์เสื้อที่ระลึกทั้งหมด ${shirtSummary.total} ตัว\n` +
        (shirtSummary.maleTotal > 0
          ? `  - ชาย (${shirtSummary.maleTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.maleSizes)}\n`
          : "") +
        (shirtSummary.femaleTotal > 0
          ? `  - หญิง (${shirtSummary.femaleTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.femaleSizes)}\n`
          : "") +
        (shirtSummary.otherTotal > 0
          ? `  - ทั่วไป (${shirtSummary.otherTotal} ตัว) : ${formatShirtSizeBreakdown(shirtSummary.otherSizes)}\n`
          : "") +
        `  - สถานะรับเสื้อ : รับแล้ว ${shirtSummary.received} / คงเหลือ ${shirtSummary.remaining} ตัว\n`;
    }

    return (
      `${icon} [รายงานที่ ${topicIndex + 1}/${totalTopics}] ${group.categoryTitle}\n` +
      `งานสังสรรค์ปีใหม่ SME FAN 2026\n` +
      `${printTimestamp.dateStr} | ${printTimestamp.timeStr}\n` +
      `━━━━━━━━━━\n` +
      detailLines +
      `📄 เอกสารแนบ: ${pageRangeText}`
    );
  };

  // Share TEXT-ONLY summary synchronously inside a fresh user tap
  const handleShareTextOnly = async (
    textToShare,
    key,
    title = "สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่ SME FAN 2026"
  ) => {
    if (!textToShare) return;
    setShareErrorMsg("");
    try {
      if (navigator.share) {
        await navigator.share({ title, text: textToShare });
        if (key) setSharedBatchKeys((prev) => ({ ...prev, [key]: true }));
      } else {
        window.open(`https://line.me/R/msg/text/?${encodeURIComponent(textToShare)}`, "_blank");
        if (key) setSharedBatchKeys((prev) => ({ ...prev, [key]: true }));
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.warn("Text share fallback to LINE URL:", err);
      window.open(`https://line.me/R/msg/text/?${encodeURIComponent(textToShare)}`, "_blank");
      if (key) setSharedBatchKeys((prev) => ({ ...prev, [key]: true }));
    }
  };

  // Trigger native share synchronously inside a FRESH user tap (0ms delay -> prevents NotAllowedError)
  const handleTriggerPreparedShare = async (
    batchFiles,
    batchKey,
    customTextOrBool = true,
    customTitle = null
  ) => {
    if (!batchFiles || batchFiles.length === 0) return;
    setShareErrorMsg("");
    const title = customTitle || preparedShareData?.title || "สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่ SME FAN 2026";
    const resolvedText =
      typeof customTextOrBool === "string"
        ? customTextOrBool
        : customTextOrBool === true
        ? preparedShareData?.text || lineShareSummaryText
        : "";

    try {
      const payload = resolvedText ? { title, text: resolvedText, files: batchFiles } : { title, files: batchFiles };
      let supportsFiles = false;
      try {
        supportsFiles = Boolean(navigator.canShare && navigator.canShare({ files: batchFiles }));
      } catch (e) {
        supportsFiles = false;
      }

      if (supportsFiles) {
        await navigator.share(payload);
        setSharedBatchKeys((prev) => ({ ...prev, [batchKey]: true }));
      } else if (navigator.share) {
        await navigator.share({ files: batchFiles });
        setSharedBatchKeys((prev) => ({ ...prev, [batchKey]: true }));
      } else {
        setShareErrorMsg("เบราว์เซอร์นี้ไม่รองรับการแชร์ไฟล์โดยตรง กรุณากดปุ่ม 'บันทึกรูปทั้งหมดลงเครื่อง' ด้านล่างแทนครับ");
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.error("Prepared share error:", err);
      setShareErrorMsg(
        batchFiles.length > 10
          ? `อุปกรณ์หรือ LINE ไม่รองรับการส่งพร้อมกัน ${batchFiles.length} รูป (${err?.name || "Error"}) กรุณากดส่งแบบแยกเรื่อง หรือแบ่งชุด (ชุดละไม่เกิน 10 รูป) แทนครับ`
          : `ไม่สามารถเปิดหน้าต่างแชร์ได้ (${err?.message || err?.name || "Error"}) กรุณากดปุ่ม 'บันทึกลงเครื่อง' แทนครับ`
      );
    }
  };

  // Download all prepared files from the Ready-to-Share modal
  const handleDownloadPreparedFiles = async () => {
    const files = preparedShareData?.files || [];
    if (files.length === 0 || isProcessing) return;
    setIsProcessing(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setProgressText(`กำลังบันทึกรูปที่ ${i + 1}/${files.length}...`);
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        await new Promise((r) => setTimeout(r, 350));
      }
      setProgressText("บันทึกรูปภาพครบทุกแผ่นแล้ว!");
      await new Promise((r) => setTimeout(r, 700));
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 1. Share Merged Long Image (1 รูปยาวต่อเนื่อง เรียง 1 -> N ป้องกันเน็ตส่งสลับ)
  const handleShareMergedLongImage = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      // Cap scale so combined canvas height stays safely under iOS Safari's 16,384px limit
      const maxSafeScale = Math.min(1.5, Math.floor((14000 / Math.max(1, a4Pages.length * 1123)) * 100) / 100);
      const safeScale = Math.max(0.85, maxSafeScale);

      const canvases = [];
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังเตรียมแผ่นที่ ${i + 1}/${a4Pages.length} เพื่อรวมเป็นรูปเดียว...`);
        const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
        if (el) {
          const c = await renderA4PageCanvas(el, safeScale);
          canvases.push(c);
        }
      }

      if (canvases.length === 0) return;

      setProgressText("กำลังรวมภาพเรียงต่อกันเป็น 1 รูปยาว...");
      const width = canvases[0].width;
      const totalHeight = canvases.reduce((sum, c) => sum + c.height, 0);

      const mergedCanvas = document.createElement("canvas");
      mergedCanvas.width = width;
      mergedCanvas.height = totalHeight;
      const ctx = mergedCanvas.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, totalHeight);

      let currentY = 0;
      for (let i = 0; i < canvases.length; i++) {
        const c = canvases[i];
        ctx.drawImage(c, 0, currentY);
        currentY += c.height;
        releaseCanvas(c);
      }

      setProgressText("กำลังเตรียมไฟล์รูปภาพส่งเข้า LINE...");
      const blob = await new Promise((res) => mergedCanvas.toBlob(res, "image/png"));
      releaseCanvas(mergedCanvas);
      if (!blob) {
        alert("ไม่สามารถสร้างรูปภาพรวมได้เนื่องจากมีจำนวนหน้ามากเกินความจำของเครื่อง กรุณาใช้แบบ 'แชร์แยกรูป' แทนครับ");
        return;
      }

      const file = new File(
        [blob],
        `A4_รวมทุกหมวด_เรียงหน้า1ถึง${a4Pages.length}_งานสังสรรค์ปีใหม่.png`,
        { type: "image/png" }
      );

      const shareTitle = "สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่ SME FAN 2026";
      const result = await tryOpenNativeShare([file], shareTitle, lineShareSummaryText);
      if (result.status === "needs_modal") {
        setSharedBatchKeys({});
        setShareErrorMsg("");
        setPreparedShareData({
          files: [file],
          title: shareTitle,
          text: lineShareSummaryText,
          reason: result.reason
        });
      }
    } catch (err) {
      console.error("Share merged error:", err);
      alert("เกิดข้อผิดพลาดในการสร้างรูปภาพ: " + (err?.message || "กรุณาลองใหม่อีกครั้ง"));
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 2. Share Separated Images (เตรียมรูปทั้งหมดแล้วเปิดหน้าศูนย์ควบคุมแชร์: ส่งข้อความอย่างเดียว / แยกส่งตามเรื่อง / แบ่งชุด)
  const handleShareSeparatedImages = async (initialTab = "topics") => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const files = [];
      const pageFiles = [];
      // 1.5x scale for >8 pages keeps 1191x1685px crispness while cutting render time & RAM nearly in half
      const renderScale = a4Pages.length > 8 ? 1.5 : 2;

      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังเตรียมรูป A4 แผ่นที่ ${i + 1}/${a4Pages.length}...`);
        const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
        if (el) {
          const blob = await renderPageToPngBlob(el, renderScale);
          if (!blob) continue;
          const cleanTitle = page.categoryTitle.replace(/[\s/\\:]+/g, "_");
          const padNum = String(page.pageNumber).padStart(2, "0");
          const file = new File(
            [blob],
            `${padNum}_แผ่นที่_${page.pageNumber}_${cleanTitle}.png`,
            {
              type: "image/png",
              lastModified: Date.now() + i * 5000
            }
          );
          files.push(file);
          pageFiles.push({ page, file });
        }
      }

      if (files.length === 0) {
        alert("ไม่พบเอกสารสำหรับสร้างรูปภาพ กรุณาลองใหม่อีกครั้ง");
        return;
      }

      const shareTitle = "สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่ SME FAN 2026";
      setSharedBatchKeys({});
      setShareErrorMsg("");
      setReadyShareTab(initialTab);
      setPreparedShareData({
        files,
        pageFiles,
        title: shareTitle,
        text: lineShareSummaryText,
        reason: "hub"
      });
    } catch (err) {
      console.error("Share separated error:", err);
      alert("เกิดข้อผิดพลาดในการเตรียมรูปภาพ: " + (err?.message || "กรุณาลองใหม่อีกครั้ง"));
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 3. Share Single Page (แชร์เฉพาะแผ่นที่เลือกเข้า LINE โดยตรง)
  const handleShareSinglePage = async (page) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      setProgressText(`กำลังเตรียมรูป A4 แผ่นที่ ${page.pageNumber}...`);
      const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
      if (!el) return;

      const blob = await renderPageToPngBlob(el, 2);
      if (!blob) {
        alert("ไม่สามารถสร้างรูปภาพได้ กรุณาลองใหม่อีกครั้ง");
        return;
      }

      const cleanTitle = page.categoryTitle.replace(/[\s/\\:]+/g, "_");
      const padNum = String(page.pageNumber).padStart(2, "0");
      const filename = `${padNum}_แผ่นที่_${page.pageNumber}_${cleanTitle}.png`;
      const file = new File([blob], filename, { type: "image/png" });

      const shirtSingleExtra =
        page.dataType === "shirtSummary" && shirtSummary.total > 0
          ? `• ชาย (${shirtSummary.maleTotal} ตัว): ${formatShirtSizeBreakdown(shirtSummary.maleSizes)}\n` +
            `• หญิง (${shirtSummary.femaleTotal} ตัว): ${formatShirtSizeBreakdown(shirtSummary.femaleSizes)}\n` +
            (shirtSummary.otherTotal > 0 ? `• ทั่วไป (${shirtSummary.otherTotal} ตัว): ${formatShirtSizeBreakdown(shirtSummary.otherSizes)}\n` : "") +
            `• สถานะรับเสื้อ: รับแล้ว ${shirtSummary.received} / คงเหลือ ${shirtSummary.remaining} ตัว\n`
          : "";

      const singlePageSummary =
        `${page.categoryTitle} (${page.pageLabel})\n` +
        `งานสังสรรค์ปีใหม่ SME FAN 2026\n` +
        `${printTimestamp.dateStr}\n` +
        `${printTimestamp.timeStr}\n` +
        `━━━━━━━━━━\n` +
        `• จำนวนรายการในหน้านี้: ${page.items.length} รายการ (รวมทั้งหมด ${page.totalItemsCount} รายการ)\n` +
        shirtSingleExtra +
        `━━━━━━━━━━\n` +
        `🔗 ตรวจสอบข้อมูลแบบ Real-time:\n` +
        `https://triple-t-form.vercel.app`;

      const shareTitle = `${page.categoryTitle} - SME FAN 2026`;
      const result = await tryOpenNativeShare([file], shareTitle, singlePageSummary);
      if (result.status === "needs_modal") {
        setSharedBatchKeys({});
        setShareErrorMsg("");
        setPreparedShareData({
          files: [file],
          title: shareTitle,
          text: singlePageSummary,
          reason: result.reason
        });
      }
    } catch (err) {
      console.error("Share single page error:", err);
      alert("เกิดข้อผิดพลาดในการสร้างรูปภาพ: " + (err?.message || "กรุณาลองใหม่อีกครั้ง"));
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // Helper to escape HTML tags for Telegram parse_mode: 'HTML'
  const escapeHtml = (str) => {
    if (!str) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  };

  // 3.1 Share All Pages to Telegram Sequentially (ส่งแยกทุกรูปต่อเนื่อง 1 -> N)
  const handleShareToTelegramSeparated = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    const tgCfg = eventConfig?.telegramConfig || {};
    const botToken = (tgCfg.botToken || "").trim();
    const chatId = (tgCfg.chatId || "").trim();

    const maxSeats = Number(eventConfig?.registrationSchedule?.maxSeats || eventConfig?.maxSeats || 70);
    const totalRegs = sortedRegistrations.length;
    const remainingSeats = Math.max(0, maxSeats - totalRegs);

    const cashSponsorsTotal = consolidatedSponsorsList
      .filter((s) => s.sponsorType === "cash" || Number(s.amount) > 0)
      .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const itemSponsorsCount = consolidatedSponsorsList.filter(
      (s) => s.sponsorType === "item" || (!s.sponsorType && s.itemName)
    ).length;

    try {
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังเตรียมรูป A4 แผ่นที่ ${i + 1}/${a4Pages.length} ส่งเข้า Telegram...`);
        const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
        if (!el) continue;

        const canvas = await renderA4PageCanvas(el, 1.8);
        const dataUrl = canvas.toDataURL("image/png");
        releaseCanvas(canvas);

        let specificDetail = "";
        if (page.categoryId === 1) {
          specificDetail = `👥 <b>ยอดรวมผู้ลงทะเบียน:</b> ${totalRegs} ท่าน (เหลืออีก ${remainingSeats} ที่นั่ง)`;
        } else if (page.categoryId === 2) {
          specificDetail = `⛳ <b>สมาชิกและแขกผู้มีเกียรติ สโมสรสงสพัท:</b> ${cat2Items.length} ท่าน`;
        } else if (page.categoryId === 3) {
          specificDetail = `⛳ <b>สมาชิกและแขกผู้มีเกียรติ สโมสรโรตารี่:</b> ${cat3Items.length} ท่าน`;
        } else if (page.categoryId === 4) {
          specificDetail = `🌟 <b>แขกรับเชิญและแขกผู้มีเกียรติ:</b> ${guestItems.length} ท่าน`;
        } else if (page.categoryId === 5) {
          specificDetail = `🏆 <b>สมาชิกที่เชิญแขกรับเชิญ:</b> ${inviterSummaryList.length} ท่าน (รวมแขก ${guestItems.length} ท่าน)`;
        } else if (page.categoryId === 6) {
          specificDetail = `🎁 <b>ผู้สนับสนุนกิจกรรม:</b> ${consolidatedSponsorsList.length} ราย (เงินสด ${cashSponsorsTotal.toLocaleString()} บาท • สิ่งของ ${itemSponsorsCount} รายการ)`;
        } else if (page.categoryId === 7) {
          const shirtParts = [];
          if (shirtSummary.maleTotal > 0) {
            shirtParts.push(`ชาย (${shirtSummary.maleTotal}): ${escapeHtml(formatShirtSizeBreakdown(shirtSummary.maleSizes))}`);
          }
          if (shirtSummary.femaleTotal > 0) {
            shirtParts.push(`หญิง (${shirtSummary.femaleTotal}): ${escapeHtml(formatShirtSizeBreakdown(shirtSummary.femaleSizes))}`);
          }
          if (shirtSummary.otherTotal > 0) {
            shirtParts.push(`ทั่วไป (${shirtSummary.otherTotal}): ${escapeHtml(formatShirtSizeBreakdown(shirtSummary.otherSizes))}`);
          }
          specificDetail =
            `👕 <b>สรุปเสื้อที่ระลึก:</b> ${shirtSummary.total} ตัว (รับแล้ว ${shirtSummary.received} / คงเหลือ ${shirtSummary.remaining} ตัว)` +
            (shirtParts.length > 0 ? `\n📏 ${shirtParts.join(" | ")}` : "");
        } else {
          specificDetail = `📋 <b>จำนวนรายการ:</b> ${page.items.length} รายการ`;
        }

        const pageCaption = 
          `📄 <b>[แผ่นที่ ${page.pageNumber}/${a4Pages.length}] ${escapeHtml(page.categoryTitle)}</b>\n` +
          `━━━━━━━━━━\n` +
          `🎉 <b>งานสังสรรค์ปีใหม่ SME FAN 2026</b>\n` +
          `⏰ ${escapeHtml(printTimestamp.dateStr)} ${escapeHtml(printTimestamp.timeStr)}\n` +
          `${specificDetail}\n` +
          `━━━━━━━━━━\n` +
          `🌐 <b>ดูข้อมูลสด:</b> https://triple-t-form.vercel.app`;

        setProgressText(`กำลังส่งแผ่นที่ ${i + 1}/${a4Pages.length} เข้ากลุ่ม Telegram...`);

        const resp = await fetch("/api/telegram-notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photo: dataUrl,
            caption: pageCaption,
            botToken: botToken || undefined,
            chatId: chatId || undefined,
            filename: `a4_page_${page.pageNumber}.png`
          })
        });

        const resData = await resp.json().catch(() => null);
        if (!resp.ok || !resData?.success) {
          console.warn(`Error sending page ${page.pageNumber}:`, resData);
        }

        if (i < a4Pages.length - 1) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      setProgressText(`ส่งรายงานครบทั้ง ${a4Pages.length} แผ่นเข้า Telegram สำเร็จเรียบร้อย!`);
      await new Promise((r) => setTimeout(r, 800));
      alert(`🎉 ส่งรูปเอกสาร A4 ครบทั้ง ${a4Pages.length} แผ่นเข้ากลุ่ม Telegram สำเร็จเรียบร้อยแล้ว!`);
    } catch (err) {
      console.error("Share to Telegram error:", err);
      alert("เกิดข้อผิดพลาดในการส่งเข้า Telegram: " + err.message);
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 4. Download Single Page Image
  const handleDownloadSinglePage = async (page) => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      setProgressText(`กำลังบันทึกรูปภาพแผ่นที่ ${page.pageNumber}...`);
      const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
      if (!el) return;

      const canvas = await renderA4PageCanvas(el, 2);
      const dataUrl = canvas.toDataURL("image/png");
      releaseCanvas(canvas);

      const cleanTitle = page.categoryTitle.replace(/[\s/\\:]+/g, "_");
      const padNum = String(page.pageNumber).padStart(2, "0");
      const filename = `${padNum}_แผ่นที่_${page.pageNumber}_${cleanTitle}_${page.pageLabel.replace(/[\s/]+/g, "_")}.png`;

      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setProgressText("บันทึกรูปภาพสำเร็จ!");
      await new Promise((r) => setTimeout(r, 600));
    } catch (err) {
      console.error("Download single error:", err);
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 5. Download Merged Long Image (1 รูปยาว)
  const handleDownloadMergedLongImage = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const canvases = [];
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังเตรียมแผ่นที่ ${i + 1}/${a4Pages.length}...`);
        const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
        if (el) {
          const c = await renderA4PageCanvas(el, 1.5);
          canvases.push(c);
        }
      }

      if (canvases.length === 0) return;

      setProgressText("กำลังรวมภาพรูปยาว...");
      const width = canvases[0].width;
      const totalHeight = canvases.reduce((sum, c) => sum + c.height, 0);

      const mergedCanvas = document.createElement("canvas");
      mergedCanvas.width = width;
      mergedCanvas.height = totalHeight;
      const ctx = mergedCanvas.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, totalHeight);

      let currentY = 0;
      for (let i = 0; i < canvases.length; i++) {
        const c = canvases[i];
        ctx.drawImage(c, 0, currentY);
        currentY += c.height;
        releaseCanvas(c);
      }

      const dataUrl = mergedCanvas.toDataURL("image/png");
      releaseCanvas(mergedCanvas);

      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `A4_รวมทุกหมวด_เรียงหน้า1ถึง${a4Pages.length}_งานสังสรรค์ปีใหม่.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setProgressText("บันทึกรูปภาพยาวสำเร็จ!");
      await new Promise((r) => setTimeout(r, 800));
    } catch (err) {
      console.error("Download merged error:", err);
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 6. Download ALL Pages Images (แยก 4 ไฟล์)
  const handleDownloadAllPagesImages = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    try {
      for (let i = 0; i < a4Pages.length; i++) {
        const page = a4Pages[i];
        setProgressText(`กำลังบันทึกรูปภาพแผ่นที่ ${i + 1}/${a4Pages.length}...`);

        const el = document.getElementById(`a4-page-render-${page.pageNumber}`);
        if (el) {
          const canvas = await renderA4PageCanvas(el, 2);
          const dataUrl = canvas.toDataURL("image/png");
          releaseCanvas(canvas);

          const cleanTitle = page.categoryTitle.replace(/[\s/\\:]+/g, "_");
          const padNum = String(page.pageNumber).padStart(2, "0");
          const filename = `${padNum}_แผ่นที่_${page.pageNumber}_${cleanTitle}_${page.pageLabel.replace(/[\s/]+/g, "_")}.png`;

          const link = document.createElement("a");
          link.href = dataUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          await new Promise((r) => setTimeout(r, 400));
        }
      }
      setProgressText("บันทึกรูปภาพครบทั้งหมดแล้ว!");
      await new Promise((r) => setTimeout(r, 1000));
    } catch (err) {
      console.error("Export all images error:", err);
      alert("เกิดข้อผิดพลาดในการดาวน์โหลดรูปภาพ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  // 7. Trigger Native Print Mode
  const handleTriggerPrint = () => {
    window.print();
  };

  // Reusable Shirt Summary Table + Gender/Size Breakdown Card (used by A4 canvas & print PDF)
  const renderShirtSummarySection = (page, headerBgColor) => {
    const isLastShirtPage = page.sectionPageIndex === page.sectionTotalPages;

    return (
      <div className="space-y-3">
        <table className="w-full text-[10.5px] border-collapse">
          <thead>
            <tr
              className="text-white text-left font-bold"
              style={{ backgroundColor: headerBgColor }}
            >
              <th className="py-1.5 px-1 text-center w-8 border border-slate-300">ลำดับ</th>
              <th className="py-1.5 px-1 text-center w-16 border border-slate-300">เลขที่บัตร</th>
              <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
              <th className="py-1.5 px-1 text-center w-24 border border-slate-300">ประเภท / สังกัด</th>
              <th className="py-1.5 px-1 text-center w-24 border border-slate-300">เบอร์โทรศัพท์</th>
              <th className="py-1.5 px-1 text-center w-14 border border-slate-300">เพศ</th>
              <th className="py-1.5 px-1 text-center w-16 border border-slate-300">ไซซ์เสื้อ</th>
              <th className="py-1.5 px-1 text-center w-20 border border-slate-300 whitespace-nowrap">สถานะรับเสื้อ</th>
            </tr>
          </thead>
          <tbody>
            {page.items.length > 0 ? (
              page.items.map((row, rIdx) => {
                const rowNum = page.startIndex + rIdx;
                const isRotary = (row.club || "").includes("โรตารี่");
                const isMember = row.regType === "member" || row.regType === "สมาชิก";
                const gender = (row.shirtGender || "ชาย").trim();
                const isFemale = gender.includes("หญิง");
                const size = (row.shirtSize || "L").trim().toUpperCase();
                const isReceived = Boolean(row.shirtReceived);

                return (
                  <tr
                    key={row.ticketNo || rIdx}
                    className={`border-b border-slate-300 ${
                      rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                    }`}
                  >
                    <td className="pt-1.5 pb-2.5 px-1 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                      {rowNum}
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center font-bold font-mono text-amber-700 border-r border-slate-200 align-middle whitespace-nowrap">
                      {row.ticketNo}
                    </td>
                    <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                      <span className="font-bold text-slate-900 block leading-tight whitespace-nowrap">
                        {row.name}
                        {row.nickname && (
                          <span className="font-semibold text-slate-600 ml-1">
                            ({row.nickname})
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          isMember
                            ? isRotary
                              ? "bg-rose-100 text-rose-700 border border-rose-300"
                              : "bg-blue-100 text-blue-700 border border-blue-300"
                            : "bg-emerald-100 text-emerald-700 border border-emerald-300"
                        }`}
                      >
                        {isMember
                          ? `สมาชิก${row.club || "สงสพัท"}`
                          : `แขก (${row.club || "สงสพัท"})`}
                      </span>
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center font-mono text-slate-700 text-[10px] border-r border-slate-200 align-middle whitespace-nowrap">
                      {row.phone || "-"}
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                          isFemale
                            ? "bg-pink-100 text-pink-700 border border-pink-300"
                            : "bg-sky-100 text-sky-800 border border-sky-300"
                        }`}
                      >
                        {gender}
                      </span>
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                        {size}
                      </span>
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center align-middle whitespace-nowrap">
                      {isReceived ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          ✓ รับเสื้อแล้ว
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                          รอรับเสื้อ
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400 italic">
                  ยังไม่มีผู้ลงทะเบียนที่ได้รับสิทธิ์เสื้อที่ระลึก
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* สรุปยอดเสื้อที่ระลึกแยกตามเพศและไซซ์ (แสดงท้ายตารางหน้าสุดท้ายของหมวด) */}
        {isLastShirtPage && (
          <div className="border-2 border-emerald-600/60 rounded-lg overflow-hidden bg-white">
            <div
              className="px-3 py-1.5 text-white flex items-center justify-between text-[10.5px] font-bold"
              style={{ backgroundColor: "#047857" }}
            >
              <span>
                👕 สรุปจำนวนเสื้อที่ระลึกทั้งหมด {shirtSummary.total} ตัว (ชาย {shirtSummary.maleTotal} ตัว • หญิง {shirtSummary.femaleTotal} ตัว
                {shirtSummary.otherTotal > 0 ? ` • ทั่วไป ${shirtSummary.otherTotal} ตัว` : ""})
              </span>
              <span className="font-mono text-[10px]">
                รับแล้ว {shirtSummary.received} / คงเหลือ {shirtSummary.remaining} ตัว
              </span>
            </div>

            <div className="p-2.5 bg-emerald-50/40 space-y-2 text-[10px]">
              {/* เสื้อชาย */}
              <div className="flex items-center flex-wrap gap-1.5">
                <span className="font-bold text-sky-800 bg-sky-100 border border-sky-300 px-2 py-0.5 rounded w-28 text-center shrink-0">
                  ชาย ({shirtSummary.maleTotal} ตัว)
                </span>
                {shirtSummary.maleSizes.length > 0 ? (
                  shirtSummary.maleSizes.map((entry) => (
                    <span
                      key={`m-${entry.size}`}
                      className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-sky-200 font-mono text-[10px] text-slate-800"
                    >
                      <strong className="text-sky-800 mr-1">{entry.size}</strong>
                      <span>: {entry.count} ตัว</span>
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400 italic">ไม่มีรายการ</span>
                )}
              </div>

              {/* เสื้อหญิง */}
              <div className="flex items-center flex-wrap gap-1.5">
                <span className="font-bold text-pink-800 bg-pink-100 border border-pink-300 px-2 py-0.5 rounded w-28 text-center shrink-0">
                  หญิง ({shirtSummary.femaleTotal} ตัว)
                </span>
                {shirtSummary.femaleSizes.length > 0 ? (
                  shirtSummary.femaleSizes.map((entry) => (
                    <span
                      key={`f-${entry.size}`}
                      className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-pink-200 font-mono text-[10px] text-slate-800"
                    >
                      <strong className="text-pink-800 mr-1">{entry.size}</strong>
                      <span>: {entry.count} ตัว</span>
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400 italic">ไม่มีรายการ</span>
                )}
              </div>

              {/* เสื้อทั่วไป (ถ้ามี) */}
              {shirtSummary.otherTotal > 0 && (
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="font-bold text-slate-700 bg-slate-200 border border-slate-300 px-2 py-0.5 rounded w-28 text-center shrink-0">
                    ทั่วไป ({shirtSummary.otherTotal} ตัว)
                  </span>
                  {shirtSummary.otherSizes.map((entry) => (
                    <span
                      key={`o-${entry.size}`}
                      className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] text-slate-800"
                    >
                      <strong className="text-slate-900 mr-1">{entry.size}</strong>
                      <span>: {entry.count} ตัว</span>
                    </span>
                  ))}
                </div>
              )}

              {/* รวมทุกไซซ์ + แยกสังกัด */}
              <div className="pt-1.5 border-t border-emerald-200 flex items-center justify-between flex-wrap gap-1.5">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="font-extrabold text-emerald-900 bg-emerald-200/80 border border-emerald-400 px-2 py-0.5 rounded w-28 text-center shrink-0">
                    รวมทุกไซซ์ ({shirtSummary.total})
                  </span>
                  {shirtSummary.allSizes.length > 0 ? (
                    shirtSummary.allSizes.map((entry) => (
                      <span
                        key={`all-${entry.size}`}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-700 text-white font-mono text-[10px] font-bold"
                      >
                        {entry.size} : {entry.count}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400 italic">-</span>
                  )}
                </div>
                <span className="text-[9.5px] font-semibold text-slate-600 font-mono">
                  สงสพัท {shirtSummary.songCount} ตัว • โรตารี่ {shirtSummary.rotaryCount} ตัว
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderPageBody = (page) => {
    const headerBgColor =
      page.headerColorType === "pink"
        ? "#ec4899"
        : page.headerColorType === "blue"
        ? "#2563eb"
        : page.headerColorType === "purple"
        ? "#7c3aed"
        : page.headerColorType === "indigo"
        ? "#4f46e5"
        : page.headerColorType === "emerald"
        ? "#059669"
        : "#dc2626";

    return (
      <>
        {/* Top Sheet Header (Clean without duplicate top-left badge) */}
        <div>
          <div className="flex items-start justify-between pb-2.5 border-b-2 border-slate-900">
            <div className="space-y-0.5">
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                งานสังสรรค์ปีใหม่ SME FAN 2026
              </h1>
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-800">
                {page.categoryTitle}
              </h2>
              <p className="text-[10px] text-slate-500 font-medium">
                {page.categorySubtitle}
              </p>
            </div>

            <div className="text-right space-y-0.5 shrink-0">
              <div className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] font-bold text-slate-800">
                {page.pageLabel}
              </div>
              <div className="text-[10px] font-mono text-slate-600 leading-tight">
                <div>{printTimestamp.dateStr}</div>
                <div className="font-bold text-slate-800">{printTimestamp.timeStr}</div>
              </div>
            </div>
          </div>

          {/* Status bar */}
          <div className="py-1.5 px-0.5 flex items-center justify-between text-[11px] text-slate-600 border-b border-slate-200 mb-2">
            <span>
              หมวดหมู่: <strong className="text-slate-900">{page.categoryTitle}</strong> (ทั้งหมด {page.totalItemsCount} รายการ)
            </span>
            <span className="font-mono text-[10px]">
              {page.items.length > 0
                ? `แสดงรายการที่ ${page.startIndex} - ${page.startIndex + page.items.length - 1}`
                : "ไม่มีรายการ"}
            </span>
          </div>

          {/* TABLE: REGISTRATION DATA */}
          {page.dataType === "registration" && (
            <table className="w-full text-[10.5px] border-collapse">
              <thead>
                <tr
                  className="text-white text-left font-bold"
                  style={{ backgroundColor: headerBgColor }}
                >
                  <th className="py-1.5 px-1 text-center w-8 border border-slate-300">ลำดับ</th>
                  <th className="py-1.5 px-1 text-center w-16 border border-slate-300">เลขที่บัตร</th>
                  <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                  <th className="py-1.5 px-1 text-center w-24 border border-slate-300">เบอร์โทรศัพท์</th>
                  <th className="py-1.5 px-1 text-center w-16 border border-slate-300">ประเภท / สังกัด</th>
                  <th className="py-1.5 px-1 text-center w-20 border border-slate-300 whitespace-nowrap">สถานะ</th>
                  <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">ชำระ</th>
                  <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">สนับสนุน</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((row, rIdx) => {
                  const rowNum = page.startIndex + rIdx;
                  const isRotary = (row.club || "").includes("โรตารี่");
                  const paymentInfo = getAttendeePaymentInfo(row);
                  const sponsorInfo = getAttendeeSponsorInfo(row);

                  return (
                    <tr
                      key={row.ticketNo || rIdx}
                      className={`border-b border-slate-300 ${
                        rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                      } hover:bg-amber-50/40`}
                    >
                      <td className="pt-1.5 pb-2.5 px-1 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                        {rowNum}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center font-bold font-mono text-slate-800 border-r border-slate-200 align-middle">
                        {row.ticketNo}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                        <span className="font-bold text-slate-900 block leading-tight whitespace-nowrap">
                          {row.name}
                          {row.nickname && (
                            <span className="font-semibold text-slate-600 ml-1">
                              ({row.nickname})
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center font-mono text-slate-700 text-[10px] border-r border-slate-200 align-middle whitespace-nowrap">
                        {row.phone || "-"}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                            isRotary
                              ? "bg-rose-100 text-rose-700 border border-rose-300"
                              : "bg-blue-100 text-blue-700 border border-blue-300"
                          }`}
                        >
                          {row.club || "สงสพัท"}
                        </span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center whitespace-nowrap border-r border-slate-200 align-middle">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          ✓ ลงทะเบียนแล้ว
                        </span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center font-mono align-middle text-[10.5px] border-r border-slate-200 whitespace-nowrap">
                        <span className={paymentInfo.className}>{paymentInfo.text}</span>
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1 text-center align-middle whitespace-nowrap">
                        {sponsorInfo.hasSponsor ? (
                          sponsorInfo.cashAmount > 0 && sponsorInfo.items.length === 0 ? (
                            <span className="font-mono font-bold text-emerald-700 text-[10.5px]">
                              {sponsorInfo.cashAmount.toLocaleString()}
                            </span>
                          ) : sponsorInfo.items.length > 0 && sponsorInfo.cashAmount === 0 ? (
                            <span className="font-bold text-purple-800 text-[10px] leading-tight block">
                              สิ่งของ
                            </span>
                          ) : (
                            <div className="space-y-0.5 leading-tight">
                              <span className="font-mono font-bold text-emerald-700 text-[9.5px] block">
                                {sponsorInfo.cashAmount.toLocaleString()}
                              </span>
                              <span className="font-bold text-purple-800 text-[8.5px] block">
                                สิ่งของ
                              </span>
                            </div>
                          )
                        ) : (
                          <span className="text-slate-400 font-mono text-[10px]">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {page.sectionTotalPages > 1 ? (
                  <>
                    {/* แถวที่ 1: ยอดรวมเฉพาะหน้านี้ (ตัวหนังสือบาง) */}
                    <tr className="bg-slate-50 border-t-2 border-slate-300">
                      <td
                        colSpan={6}
                        className="pt-1 pb-1.5 px-3 text-right text-slate-700 font-normal border-r border-slate-200 text-[10px]"
                      >
                        ยอดรวมเฉพาะหน้านี้ ({page.items.length} รายการ):
                      </td>
                      <td className="pt-1 pb-1.5 px-1 text-center text-slate-700 font-mono font-normal text-[10px] whitespace-nowrap border-r border-slate-200">
                        {page.pageRegTotalAmount.toLocaleString()}
                      </td>
                      <td className="pt-1 pb-1.5 px-1 text-center text-slate-600 font-mono font-normal text-[10px] whitespace-nowrap">
                        {page.pageSponsorCashTotal > 0 ? page.pageSponsorCashTotal.toLocaleString() : "-"}
                      </td>
                    </tr>

                    {/* แถวที่ 2: ยอดรวมทั้งสิ้น (ตัวหนังสือหนา) */}
                    <tr className="bg-slate-100 font-bold border-t border-slate-300">
                      <td
                        colSpan={6}
                        className="pt-1.5 pb-2 px-3 text-right text-slate-900 border-r border-slate-300 font-bold text-[10px]"
                      >
                        ยอดรวมชำระทั้งสิ้น ({page.totalItemsCount} รายการ):
                      </td>
                      <td className="pt-1.5 pb-2 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                        {page.sectionRegGrandTotal.toLocaleString()}
                      </td>
                      <td className="pt-1.5 pb-2 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                        {page.sectionSponsorCashGrandTotal > 0 ? page.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                    <td
                      colSpan={6}
                      className="pt-1.5 pb-2.5 px-3 text-right text-slate-800 border-r border-slate-300 font-bold text-[10px]"
                    >
                      ยอดรวมชำระทั้งสิ้น ({page.totalItemsCount} รายการ):
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                      {page.sectionRegGrandTotal.toLocaleString()}
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                      {page.sectionSponsorCashGrandTotal > 0 ? page.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          )}

          {/* TABLE: GUEST REPORT DATA */}
          {page.dataType === "guest" && (
            <table className="w-full text-[10.5px] border-collapse">
              <thead>
                <tr
                  className="text-white text-left font-bold"
                  style={{ backgroundColor: headerBgColor }}
                >
                  <th className="py-1.5 px-1 text-center w-8 border border-slate-300">ลำดับ</th>
                  <th className="py-1.5 px-1 text-center w-16 border border-slate-300">เลขที่บัตร</th>
                  <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                  <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น) (ผู้ชักชวน)</th>
                  <th className="py-1.5 px-1 text-center w-14 border border-slate-300">สังกัด</th>
                  <th className="py-1.5 px-1 text-center w-24 border border-slate-300">โทร</th>
                  <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">ชำระ</th>
                  <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">สนับสนุน</th>
                </tr>
              </thead>
              <tbody>
                {page.items.length > 0 ? (
                  page.items.map((row, rIdx) => {
                    const rowNum = page.startIndex + rIdx;
                    const isRotary = (row.club || "").includes("โรตารี่");
                    const recommenderDisplay = formatRecommenderDisplay(row.recommender || row.recommenderName || row.inviter);
                    const paymentInfo = getAttendeePaymentInfo(row);
                    const sponsorInfo = getAttendeeSponsorInfo(row);

                    return (
                      <tr
                        key={row.ticketNo || rIdx}
                        className={`border-b border-slate-300 ${
                          rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                        } hover:bg-amber-50/40`}
                      >
                        <td className="pt-1.5 pb-2.5 px-1 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                          {rowNum}
                        </td>
                        <td className="pt-1.5 pb-2.5 px-1 text-center font-bold font-mono text-purple-700 border-r border-slate-200 align-middle whitespace-nowrap">
                          {row.ticketNo}
                        </td>
                        <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                          <span className="font-bold text-slate-900 block leading-tight whitespace-nowrap">
                            {row.name}
                            {row.nickname && (
                              <span className="font-semibold text-slate-600 ml-1">
                                ({row.nickname})
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                          <span className="font-semibold text-slate-800 block leading-tight whitespace-nowrap">
                            {recommenderDisplay}
                          </span>
                        </td>
                        <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                              isRotary
                                ? "bg-rose-100 text-rose-700 border border-rose-300"
                                : "bg-blue-100 text-blue-700 border border-blue-300"
                            }`}
                          >
                            {row.club || "สงสพัท"}
                          </span>
                        </td>
                        <td className="pt-1.5 pb-2.5 px-1 text-center font-mono text-slate-700 text-[10px] border-r border-slate-200 align-middle whitespace-nowrap">
                          {row.phone || "-"}
                        </td>
                        <td className="pt-1.5 pb-2.5 px-1 text-center font-mono align-middle text-[10.5px] border-r border-slate-200 whitespace-nowrap">
                          <span className={paymentInfo.className}>{paymentInfo.text}</span>
                        </td>
                        <td className="pt-1.5 pb-2.5 px-1 text-center align-middle whitespace-nowrap">
                          {sponsorInfo.hasSponsor ? (
                            sponsorInfo.cashAmount > 0 && sponsorInfo.items.length === 0 ? (
                              <span className="font-mono font-bold text-emerald-700 text-[10.5px]">
                                {sponsorInfo.cashAmount.toLocaleString()}
                              </span>
                            ) : sponsorInfo.items.length > 0 && sponsorInfo.cashAmount === 0 ? (
                              <span className="font-bold text-purple-800 text-[10px] leading-tight block">
                                สิ่งของ
                              </span>
                            ) : (
                              <div className="space-y-0.5 leading-tight">
                                <span className="font-mono font-bold text-emerald-700 text-[9.5px] block">
                                  {sponsorInfo.cashAmount.toLocaleString()}
                                </span>
                                <span className="font-bold text-purple-800 text-[8.5px] block">
                                  สิ่งของ
                                </span>
                              </div>
                            )
                          ) : (
                            <span className="text-slate-400 font-mono text-[10px]">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 italic">
                      ยังไม่มีข้อมูลการลงทะเบียนของแขกรับเชิญ
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                {page.sectionTotalPages > 1 ? (
                  <>
                    {/* แถวที่ 1: ยอดรวมเฉพาะหน้านี้ (ตัวหนังสือบาง) */}
                    <tr className="bg-slate-50 border-t-2 border-slate-300">
                      <td
                        colSpan={6}
                        className="pt-1 pb-1.5 px-3 text-right text-slate-700 font-normal border-r border-slate-200 text-[10px]"
                      >
                        ยอดรวมเฉพาะหน้านี้ ({page.items.length} รายการ):
                      </td>
                      <td className="pt-1 pb-1.5 px-1 text-center text-slate-700 font-mono font-normal text-[10px] whitespace-nowrap border-r border-slate-200">
                        {page.pageRegTotalAmount.toLocaleString()}
                      </td>
                      <td className="pt-1 pb-1.5 px-1 text-center text-slate-600 font-mono font-normal text-[10px] whitespace-nowrap">
                        {page.pageSponsorCashTotal > 0 ? page.pageSponsorCashTotal.toLocaleString() : "-"}
                      </td>
                    </tr>

                    {/* แถวที่ 2: ยอดรวมทั้งสิ้น (ตัวหนังสือหนา) */}
                    <tr className="bg-slate-100 font-bold border-t border-slate-300">
                      <td
                        colSpan={6}
                        className="pt-1.5 pb-2 px-3 text-right text-slate-900 border-r border-slate-300 font-bold text-[10px]"
                      >
                        ยอดรวมชำระทั้งสิ้น ({page.totalItemsCount} รายการ):
                      </td>
                      <td className="pt-1.5 pb-2 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                        {page.sectionRegGrandTotal.toLocaleString()}
                      </td>
                      <td className="pt-1.5 pb-2 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                        {page.sectionSponsorCashGrandTotal > 0 ? page.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                    <td
                      colSpan={6}
                      className="pt-1.5 pb-2.5 px-3 text-right text-slate-800 border-r border-slate-300 font-bold text-[10px]"
                    >
                      ยอดรวมชำระทั้งสิ้น ({page.totalItemsCount} รายการ):
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                      {page.sectionRegGrandTotal.toLocaleString()}
                    </td>
                    <td className="pt-1.5 pb-2.5 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                      {page.sectionSponsorCashGrandTotal > 0 ? page.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          )}

          {/* TABLE: INVITER SUMMARY LEADERBOARD */}
          {page.dataType === "inviterSummary" && (
            <table className="w-full text-[10.5px] border-collapse">
              <thead>
                <tr
                  className="text-white text-left font-bold"
                  style={{ backgroundColor: headerBgColor }}
                >
                  <th className="py-1.5 px-1.5 text-center w-12 border border-slate-300">อันดับ</th>
                  <th className="py-1.5 px-2.5 border border-slate-300 min-w-[140px]">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                  <th className="py-1.5 px-1.5 text-center w-20 border border-slate-300">สังกัด</th>
                  <th className="py-1.5 px-1.5 text-center w-20 border border-slate-300">จำนวน</th>
                  <th className="py-1.5 px-2.5 border border-slate-300 min-w-[200px]">รายชื่อแขกรับเชิญที่เชิญมา</th>
                </tr>
              </thead>
              <tbody>
                {page.items.length > 0 ? (
                  page.items.map((row, rIdx) => {
                    const rank = page.startIndex + rIdx;
                    const isRotary = (row.club || "").includes("โรตารี่");

                    return (
                      <tr
                        key={row.inviterName || rIdx}
                        className={`border-b border-slate-300 ${
                          rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                        } hover:bg-amber-50/40`}
                      >
                        {/* อันดับ - กึ่งกลางแนวตั้ง */}
                        <td className="pt-2 pb-2.5 px-1.5 text-center font-bold font-mono text-slate-700 text-xs border-r border-slate-200 align-middle">
                          {rank}
                        </td>

                        {/* ชื่อ - นามสกุล (ชื่อเล่น) ผู้เชิญ - ติดแถวบนแนวตั้ง */}
                        <td className="py-2 px-2.5 border-r border-slate-200 align-top">
                          <span className="font-bold text-slate-900 block leading-tight pt-0.5">
                            {row.inviterName}
                            {row.inviterNickname && (
                              <span className="font-semibold text-indigo-700 ml-1">
                                ({row.inviterNickname})
                              </span>
                            )}
                          </span>
                        </td>

                        {/* สังกัด - ติดแถวบนแนวตั้ง */}
                        <td className="py-2 px-1.5 text-center border-r border-slate-200 align-top whitespace-nowrap">
                          <div className="pt-0.5">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                isRotary
                                  ? "bg-rose-100 text-rose-700 border border-rose-300"
                                  : "bg-blue-100 text-blue-700 border border-blue-300"
                              }`}
                            >
                              {row.club || "สงสพัท"}
                            </span>
                          </div>
                        </td>

                        {/* จำนวน - ติดแถวบนแนวตั้ง */}
                        <td className="py-2 px-1.5 text-center border-r border-slate-200 align-top whitespace-nowrap">
                          <div className="pt-0.5">
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-indigo-100 text-indigo-800 border border-indigo-200">
                              {row.count} คน
                            </span>
                          </div>
                        </td>

                        {/* รายชื่อแขกรับเชิญที่เชิญมา - ติดแถวบนแนวตั้ง */}
                        <td className="py-2 px-2.5 align-top">
                          <div className="space-y-1 pt-0.5">
                            {row.guests.map((g, gIdx) => (
                              <div
                                key={g.ticketNo || gIdx}
                                className="flex items-center text-[10px] leading-tight text-slate-800"
                              >
                                <span className="font-mono font-bold text-slate-400 w-4 text-right mr-1.5 shrink-0">
                                  {gIdx + 1}.
                                </span>
                                <span className="font-bold text-slate-900">{g.name}</span>
                                {g.nickname && (
                                  <span className="font-medium text-slate-600 ml-1">
                                    ({g.nickname})
                                  </span>
                                )}
                                {g.ticketNo && (
                                  <span className="ml-2 font-mono text-[9px] px-1 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                    {g.ticketNo}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="5" className="py-12 text-center text-slate-400 italic">
                      ยังไม่มีข้อมูลสมาชิกที่เชิญแขกรับเชิญ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {/* TABLE: SPONSORS DATA */}
          {page.dataType === "sponsor" && (
            <table className="w-full text-[10.5px] border-collapse">
              <thead>
                <tr
                  className="text-white text-left font-bold"
                  style={{ backgroundColor: headerBgColor }}
                >
                  <th className="py-1.5 px-1.5 text-center w-10 border border-slate-300">ลำดับ</th>
                  <th className="py-1.5 px-2.5 border border-slate-300">ผู้สนับสนุน / องค์กร</th>
                  <th className="py-1.5 px-2.5 border border-slate-300">รายการสนับสนุน</th>
                  <th className="py-1.5 px-1.5 text-center w-28 border border-slate-300">หมวดหมู่</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((row, rIdx) => {
                  const rowNum = page.startIndex + rIdx;
                  const isCash = row.sponsorType === "cash" || Number(row.amount) > 0;

                  return (
                    <tr
                      key={row.id || rIdx}
                      className={`border-b border-slate-300 ${
                        rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                      } hover:bg-amber-50/40`}
                    >
                      <td className="pt-1.5 pb-2.5 px-1.5 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                        {rowNum}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2.5 border-r border-slate-200 align-middle">
                        <span className="font-bold text-slate-900 block leading-tight">
                          {row.name}
                        </span>
                        {row.organization && (
                          <span className="text-[9.5px] text-slate-600 block leading-tight mt-0.5">
                            {row.organization}
                          </span>
                        )}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-2.5 border-r border-slate-200 align-middle">
                        {isCash ? (
                          <span className="font-bold text-emerald-700 font-mono text-xs">
                            ฿{Number(row.amount || 0).toLocaleString()} บาท
                          </span>
                        ) : (
                          <div>
                            <span className="font-bold text-purple-900 block leading-tight">
                              {row.itemName}
                            </span>
                            {row.itemQuantity && (
                              <span className="text-[9.5px] text-slate-600 block leading-tight mt-0.5">
                                จำนวน: {row.itemQuantity}
                              </span>
                            )}
                            {row.itemNote && (
                              <span className="text-[9.5px] text-slate-500 italic block leading-tight mt-0.5">
                                {row.itemNote}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="pt-1.5 pb-2.5 px-1.5 text-center text-[9.5px] font-medium text-slate-600 whitespace-nowrap align-middle">
                        {row.source || "สนับสนุนกิจกรรม"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                  <td
                    colSpan={2}
                    className="pt-2 pb-3 px-3 text-right text-slate-800 border-r border-slate-300 font-bold text-[11px]"
                  >
                    🎉 ยอดรวมผู้สนับสนุนทั้งหมด ({page.totalItemsCount} ราย):
                  </td>
                  <td className="pt-2 pb-3 px-3 border-r border-slate-300 align-middle">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-1.5 text-[11.5px]">
                        <span className="text-slate-600 font-semibold">💵 เงินสดรวม:</span>
                        <span className="font-mono font-bold text-emerald-700 text-xs">
                          ฿{page.sectionSponsorCashGrandTotal.toLocaleString()} บาท
                        </span>
                      </div>
                      <div className="flex items-center space-x-1.5 text-[10.5px]">
                        <span className="text-slate-600 font-semibold">🎁 สิ่งของ / ของรางวัลรวม:</span>
                        <span className="font-bold text-purple-800">
                          {page.sectionSponsorItemGrandTotal} รายการ
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="pt-2 pb-3 px-1.5 text-center text-slate-700 font-bold text-[10px] whitespace-nowrap align-middle">
                    ครบทุกรายการ ✨
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          {/* TABLE: SHIRT SUMMARY DATA */}
          {page.dataType === "shirtSummary" && renderShirtSummarySection(page, headerBgColor)}
        </div>

        {/* Bottom Sheet Footer */}
        <div className="pt-3 mt-4 border-t border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
          <div className="space-y-0.5">
            <span className="font-semibold text-slate-700 block">
              สรุปแผ่นที่ {page.pageNumber}: {page.categoryTitle} ({page.pageLabel})
            </span>
            <span className="text-[9.5px] text-slate-500 block">
              ระบบลงทะเบียนออนไลน์ Triple T Form • จัดการข้อมูลอัตโนมัติ
            </span>
          </div>

          <div className="text-right">
            <span className="font-mono text-xs font-bold text-slate-800">
              แผ่นที่ {page.pageNumber} จาก {a4Pages.length}
            </span>
            <span className="text-[9.5px] text-slate-400 block font-mono">
              {printTimestamp.timeStr}
            </span>
          </div>
        </div>
      </>
    );
  };

  if (isDirectPrintView) {
    return (
      <div id="direct-a4-print-root" className="min-h-screen bg-slate-900 py-8 px-4 flex flex-col items-center">
        <style>{`
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #0f172a !important;
          }
        `}</style>
        {a4Pages.map((page) => (
          <div key={page.pageNumber} className="mb-8 shadow-2xl rounded">
            <div
              id={`a4-page-render-${page.pageNumber}`}
              data-category-id={page.categoryId}
              data-page-title={page.categoryTitle}
              className="bg-white text-slate-900 p-6 flex flex-col justify-between"
              style={{
                width: "794px",
                height: "1123px",
                minHeight: "1123px",
                boxSizing: "border-box"
              }}
            >
              {renderPageBody(page)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-1 sm:p-4 bg-slate-950/95 backdrop-blur-xl animate-fadeIn overflow-y-auto">
      {/* ========================================================= */}
      {/* PRINT CSS STYLING: Exact A4 Page-break                    */}
      {/* ========================================================= */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #print-a4-all-pages, #print-a4-all-pages * {
            visibility: visible;
          }
          #print-a4-all-pages {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 0;
            background: white !important;
          }
          .a4-print-sheet {
            page-break-after: always !important;
            break-after: page !important;
            width: 100% !important;
            max-width: 210mm !important;
            min-height: 297mm !important;
            margin: 0 auto !important;
            padding: 10mm 10mm !important;
            box-shadow: none !important;
            border: none !important;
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
        {/* STICKY TOP CONTROLS BAR (Mobile & Desktop Optimized)      */}
        {/* ========================================================= */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-3 sm:px-6 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-20">
          <div className="flex items-center space-x-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-pink-500/20 border border-pink-400/40 flex items-center justify-center text-pink-400 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5 flex-wrap">
                <h3 className="text-xs sm:text-base font-black text-white truncate">
                  เอกสารตาราง A4 ({a4Pages.length} แผ่นต่อเนื่อง)
                </h3>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-pink-500/20 text-pink-300 border border-pink-500/30 font-mono">
                  {new Set(a4Pages.map((p) => p.categoryId)).size} หมวดหมู่
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono truncate">
                {printTimestamp.fullStr}
              </p>
            </div>
          </div>

          {/* Action Buttons: Share ALL, Save ALL, Zoom Toggle, Print, Close */}
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 shrink-0">
            {/* Zoom Mode Toggle: Fit to Screen vs 100% */}
            <button
              type="button"
              onClick={() => setZoomMode(zoomMode === "fit" ? "actual" : "fit")}
              className={`py-1.5 px-2 sm:px-2.5 rounded-xl border text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer ${
                zoomMode === "fit"
                  ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/20"
                  : "bg-indigo-600/30 text-indigo-300 border-indigo-500/50"
              }`}
              title={zoomMode === "fit" ? "คลิกเพื่อขยายเป็นขนาดจริง 100%" : "คลิกเพื่อย่อให้พอดีขอบหน้าจอ"}
            >
              <span className="text-amber-400">🔍</span>
              <span className="text-[11px]">{zoomMode === "fit" ? "พอดีจอ" : "100%"}</span>
            </button>

            {/* Share to LINE */}
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              disabled={isProcessing}
              className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white font-bold text-xs flex items-center space-x-1 sm:space-x-1.5 shadow-md shadow-emerald-950 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              title="แชร์เข้า LINE (ส่งแยกรูป A4 ทุกแผ่น)"
            >
              {isProcessing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>แชร์เข้า LINE</span>
            </button>

            {/* Share to Telegram (ส่งแยกทุกรูปต่อเนื่อง) */}
            <button
              type="button"
              onClick={handleShareToTelegramSeparated}
              disabled={isProcessing}
              className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs flex items-center space-x-1 sm:space-x-1.5 shadow-md shadow-sky-950 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              title="ส่งรายงาน A4 ทุกแผ่นเข้า Telegram"
            >
              {isProcessing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>แชร์เข้า Telegram</span>
            </button>

            {/* Save Merged Long Image */}
            <button
              type="button"
              onClick={handleDownloadMergedLongImage}
              disabled={isProcessing}
              className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-bold text-xs flex items-center space-x-1 sm:space-x-1.5 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              title="บันทึกรูปยาวรวมทุกหน้า (1 รูป)"
            >
              {isProcessing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>บันทึกรูปยาว (1 รูป)</span>
            </button>

            {/* Print Real Document */}
            <button
              type="button"
              onClick={handleTriggerPrint}
              disabled={isProcessing}
              className="py-1.5 px-2 sm:px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-bold text-xs flex items-center space-x-1 transition-all hover:scale-105 cursor-pointer"
              title="สั่งพิมพ์หรือ Save เป็น PDF"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">พิมพ์ (PDF)</span>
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

        {/* Processing Banner (if active) */}
        {isProcessing && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex items-center justify-center space-x-2 animate-pulse shrink-0">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>{progressText || "กำลังประมวลผลเอกสาร A4..."}</span>
          </div>
        )}

        {/* ========================================================= */}
        {/* CONTINUOUS VERTICAL SCROLL: All A4 Pages in a Row         */}
        {/* ========================================================= */}
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto px-1 sm:px-6 py-3 sm:py-6 bg-slate-950/70 flex flex-col items-center space-y-4 sm:space-y-8"
        >
          {a4Pages.map((page, idx) => {
            const isBlue = page.headerColorType === "blue";
            const isRed = page.headerColorType === "red";
            const isPurple = page.headerColorType === "purple";
            const isIndigo = page.headerColorType === "indigo";
            const isEmerald = page.headerColorType === "emerald";

            const headerBgColor = isBlue
              ? "#1d4ed8"
              : isRed
              ? "#dc2626"
              : isPurple
              ? "#7c3aed"
              : isIndigo
              ? "#4f46e5"
              : isEmerald
              ? "#059669"
              : "#db2777";

            return (
              <div key={idx} className="w-full flex flex-col items-center">
                {/* Section Separator Pill with Per-Page Actions */}
                <div className="mb-2 w-full max-w-[794px] px-1 sm:px-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div
                    className="px-3 py-1 rounded-full text-xs font-bold border flex items-center space-x-2 shadow-sm"
                    style={{
                      backgroundColor: "rgba(15, 23, 42, 0.8)",
                      borderColor: headerBgColor,
                      color: "#ffffff"
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: headerBgColor }}
                    />
                    <span>
                      แผ่นที่ {page.pageNumber}: {page.categoryTitle} ({page.pageLabel})
                    </span>
                  </div>

                  {/* Quick Share / Download for this specific page */}
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => handleShareSinglePage(page)}
                      disabled={isProcessing}
                      className="py-1 px-2.5 rounded-lg bg-[#06C755]/20 hover:bg-[#06C755]/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
                      title="แชร์เฉพาะแผ่นนี้เข้า LINE"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>แชร์แผ่นนี้</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSinglePage(page)}
                      disabled={isProcessing}
                      className="py-1 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 text-[11px] font-bold flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
                      title="บันทึกรูปภาพเฉพาะแผ่นนี้"
                    >
                      <Download className="w-3 h-3" />
                      <span className="hidden sm:inline">บันทึก</span>
                    </button>
                  </div>
                </div>

                {/* Scaled A4 Sheet Container (Snug fit to screen width on mobile) */}
                <div className="w-full flex justify-center pb-4 overflow-x-auto">
                  <div
                    style={{
                      width: `${794 * scale}px`,
                      height: `${1123 * scale}px`,
                      position: "relative",
                      overflow: "hidden",
                      boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)",
                      borderRadius: "6px"
                    }}
                    className="shrink-0"
                  >
                    <div
                      id={`a4-page-render-${page.pageNumber}`}
                      data-category-id={page.categoryId}
                      data-page-title={page.categoryTitle}
                      className="bg-white text-slate-900 p-6 flex flex-col justify-between"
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
                      {renderPageBody(page)}
                    </div>
                  </div>
                </div>
              </div>
            );
        })}
      </div>

        {/* ========================================================= */}
        {/* BOTTOM SUMMARY & LINE SHARE INTENT BAR                    */}
        {/* ========================================================= */}
        <div className="bg-slate-950 px-3 sm:px-6 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 shrink-0">
          <div className="flex items-center space-x-1.5 truncate max-w-sm sm:max-w-md">
            <span className="font-bold text-amber-300">💡 สรุปข้อมูล:</span>
            <span className="text-slate-400 truncate">
              {printTimestamp.dateStr} {printTimestamp.timeStr}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleCopyText}
              className="py-1 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-xs flex items-center space-x-1 transition-colors cursor-pointer"
            >
              {copiedText ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกข้อความสรุป</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="py-1 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* HIDDEN PRINT CONTAINER (Render all pages for Print to PDF) */}
        {/* ========================================================= */}
        <div id="print-a4-all-pages" className="hidden">
          {a4Pages.map((pg, pageIdx) => {
            const isBlue = pg.headerColorType === "blue";
            const isRed = pg.headerColorType === "red";
            const isPurple = pg.headerColorType === "purple";
            const isIndigo = pg.headerColorType === "indigo";
            const isEmerald = pg.headerColorType === "emerald";
            const headerBgColor = isBlue
              ? "#1d4ed8"
              : isRed
              ? "#dc2626"
              : isPurple
              ? "#7c3aed"
              : isIndigo
              ? "#4f46e5"
              : isEmerald
              ? "#059669"
              : "#db2777";

            return (
              <div
                key={pageIdx}
                className="a4-print-sheet bg-white text-slate-900"
                style={{
                  width: "210mm",
                  minHeight: "297mm",
                  padding: "10mm 10mm",
                  margin: "0 auto",
                  boxSizing: "border-box"
                }}
              >
                <div className="flex items-start justify-between pb-2.5 border-b-2 border-slate-900">
                  <div className="space-y-0.5">
                    <h1 className="text-lg font-black text-slate-900 tracking-tight">
                      งานสังสรรค์ปีใหม่ SME FAN 2026
                    </h1>
                    <h2 className="text-sm font-extrabold text-slate-800">
                      {pg.categoryTitle}
                    </h2>
                    <p className="text-[10px] text-slate-500 font-medium">
                      {pg.categorySubtitle}
                    </p>
                  </div>

                  <div className="text-right space-y-0.5">
                    <div className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] font-bold text-slate-800">
                      {pg.pageLabel}
                    </div>
                    <div className="text-[10px] font-mono text-slate-600 leading-tight">
                      <div>{printTimestamp.dateStr}</div>
                      <div className="font-bold text-slate-800">{printTimestamp.timeStr}</div>
                    </div>
                  </div>
                </div>

                <div className="py-1.5 px-0.5 flex items-center justify-between text-[11px] text-slate-600 border-b border-slate-200 mb-2">
                  <span>
                    หมวดหมู่: <strong className="text-slate-900">{pg.categoryTitle}</strong> (ทั้งหมด {pg.totalItemsCount} รายการ)
                  </span>
                  <span className="font-mono text-[10px]">
                    {pg.items.length > 0
                      ? `แสดงรายการที่ ${pg.startIndex} - ${pg.startIndex + pg.items.length - 1}`
                      : "ไม่มีรายการ"}
                  </span>
                </div>

                {/* Print Registration Table */}
                {pg.dataType === "registration" && (
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr
                        className="text-white text-left font-bold"
                        style={{ backgroundColor: headerBgColor }}
                      >
                        <th className="py-1.5 px-1 text-center w-8 border border-slate-300">ลำดับ</th>
                        <th className="py-1.5 px-1 text-center w-16 border border-slate-300">เลขที่บัตร</th>
                        <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                        <th className="py-1.5 px-1 text-center w-24 border border-slate-300">เบอร์โทรศัพท์</th>
                        <th className="py-1.5 px-1 text-center w-16 border border-slate-300">ประเภท / สังกัด</th>
                        <th className="py-1.5 px-1 text-center w-20 border border-slate-300 whitespace-nowrap">สถานะ</th>
                        <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">ชำระ</th>
                        <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">สนับสนุน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pg.items.map((row, rIdx) => {
                        const rowNum = pg.startIndex + rIdx;
                        const isRotary = (row.club || "").includes("โรตารี่");
                        const paymentInfo = getAttendeePaymentInfo(row);
                        const sponsorInfo = getAttendeeSponsorInfo(row);

                        return (
                          <tr
                            key={row.ticketNo || rIdx}
                            className={`border-b border-slate-300 ${
                              rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                            }`}
                          >
                            <td className="pt-1.5 pb-2.5 px-1 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                              {rowNum}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center font-bold font-mono text-slate-800 border-r border-slate-200 align-middle">
                              {row.ticketNo}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                              <span className="font-bold text-slate-900 block leading-tight whitespace-nowrap">
                                {row.name}
                                {row.nickname && (
                                  <span className="font-semibold text-slate-600 ml-1">
                                    ({row.nickname})
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center font-mono text-slate-700 text-[10px] border-r border-slate-200 align-middle whitespace-nowrap">
                              {row.phone || "-"}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 align-middle whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                  isRotary
                                    ? "bg-red-100 text-red-700 border border-red-300"
                                    : "bg-blue-100 text-blue-700 border border-blue-300"
                                }`}
                              >
                                {isRotary ? "โรตารี่" : "สงสพัท"}
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center whitespace-nowrap border-r border-slate-200 align-middle">
                              <span className="text-[9.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 whitespace-nowrap inline-block">
                                ✓ ลงทะเบียนแล้ว
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center align-middle text-[10.5px] whitespace-nowrap border-r border-slate-200">
                              <span className={paymentInfo.className}>
                                {paymentInfo.text}
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1 text-center align-middle whitespace-nowrap">
                              {sponsorInfo.hasSponsor ? (
                                sponsorInfo.cashAmount > 0 && sponsorInfo.items.length === 0 ? (
                                  <span className="font-mono font-bold text-emerald-700 text-[10.5px]">
                                    {sponsorInfo.cashAmount.toLocaleString()}
                                  </span>
                                ) : sponsorInfo.items.length > 0 && sponsorInfo.cashAmount === 0 ? (
                                  <span className="font-bold text-purple-800 text-[10px] leading-tight block">
                                    สิ่งของ
                                  </span>
                                ) : (
                                  <div className="space-y-0.5 leading-tight">
                                    <span className="font-mono font-bold text-emerald-700 text-[9.5px] block">
                                      {sponsorInfo.cashAmount.toLocaleString()}
                                    </span>
                                    <span className="font-bold text-purple-800 text-[8.5px] block">
                                      สิ่งของ
                                    </span>
                                  </div>
                                )
                              ) : (
                                <span className="text-slate-400 font-mono text-[10px]">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      {pg.sectionTotalPages > 1 ? (
                        <>
                          {/* แถวที่ 1: ยอดรวมเฉพาะหน้านี้ (ตัวหนังสือบาง) */}
                          <tr className="bg-slate-50 border-t-2 border-slate-300">
                            <td
                              colSpan={6}
                              className="pt-1 pb-1.5 px-3 text-right text-slate-700 font-normal border-r border-slate-200 text-[10px]"
                            >
                              ยอดรวมเฉพาะหน้านี้ ({pg.items.length} รายการ):
                            </td>
                            <td className="pt-1 pb-1.5 px-1 text-center text-slate-700 font-mono font-normal text-[10px] whitespace-nowrap border-r border-slate-200">
                              {pg.pageRegTotalAmount.toLocaleString()}
                            </td>
                            <td className="pt-1 pb-1.5 px-1 text-center text-slate-600 font-mono font-normal text-[10px] whitespace-nowrap">
                              {pg.pageSponsorCashTotal > 0 ? pg.pageSponsorCashTotal.toLocaleString() : "-"}
                            </td>
                          </tr>

                          {/* แถวที่ 2: ยอดรวมทั้งสิ้น (ตัวหนังสือหนา) */}
                          <tr className="bg-slate-100 font-bold border-t border-slate-300">
                            <td
                              colSpan={6}
                              className="pt-1.5 pb-2 px-3 text-right text-slate-900 border-r border-slate-300 font-bold text-[10px]"
                            >
                              ยอดรวมชำระทั้งสิ้น ({pg.totalItemsCount} รายการ):
                            </td>
                            <td className="pt-1.5 pb-2 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                              {pg.sectionRegGrandTotal.toLocaleString()}
                            </td>
                            <td className="pt-1.5 pb-2 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                              {pg.sectionSponsorCashGrandTotal > 0 ? pg.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                          <td
                            colSpan={6}
                            className="pt-1.5 pb-2.5 px-3 text-right text-slate-800 border-r border-slate-300 font-bold text-[10px]"
                          >
                            ยอดรวมชำระทั้งสิ้น ({pg.totalItemsCount} รายการ):
                          </td>
                          <td className="pt-1.5 pb-2.5 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                            {pg.sectionRegGrandTotal.toLocaleString()}
                          </td>
                          <td className="pt-1.5 pb-2.5 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                            {pg.sectionSponsorCashGrandTotal > 0 ? pg.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                          </td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                )}

                {/* Print Guest Table */}
                {pg.dataType === "guest" && (
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr
                        className="text-white text-left font-bold"
                        style={{ backgroundColor: headerBgColor }}
                      >
                        <th className="py-1.5 px-1 text-center w-8 border border-slate-300">ลำดับ</th>
                        <th className="py-1.5 px-1 text-center w-16 border border-slate-300">เลขที่บัตร</th>
                        <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                        <th className="py-1.5 px-2 border border-slate-300">ชื่อ - นามสกุล (ชื่อเล่น) (ผู้ชักชวน)</th>
                        <th className="py-1.5 px-1 text-center w-14 border border-slate-300">สังกัด</th>
                        <th className="py-1.5 px-1 text-center w-24 border border-slate-300">โทร</th>
                        <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">ชำระ</th>
                        <th className="py-1.5 px-1 text-center w-14 border border-slate-300 whitespace-nowrap">สนับสนุน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pg.items.length > 0 ? (
                        pg.items.map((row, rIdx) => {
                          const rowNum = pg.startIndex + rIdx;
                          const isRotary = (row.club || "").includes("โรตารี่");
                          const recommenderDisplay = formatRecommenderDisplay(row.recommender || row.recommenderName || row.inviter);
                          const paymentInfo = getAttendeePaymentInfo(row);
                          const sponsorInfo = getAttendeeSponsorInfo(row);

                          return (
                            <tr
                              key={row.ticketNo || rIdx}
                              className={`border-b border-slate-300 ${
                                rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                              }`}
                            >
                              <td className="pt-1.5 pb-2.5 px-1 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                                {rowNum}
                              </td>
                              <td className="pt-1.5 pb-2.5 px-1 text-center font-bold font-mono text-purple-700 border-r border-slate-200 align-middle whitespace-nowrap">
                                {row.ticketNo}
                              </td>
                              <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                                <span className="font-bold text-slate-900 block leading-tight whitespace-nowrap">
                                  {row.name}
                                  {row.nickname && (
                                    <span className="font-semibold text-slate-600 ml-1">
                                      ({row.nickname})
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="pt-1.5 pb-2.5 px-2 border-r border-slate-200 align-middle whitespace-nowrap">
                                <span className="font-semibold text-slate-800 block leading-tight whitespace-nowrap">
                                  {recommenderDisplay}
                                </span>
                              </td>
                              <td className="pt-1.5 pb-2.5 px-1 text-center border-r border-slate-200 whitespace-nowrap align-middle">
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                    isRotary
                                      ? "bg-red-100 text-red-700 border border-red-300"
                                      : "bg-blue-100 text-blue-700 border border-blue-300"
                                  }`}
                                >
                                  {isRotary ? "โรตารี่" : "สงสพัท"}
                                </span>
                              </td>
                              <td className="pt-1.5 pb-2.5 px-1 text-center font-mono text-slate-700 text-[10px] border-r border-slate-200 whitespace-nowrap align-middle">
                                {row.phone || "-"}
                              </td>
                              <td className="pt-1.5 pb-2.5 px-1 text-center align-middle text-[10.5px] whitespace-nowrap border-r border-slate-200">
                                <span className={paymentInfo.className}>
                                  {paymentInfo.text}
                                </span>
                              </td>
                              <td className="pt-1.5 pb-2.5 px-1 text-center align-middle whitespace-nowrap">
                                {sponsorInfo.hasSponsor ? (
                                  sponsorInfo.cashAmount > 0 && sponsorInfo.items.length === 0 ? (
                                    <span className="font-mono font-bold text-emerald-700 text-[10.5px]">
                                      {sponsorInfo.cashAmount.toLocaleString()}
                                    </span>
                                  ) : sponsorInfo.items.length > 0 && sponsorInfo.cashAmount === 0 ? (
                                    <span className="font-bold text-purple-800 text-[10px] leading-tight block">
                                      สิ่งของ
                                    </span>
                                  ) : (
                                    <div className="space-y-0.5 leading-tight">
                                      <span className="font-mono font-bold text-emerald-700 text-[9.5px] block">
                                        {sponsorInfo.cashAmount.toLocaleString()}
                                      </span>
                                      <span className="font-bold text-purple-800 text-[8.5px] block">
                                        สิ่งของ
                                      </span>
                                    </div>
                                  )
                                ) : (
                                  <span className="text-slate-400 font-mono text-[10px]">-</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-slate-400 italic">
                            ยังไม่มีข้อมูลการลงทะเบียนของแขกรับเชิญ
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      {pg.sectionTotalPages > 1 ? (
                        <>
                          {/* แถวที่ 1: ยอดรวมเฉพาะหน้านี้ (ตัวหนังสือบาง) */}
                          <tr className="bg-slate-50 border-t-2 border-slate-300">
                            <td
                              colSpan={6}
                              className="pt-1 pb-1.5 px-3 text-right text-slate-700 font-normal border-r border-slate-200 text-[10px]"
                            >
                              ยอดรวมเฉพาะหน้านี้ ({pg.items.length} รายการ):
                            </td>
                            <td className="pt-1 pb-1.5 px-1 text-center text-slate-700 font-mono font-normal text-[10px] whitespace-nowrap border-r border-slate-200">
                              {pg.pageRegTotalAmount.toLocaleString()}
                            </td>
                            <td className="pt-1 pb-1.5 px-1 text-center text-slate-600 font-mono font-normal text-[10px] whitespace-nowrap">
                              {pg.pageSponsorCashTotal > 0 ? pg.pageSponsorCashTotal.toLocaleString() : "-"}
                            </td>
                          </tr>

                          {/* แถวที่ 2: ยอดรวมทั้งสิ้น (ตัวหนังสือหนา) */}
                          <tr className="bg-slate-100 font-bold border-t border-slate-300">
                            <td
                              colSpan={6}
                              className="pt-1.5 pb-2 px-3 text-right text-slate-900 border-r border-slate-300 font-bold text-[10px]"
                            >
                              ยอดรวมชำระทั้งสิ้น ({pg.totalItemsCount} รายการ):
                            </td>
                            <td className="pt-1.5 pb-2 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                              {pg.sectionRegGrandTotal.toLocaleString()}
                            </td>
                            <td className="pt-1.5 pb-2 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                              {pg.sectionSponsorCashGrandTotal > 0 ? pg.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                          <td
                            colSpan={6}
                            className="pt-1.5 pb-2.5 px-3 text-right text-slate-800 border-r border-slate-300 font-bold text-[10px]"
                          >
                            ยอดรวมชำระทั้งสิ้น ({pg.totalItemsCount} รายการ):
                          </td>
                          <td className="pt-1.5 pb-2.5 px-1 text-center text-slate-900 font-mono font-bold text-[10.5px] whitespace-nowrap border-r border-slate-300">
                            {pg.sectionRegGrandTotal.toLocaleString()}
                          </td>
                          <td className="pt-1.5 pb-2.5 px-1 text-center text-emerald-800 font-mono font-bold text-[10.5px] whitespace-nowrap">
                            {pg.sectionSponsorCashGrandTotal > 0 ? pg.sectionSponsorCashGrandTotal.toLocaleString() : "-"}
                          </td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                )}

                {/* Print Inviter Summary Table */}
                {pg.dataType === "inviterSummary" && (
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr
                        className="text-white text-left font-bold"
                        style={{ backgroundColor: headerBgColor }}
                      >
                        <th className="py-1.5 px-1.5 text-center w-12 border border-slate-300">อันดับ</th>
                        <th className="py-1.5 px-2.5 border border-slate-300 min-w-[140px]">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                        <th className="py-1.5 px-1.5 text-center w-20 border border-slate-300">สังกัด</th>
                        <th className="py-1.5 px-1.5 text-center w-20 border border-slate-300">จำนวน</th>
                        <th className="py-1.5 px-2.5 border border-slate-300 min-w-[200px]">รายชื่อแขกรับเชิญที่เชิญมา</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pg.items.length > 0 ? (
                        pg.items.map((row, rIdx) => {
                          const rank = pg.startIndex + rIdx;
                          const isRotary = (row.club || "").includes("โรตารี่");

                          return (
                            <tr
                              key={row.inviterName || rIdx}
                              className={`border-b border-slate-300 ${
                                rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                              }`}
                            >
                              {/* อันดับ - กึ่งกลางแนวตั้ง */}
                              <td className="pt-2 pb-2.5 px-1.5 text-center font-bold font-mono text-slate-700 text-xs border-r border-slate-200 align-middle">
                                {rank}
                              </td>

                              {/* ชื่อ - นามสกุล (ชื่อเล่น) ผู้เชิญ - ติดแถวบนแนวตั้ง */}
                              <td className="py-2 px-2.5 border-r border-slate-200 align-top">
                                <span className="font-bold text-slate-900 block leading-tight pt-0.5">
                                  {row.inviterName}
                                  {row.inviterNickname && (
                                    <span className="font-semibold text-indigo-700 ml-1">
                                      ({row.inviterNickname})
                                    </span>
                                  )}
                                </span>
                              </td>

                              {/* สังกัด - ติดแถวบนแนวตั้ง */}
                              <td className="py-2 px-1.5 text-center border-r border-slate-200 whitespace-nowrap align-top">
                                <div className="pt-0.5">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                      isRotary
                                        ? "bg-red-100 text-red-700 border border-red-300"
                                        : "bg-blue-100 text-blue-700 border border-blue-300"
                                    }`}
                                  >
                                    {row.club || "สงสพัท"}
                                  </span>
                                </div>
                              </td>

                              {/* จำนวน - ติดแถวบนแนวตั้ง */}
                              <td className="py-2 px-1.5 text-center border-r border-slate-200 whitespace-nowrap align-top">
                                <div className="pt-0.5">
                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-indigo-100 text-indigo-800 border border-indigo-200">
                                    {row.count} คน
                                  </span>
                                </div>
                              </td>

                              {/* รายชื่อแขกรับเชิญที่เชิญมา - ติดแถวบนแนวตั้ง */}
                              <td className="py-2 px-2.5 align-top">
                                <div className="space-y-1 pt-0.5">
                                  {row.guests.map((g, gIdx) => (
                                    <div
                                      key={g.ticketNo || gIdx}
                                      className="flex items-center text-[10px] leading-tight text-slate-800"
                                    >
                                      <span className="font-mono font-bold text-slate-400 w-4 text-right mr-1.5 shrink-0">
                                        {gIdx + 1}.
                                      </span>
                                      <span className="font-bold text-slate-900">{g.name}</span>
                                      {g.nickname && (
                                        <span className="font-medium text-slate-600 ml-1">
                                          ({g.nickname})
                                        </span>
                                      )}
                                      {g.ticketNo && (
                                        <span className="ml-2 font-mono text-[9px] px-1 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                          {g.ticketNo}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan="5" className="py-12 text-center text-slate-400 italic">
                            ยังไม่มีข้อมูลสมาชิกที่เชิญแขกรับเชิญ
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}

                {/* Print Sponsor Table */}
                {pg.dataType === "sponsor" && (
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr className="bg-pink-600 text-white text-left font-bold">
                        <th className="py-1.5 px-1.5 text-center w-10 border border-slate-300">ลำดับ</th>
                        <th className="py-1.5 px-2.5 border border-slate-300">ชื่อผู้สนับสนุน / หน่วยงาน</th>
                        <th className="py-1.5 px-1.5 text-center w-20 border border-slate-300">สังกัด</th>
                        <th className="py-1.5 px-1.5 text-center w-22 border border-slate-300">ประเภท</th>
                        <th className="py-1.5 px-2.5 border border-slate-300">รายละเอียดการสนับสนุน</th>
                        <th className="py-1.5 px-1.5 text-center w-26 border border-slate-300">แหล่งที่มา</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pg.items.map((row, rIdx) => {
                        const rowNum = pg.startIndex + rIdx;
                        const isCash = row.sponsorType === "cash" || Number(row.amount) > 0;

                        return (
                          <tr
                            key={row.id || rIdx}
                            className={`border-b border-slate-300 ${
                              rIdx % 2 === 0 ? "bg-white" : "bg-slate-50"
                            }`}
                          >
                            <td className="pt-1.5 pb-2.5 px-1.5 text-center font-bold text-slate-500 font-mono border-r border-slate-200 align-middle">
                              {rowNum}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-2.5 border-r border-slate-200 align-middle">
                              <span className="font-bold text-slate-900 block leading-tight">
                                {row.name}
                              </span>
                              {row.organization && (
                                <span className="text-[9.5px] text-slate-500 block leading-tight mt-0.5">
                                  {row.organization}
                                </span>
                              )}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1.5 text-center border-r border-slate-200 whitespace-nowrap align-middle">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                                {row.club || "ทั่วไป"}
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1.5 text-center border-r border-slate-200 whitespace-nowrap align-middle">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-bold whitespace-nowrap ${
                                  isCash
                                    ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                    : "bg-purple-100 text-purple-800 border border-purple-300"
                                }`}
                              >
                                {isCash ? "💵 เงินสด" : "🎁 ของสนับสนุน"}
                              </span>
                            </td>
                            <td className="pt-1.5 pb-2.5 px-2.5 border-r border-slate-200 align-middle">
                              {isCash ? (
                                <span className="font-bold text-emerald-700 font-mono text-xs">
                                  ฿{Number(row.amount || 0).toLocaleString()} บาท
                                </span>
                              ) : (
                                <div>
                                  <span className="font-bold text-purple-900 block leading-tight">
                                    {row.itemName}
                                  </span>
                                  {row.itemQuantity && (
                                    <span className="text-[9.5px] text-slate-600 block leading-tight mt-0.5">
                                      จำนวน: {row.itemQuantity}
                                    </span>
                                  )}
                                  {row.itemNote && (
                                    <span className="text-[9.5px] text-slate-500 italic block leading-tight mt-0.5">
                                      {row.itemNote}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="pt-1.5 pb-2.5 px-1.5 text-center text-[9.5px] font-medium text-slate-600 whitespace-nowrap align-middle">
                              {row.source || "สนับสนุนกิจกรรม"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-pink-50 font-bold border-t-2 border-pink-400">
                        <td
                          colSpan={4}
                          className="pt-1.5 pb-2.5 px-3 text-right text-pink-900 font-bold text-[10.5px] border-r border-pink-200"
                        >
                          ยอดรวมผู้สนับสนุนทั้งหมด ({pg.totalItemsCount} รายการ):
                        </td>
                        <td
                          colSpan={2}
                          className="pt-1.5 pb-2.5 px-3 text-left font-bold text-[10.5px]"
                        >
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span className="text-emerald-700 font-mono font-bold">
                              💵 เงินสดรวม: ฿{pg.sectionSponsorCashGrandTotal.toLocaleString()} บาท
                            </span>
                            {pg.sectionSponsorItemGrandTotal > 0 && (
                              <span className="text-purple-700 font-bold">
                                🎁 สิ่งของ / รางวัลรวม: {pg.sectionSponsorItemGrandTotal} รายการ
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}

                {/* Print Shirt Summary Table */}
                {pg.dataType === "shirtSummary" && renderShirtSummarySection(pg, headerBgColor)}

                {/* Print Sheet Footer */}
                <div className="pt-3 mt-4 border-t border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">
                    แผ่นที่ {pg.pageNumber}: {pg.categoryTitle} ({pg.pageLabel}) • งานสังสรรค์ปีใหม่ SME FAN 2026
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-800">
                    แผ่นที่ {pg.pageNumber} จาก {a4Pages.length} ({printTimestamp.timeStr})
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================= */}
      {/* SHARE OPTIONS MODAL (Fixes LINE Multi-Image Reorder Issue) */}
      {/* ========================================================= */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="bg-slate-900 border border-white/20 rounded-2xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 text-white relative animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#06C755]/20 border border-[#06C755]/40 flex items-center justify-center text-[#06C755]">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-white">
                    เลือกวิธีแชร์เข้า LINE
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ป้องกันปัญหาระบบอินเทอร์เน็ตส่งภาพสลับหน้า
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Option 1: ส่งเฉพาะข้อความสรุปอย่างเดียว (ทันที ไม่ต้องรอสร้างรูป) */}
              <div
                onClick={() => {
                  setShowShareModal(false);
                  handleShareTextOnly(
                    lineShareSummaryText,
                    "summary_text",
                    "สรุปการลงทะเบียนเข้าร่วมกิจกรรมปีใหม่ SME FAN 2026"
                  );
                }}
                className="group relative p-3.5 rounded-2xl bg-gradient-to-r from-teal-950/70 via-slate-800 to-slate-800/90 border-2 border-teal-500/50 hover:border-teal-400 transition-all cursor-pointer hover:scale-[1.01] shadow-lg"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-500 text-slate-950 uppercase tracking-wider">
                      📝 ข้อความสรุปอย่างเดียว • ส่งทันที
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-white group-hover:text-teal-300 transition-colors">
                    ส่งข้อความสรุปภาพรวมเข้า LINE (ไม่มีรูป)
                  </h4>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    ส่งสรุปยอดผู้ลงทะเบียน ยอดเงิน แขกรับเชิญ ผู้สนับสนุน และเสื้อที่ระลึก เป็นข้อความอย่างเดียวทันที
                  </p>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-teal-300 pt-2 border-t border-teal-500/20">
                  <span className="flex items-center space-x-1">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>กดส่งเฉพาะข้อความสรุปทันที</span>
                  </span>
                  <span>➔</span>
                </div>
              </div>

              {/* Option 2: เตรียมรูปทั้งหมด -> เลือกส่งแยกตามเรื่อง / แบ่งชุด / ทั้งหมด */}
              <div
                onClick={() => {
                  setShowShareModal(false);
                  handleShareSeparatedImages("topics");
                }}
                className="group relative p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/70 via-slate-800 to-slate-800/90 border-2 border-emerald-500/60 hover:border-emerald-400 transition-all cursor-pointer hover:scale-[1.01] shadow-lg"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#06C755] text-white uppercase tracking-wider">
                      💬 LINE • เตรียมรูป {a4Pages.length} แผ่น
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      แยกส่งตามเรื่อง / แบ่งชุดได้
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-white group-hover:text-emerald-300 transition-colors">
                    เตรียมรูป A4 ทั้ง {a4Pages.length} แผ่น (เลือกส่งเป็นเรื่อง / แบ่งชุด)
                  </h4>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    สร้างรูปครบทุกแผ่นในครั้งเดียว แล้วเลือกส่งได้อิสระ: ส่งเฉพาะข้อความสรุป, แยกส่งทีละเรื่องพร้อมหัวรายงานสรุป, หรือแบ่งชุดละ 10 รูป
                  </p>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-emerald-400 pt-2 border-t border-emerald-500/20">
                  <span className="flex items-center space-x-1">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>เตรียมรูปทั้ง {a4Pages.length} แผ่นเพื่อเลือกแชร์เข้า LINE</span>
                  </span>
                  <span>➔</span>
                </div>
              </div>

              {/* Option 3: Send directly to Telegram Group */}
              <div
                onClick={() => {
                  setShowShareModal(false);
                  handleShareToTelegramSeparated();
                }}
                className="group p-3.5 rounded-2xl bg-gradient-to-r from-sky-950/70 via-slate-800 to-slate-800/90 border-2 border-sky-500/60 hover:border-sky-400 transition-all cursor-pointer hover:scale-[1.01] shadow-lg"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-500 text-slate-950 uppercase tracking-wider">
                      ✈️ TELEGRAM
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-white group-hover:text-sky-300 transition-colors flex items-center space-x-1.5">
                    <span>แชร์ส่งเข้ากลุ่ม Telegram (ส่งแยก {a4Pages.length} รูปต่อเนื่อง)</span>
                  </h4>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    ส่งรูปเอกสาร A4 ทั้ง {a4Pages.length} แผ่นเรียงลำดับ 01 ถึง {String(a4Pages.length).padStart(2, "0")} ตรงเข้ากลุ่ม <strong>"กิจกรรมปีใหม่ SME FAN"</strong> ทันที พร้อมแคปชันสรุปยอด Real-time
                  </p>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-sky-400 pt-2 border-t border-sky-500/20">
                  <span className="flex items-center space-x-1">
                    <Send className="w-3.5 h-3.5" />
                    <span>กดส่งเข้ากลุ่ม Telegram ทันที</span>
                  </span>
                  <span>➔</span>
                </div>
              </div>
            </div>

            {/* Quick Tip Alert */}
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 text-[11px] text-amber-200/90 leading-relaxed">
              💡 <strong>ข้อแนะนำ:</strong> การส่งรูปแยก {a4Pages.length} แผ่นเข้า LINE ทุกรูปจะมีเลขลำดับกำกับ 01 ถึง {String(a4Pages.length).padStart(2, "0")} ชัดเจน หรือสามารถกด <strong>"แชร์แผ่นนี้"</strong> ในแต่ละแผ่นเพื่อส่งเฉพาะหน้าที่ต้องการได้ทันทีครับ
            </div>

            <div className="pt-1 flex items-center justify-between border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setShowShareModal(false);
                  handleDownloadMergedLongImage();
                }}
                className="text-xs text-slate-400 hover:text-amber-300 flex items-center space-x-1 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>หรือ บันทึกรูปยาวลงเครื่อง</span>
              </button>

              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="py-1 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* READY-TO-SHARE HUB MODAL (Text-Only + Topic-by-Topic + 10-File Batching) */}
      {/* ========================================================= */}
      {preparedShareData && (() => {
        const files = preparedShareData.files || [];
        const pageFiles = preparedShareData.pageFiles || [];
        const totalFiles = files.length;
        const BATCH_SIZE = 10;
        const batches = [];
        for (let start = 0; start < totalFiles; start += BATCH_SIZE) {
          batches.push({
            index: batches.length,
            startNum: start + 1,
            endNum: Math.min(start + BATCH_SIZE, totalFiles),
            files: files.slice(start, start + BATCH_SIZE)
          });
        }

        // Group prepared files by report topic (categoryId 1..7)
        const topicGroups = [];
        const topicMap = new Map();
        pageFiles.forEach(({ page, file }) => {
          if (!topicMap.has(page.categoryId)) {
            const g = {
              categoryId: page.categoryId,
              categoryTitle: page.categoryTitle,
              headerColorType: page.headerColorType,
              dataType: page.dataType,
              pages: [],
              files: []
            };
            topicMap.set(page.categoryId, g);
            topicGroups.push(g);
          }
          const g = topicMap.get(page.categoryId);
          g.pages.push(page);
          g.files.push(file);
        });
        const hasTopics = topicGroups.length > 1;
        const activeTab = hasTopics ? readyShareTab : "batches";

        const getTopicDotColor = (colorType) =>
          colorType === "blue"
            ? "#3b82f6"
            : colorType === "red"
            ? "#ef4444"
            : colorType === "purple"
            ? "#8b5cf6"
            : colorType === "indigo"
            ? "#6366f1"
            : colorType === "emerald"
            ? "#10b981"
            : "#ec4899";

        let canShareAll = false;
        let canShareBatch = false;
        try {
          canShareAll = Boolean(navigator.canShare && navigator.canShare({ files }));
        } catch (e) {
          canShareAll = false;
        }
        try {
          canShareBatch = Boolean(
            batches[0] && navigator.canShare && navigator.canShare({ files: batches[0].files })
          );
        } catch (e) {
          canShareBatch = false;
        }

        const isSummaryTextSent = Boolean(sharedBatchKeys["summary_text_only"]);

        return (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn"
            onClick={() => setPreparedShareData(null)}
          >
            <div
              className="bg-slate-900 border border-emerald-500/40 rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-5 shadow-2xl space-y-3.5 text-white relative max-h-[92vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-white/10 shrink-0">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#06C755]/20 border border-[#06C755]/50 flex items-center justify-center text-[#06C755] shrink-0">
                    <Check className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-white">
                      เตรียมรูป A4 ครบทั้ง {totalFiles} แผ่นแล้ว!
                    </h3>
                    <p className="text-[11px] text-emerald-300/90">
                      เลือกส่งข้อความสรุป แยกส่งตามเรื่อง หรือแบ่งชุดเข้า LINE ได้ทันที
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreparedShareData(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Inline Error Notice if an OS share attempt fails */}
              {shareErrorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-[11px] text-rose-200 leading-relaxed shrink-0">
                  ⚠️ {shareErrorMsg}
                </div>
              )}

              {/* Scrollable Main Content */}
              <div className="overflow-y-auto space-y-3 pr-0.5 flex-1">
                {/* 1. Dedicated Text-Only Summary Button */}
                <button
                  type="button"
                  onClick={() =>
                    handleShareTextOnly(
                      preparedShareData.text || lineShareSummaryText,
                      "summary_text_only",
                      preparedShareData.title
                    )
                  }
                  className={`w-full py-2.5 px-3.5 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-between transition-all active:scale-95 cursor-pointer border ${
                    isSummaryTextSent
                      ? "bg-teal-950/70 text-teal-300 border-teal-500/50"
                      : "bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white border-teal-400/50 shadow-md"
                  }`}
                >
                  <span className="flex items-center space-x-2 text-left">
                    <span className="text-base leading-none">{isSummaryTextSent ? "✅" : "📝"}</span>
                    <span>ส่งเฉพาะข้อความสรุปภาพรวม (ข้อความอย่างเดียว)</span>
                  </span>
                  <span className="text-[11px] shrink-0 ml-2 font-extrabold">
                    {isSummaryTextSent ? "ส่งแล้ว ✓" : "ส่ง LINE ➔"}
                  </span>
                </button>

                {/* 2. Mode Tabs: แยกส่งตามเรื่อง vs แบ่งชุด / ทั้งหมด */}
                {hasTopics && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setReadyShareTab("topics")}
                      className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activeTab === "topics"
                          ? "bg-[#06C755] text-white shadow"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      📑 แยกส่งตามเรื่อง ({topicGroups.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReadyShareTab("batches")}
                      className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activeTab === "batches"
                          ? "bg-[#06C755] text-white shadow"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      📦 แบ่งชุด / ทั้งหมด ({totalFiles})
                    </button>
                  </div>
                )}

                {/* TAB A: TOPIC-BY-TOPIC SHARING (7 Reports with per-topic headers) */}
                {activeTab === "topics" && hasTopics && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-400 leading-relaxed px-0.5">
                      💡 แนะนำ: กด <strong className="text-teal-300">"📝 หัวเรื่อง"</strong> เพื่อส่งข้อความสรุปนำก่อน แล้วกด <strong className="text-emerald-300">"🖼️ แชร์รูป"</strong> ในแต่ละเรื่อง จะอ่านง่ายเป็นสัดส่วนในกลุ่ม LINE ครับ
                    </p>

                    {topicGroups.map((group, idx) => {
                      const headerKey = `topic_text_${group.categoryId}`;
                      const imgKey = `topic_img_${group.categoryId}`;
                      const isHeaderDone = Boolean(sharedBatchKeys[headerKey]);
                      const isImgDone = Boolean(sharedBatchKeys[imgKey]);
                      const firstNum = String(group.pages[0]?.pageNumber || 1).padStart(2, "0");
                      const lastNum = String(group.pages[group.pages.length - 1]?.pageNumber || firstNum).padStart(2, "0");
                      const rangeLabel = group.pages.length > 1 ? `แผ่น ${firstNum}-${lastNum}` : `แผ่น ${firstNum}`;
                      const topicText = buildTopicSummaryText(group, idx, topicGroups.length);
                      const shortStats = getTopicShortStats(group);
                      const dotColor = getTopicDotColor(group.headerColorType);

                      return (
                        <div
                          key={group.categoryId}
                          className={`p-3 rounded-2xl border transition-all space-y-2 ${
                            isImgDone
                              ? "bg-emerald-950/35 border-emerald-500/40"
                              : "bg-slate-800/80 border-white/10"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center space-x-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <span className="text-xs font-extrabold text-white leading-snug">
                                  {idx + 1}. {group.categoryTitle}
                                </span>
                              </div>
                              <p className="text-[10.5px] text-slate-300 mt-0.5 pl-4">
                                {shortStats}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-950/80 text-slate-300 border border-white/10 shrink-0">
                              {group.files.length} รูป • {rangeLabel}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 pl-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleShareTextOnly(
                                  topicText,
                                  headerKey,
                                  `${group.categoryTitle} - SME FAN 2026`
                                )
                              }
                              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center space-x-1 transition-all active:scale-95 cursor-pointer border ${
                                isHeaderDone
                                  ? "bg-teal-950/70 text-teal-300 border-teal-500/40"
                                  : "bg-slate-900 hover:bg-slate-700 text-teal-300 border-teal-500/35"
                              }`}
                            >
                              <span>{isHeaderDone ? "✓ หัวเรื่องแล้ว" : "📝 ส่งหัวเรื่อง"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleTriggerPreparedShare(
                                  group.files,
                                  imgKey,
                                  topicText,
                                  `${group.categoryTitle} - SME FAN 2026`
                                )
                              }
                              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center space-x-1 transition-all active:scale-95 cursor-pointer border ${
                                isImgDone
                                  ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/50"
                                  : "bg-[#06C755] hover:bg-[#05b34c] text-white border-emerald-400/50 shadow-sm"
                              }`}
                            >
                              <Share2 className="w-3 h-3 shrink-0" />
                              <span>
                                {isImgDone
                                  ? `✓ แชร์ ${group.files.length} รูปแล้ว`
                                  : `แชร์ ${group.files.length} รูป ➔`}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* TAB B: ALL / 10-FILE BATCHES */}
                {activeTab === "batches" && (
                  <div className="space-y-2.5">
                    {canShareAll && (
                      <button
                        type="button"
                        onClick={() => handleTriggerPreparedShare(files, "all", true)}
                        className="w-full py-3 px-4 rounded-2xl bg-[#06C755] hover:bg-[#05b34c] text-white font-extrabold text-sm shadow-lg shadow-emerald-950/60 flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>
                          {sharedBatchKeys["all"]
                            ? `✓ แชร์ทั้งหมด ${totalFiles} แผ่นแล้ว (กดแชร์ซ้ำได้)`
                            : `แชร์ทั้งหมด ${totalFiles} แผ่นเข้า LINE ทันที`}
                        </span>
                      </button>
                    )}

                    {totalFiles > BATCH_SIZE && canShareBatch && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-300 font-semibold">
                          {canShareAll
                            ? `หรือ แบ่งชุดแชร์ (กรณี LINE รับได้ทีละไม่เกิน ${BATCH_SIZE} รูป):`
                            : `กดแชร์ทีละชุด (ครบทั้ง ${totalFiles} แผ่น ไม่ต้องรอสร้างรูปใหม่):`}
                        </div>
                        <div className="space-y-2">
                          {batches.map((b) => {
                            const key = `batch_${b.index}`;
                            const isDone = Boolean(sharedBatchKeys[key]);
                            const startPad = String(b.startNum).padStart(2, "0");
                            const endPad = String(b.endNum).padStart(2, "0");
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => handleTriggerPreparedShare(b.files, key, b.index === 0)}
                                className={`w-full py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center justify-between transition-all active:scale-95 cursor-pointer border ${
                                  isDone
                                    ? "bg-emerald-950/70 text-emerald-300 border-emerald-500/50"
                                    : !canShareAll
                                    ? "bg-[#06C755] hover:bg-[#05b34c] text-white border-emerald-400 shadow-md"
                                    : "bg-slate-800 hover:bg-slate-700 text-white border-white/15"
                                }`}
                              >
                                <span className="flex items-center space-x-2">
                                  {isDone ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
                                  <span>
                                    ชุดที่ {b.index + 1}: แผ่นที่ {startPad} - {endPad} ({b.files.length} รูป{b.index === 0 ? " + ข้อความสรุป" : ""})
                                  </span>
                                </span>
                                <span className="text-[11px] opacity-90">{isDone ? "แชร์แล้ว ✓" : "แชร์ ➔"}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {!canShareAll && !canShareBatch && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                        💡 อุปกรณ์/เบราว์เซอร์นี้ไม่รองรับการส่งหลายไฟล์พร้อมกันโดยตรง สามารถกด <strong>"บันทึกลงเครื่อง"</strong> ด้านล่าง หรือกด <strong>"ส่งเฉพาะข้อความสรุป"</strong> ด้านบนได้เลยครับ
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer Utility Bar */}
              <div className="space-y-2 pt-2.5 border-t border-white/10 shrink-0">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>คัดลอกข้อความสรุป</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadPreparedFiles}
                    disabled={isProcessing}
                    className="py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>บันทึกลงเครื่อง ({totalFiles})</span>
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPreparedShareData(null)}
                    className="py-1.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    ปิดหน้าต่างนี้
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
