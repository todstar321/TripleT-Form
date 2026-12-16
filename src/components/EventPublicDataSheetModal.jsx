import React, { useState, useMemo, useEffect } from "react";
import { 
  X, 
  Search, 
  Printer, 
  FileSpreadsheet, 
  Users, 
  HeartHandshake, 
  DollarSign, 
  Gift, 
  Sparkles,
  CheckCircle2,
  Building2,
  Calendar,
  Layers
} from "lucide-react";
import { fetchSponsorsFromCloud } from "../utils/supabaseClient";
import EventA4PrintModal from "./EventA4PrintModal";

export default function EventPublicDataSheetModal({
  isOpen,
  onClose,
  registrations = [],
  sponsors = [],
  eventConfig = {}
}) {
  if (!isOpen) return null;

  // Main Club Tab: 'all' | 'สงสพัท' | 'โรตารี่'
  const [activeClubTab, setActiveClubTab] = useState("all");

  // Sub Tab: 'attendees' | 'sponsors'
  const [activeSubTab, setActiveSubTab] = useState("attendees");

  // Search filter inside table
  const [searchQuery, setSearchQuery] = useState("");

  // Live sponsors state synced with cloud
  const [liveSponsors, setLiveSponsors] = useState(sponsors);

  // A4 Print & Export Modal State
  const [isA4PrintModalOpen, setIsA4PrintModalOpen] = useState(false);

  useEffect(() => {
    setLiveSponsors(sponsors);
  }, [sponsors]);

  useEffect(() => {
    if (isOpen) {
      fetchSponsorsFromCloud()
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            setLiveSponsors(data);
          }
        })
        .catch((err) => console.error("Cloud sponsor refresh error:", err));
    }
  }, [isOpen]);

  // Print Mode trigger: opens dedicated A4 multi-page document hub
  const handlePrint = () => {
    setIsA4PrintModalOpen(true);
  };

  // 1. Combine All Sponsors (Auto-sync excess payments + direct sponsors)
  const consolidatedSponsors = useMemo(() => {
    const list = [];
    const seenExcessKeys = new Set();

    // 1.1 Ingest excess payments from registrations
    registrations.forEach(r => {
      const paid = Number(r.paidAmount || r.amount || 0);
      const fee = Number(r.amount || 500);
      if (paid > fee) {
        const excess = paid - fee;
        seenExcessKeys.add(`${r.name}_${excess}`);
        list.push({
          id: `reg_excess_${r.ticketNo}`,
          name: r.name,
          nickname: r.nickname || "",
          phone: r.phone || "",
          club: r.club || "สงสพัท",
          organization: r.regType === 'member' ? `สมาชิก${r.club || 'สงสพัท'}` : (r.club || "แขกผู้มีเกียรติ"),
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

    // 1.2 Ingest direct sponsors
    liveSponsors.forEach(s => {
      list.push({
        id: s.id,
        name: s.name,
        nickname: s.nickname || "",
        phone: s.phone || "",
        club: s.club || "สงสพัท",
        organization: s.organization || (s.memberType === 'member' ? `สมาชิก${s.club || 'สงสพัท'}` : "ผู้สนับสนุนภายนอก"),
        sponsorType: s.sponsorType || "cash",
        amount: Number(s.amount || 0),
        itemName: s.itemName || "",
        itemQuantity: s.itemQuantity || "",
        itemNote: s.itemNote || "",
        source: s.source === "registration_excess" ? "เงินสนับสนุนพร้อมลงทะเบียน" : "สนับสนุนกิจกรรม",
        createdAt: s.createdAt || ""
      });
    });

    const getTimeMs = (s) => {
      if (s?.createdAt) {
        const parsed = Date.parse(s.createdAt);
        if (!Number.isNaN(parsed)) return parsed;
      }
      if (typeof s?.id === "string") {
        const match = s.id.match(/^sp_(\d+)_/);
        if (match) {
          const ms = Number(match[1]);
          if (!Number.isNaN(ms)) return ms;
        }
      }
      return Number.MAX_SAFE_INTEGER;
    };

    return list.sort((a, b) => {
      const isCashA = a.sponsorType === "cash" || Number(a.amount) > 0;
      const isCashB = b.sponsorType === "cash" || Number(b.amount) > 0;
      if (isCashA !== isCashB) return isCashA ? -1 : 1;
      if (isCashA && isCashB) {
        const amountDiff = (Number(b.amount) || 0) - (Number(a.amount) || 0);
        if (amountDiff !== 0) return amountDiff;
      }
      const timeDiff = getTimeMs(a) - getTimeMs(b);
      if (timeDiff !== 0) return timeDiff;
      return (a.name || "").localeCompare(b.name || "", "th");
    });
  }, [registrations, liveSponsors]);

  // 2. Filter Attendees by Selected Main Club Tab and Search Query
  const filteredAttendees = useMemo(() => {
    return registrations.filter(r => {
      // Club filter
      if (activeClubTab !== "all") {
        const attendeeClub = r.club || "สงสพัท";
        if (!attendeeClub.includes(activeClubTab)) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.name?.toLowerCase().includes(q);
        const matchNick = r.nickname?.toLowerCase().includes(q);
        const matchTicket = r.ticketNo?.toLowerCase().includes(q);
        const matchPhone = r.phone?.includes(q);
        const matchClub = r.club?.toLowerCase().includes(q);
        if (!matchName && !matchNick && !matchTicket && !matchPhone && !matchClub) return false;
      }
      return true;
    }).sort((a, b) => {
      const numA = parseInt((a.ticketNo || "").replace(/\D/g, "")) || 0;
      const numB = parseInt((b.ticketNo || "").replace(/\D/g, "")) || 0;
      return numA - numB;
    });
  }, [registrations, activeClubTab, searchQuery]);

  // 3. Filter Sponsors by Selected Main Club Tab and Search Query
  const filteredSponsors = useMemo(() => {
    return consolidatedSponsors.filter(s => {
      // Club filter
      if (activeClubTab !== "all") {
        const sponsorClub = s.club || "สงสพัท";
        if (!sponsorClub.includes(activeClubTab)) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = s.name?.toLowerCase().includes(q);
        const matchNick = s.nickname?.toLowerCase().includes(q);
        const matchOrg = s.organization?.toLowerCase().includes(q);
        const matchItem = s.itemName?.toLowerCase().includes(q);
        if (!matchName && !matchNick && !matchOrg && !matchItem) return false;
      }
      return true;
    });
  }, [consolidatedSponsors, activeClubTab, searchQuery]);

  // Helper to find member info
  const findMemberInfo = (searchName) => {
    if (!searchName || typeof searchName !== "string") return null;
    const clean = searchName.trim().toLowerCase();
    if (!clean || clean === "-" || clean === "ไม่มี") return null;

    const membersList = eventConfig?.members || [];
    let match = membersList.find((m) => (m.name || "").trim().toLowerCase() === clean);
    if (match) return match;

    match = membersList.find((m) => {
      const mName = (m.name || "").trim().toLowerCase();
      return mName && (clean.includes(mName) || mName.includes(clean));
    });
    if (match) return match;

    match = registrations.find((r) => (r.name || "").trim().toLowerCase() === clean);
    if (match) return match;

    match = registrations.find((r) => {
      const rName = (r.name || "").trim().toLowerCase();
      return rName && (clean.includes(rName) || rName.includes(clean));
    });
    return match || null;
  };

  const formatRecommenderDisplay = (recName) => {
    if (!recName || recName === "-" || recName === "ไม่มี") return "-";
    if (/\(.*?\)/.test(recName)) return recName;
    const cleanName = recName.trim();
    const member = findMemberInfo(cleanName);
    if (member && member.nickname) {
      return `${member.name} (${member.nickname})`;
    }
    return cleanName;
  };

  // 3.1 Filter Guests by Selected Main Club Tab and Search Query
  const filteredGuests = useMemo(() => {
    return registrations.filter(r => {
      const isGuest = r.regType === "guest" || r.regType === "แขก" || r.regType === "บุคคลทั่วไป/แขก" ||
        (r.regType && r.regType !== "member" && r.regType !== "สมาชิก") ||
        (r.recommender && r.recommender.trim() && r.recommender.trim() !== "-" && !(eventConfig?.members || []).some(m => (m.name || "").trim().toLowerCase() === (r.name || "").trim().toLowerCase()));
      if (!isGuest) return false;

      if (activeClubTab !== "all") {
        const guestClub = r.club || "สงสพัท";
        if (!guestClub.includes(activeClubTab)) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.name?.toLowerCase().includes(q);
        const matchNick = r.nickname?.toLowerCase().includes(q);
        const matchTicket = r.ticketNo?.toLowerCase().includes(q);
        const matchPhone = r.phone?.includes(q);
        const matchRec = (r.recommender || r.recommenderName || "")?.toLowerCase().includes(q);
        if (!matchName && !matchNick && !matchTicket && !matchPhone && !matchRec) return false;
      }
      return true;
    }).sort((a, b) => {
      const numA = parseInt((a.ticketNo || "").replace(/\D/g, "")) || 0;
      const numB = parseInt((b.ticketNo || "").replace(/\D/g, "")) || 0;
      return numA - numB;
    });
  }, [registrations, activeClubTab, searchQuery, eventConfig]);

  // 3.2 Inviter Summary List (Leaderboard)
  const inviterSummaryList = useMemo(() => {
    const map = new Map();
    const allGuests = registrations.filter(r => {
      return r.regType === "guest" || r.regType === "แขก" || r.regType === "บุคคลทั่วไป/แขก" ||
        (r.regType && r.regType !== "member" && r.regType !== "สมาชิก") ||
        (r.recommender && r.recommender.trim() && r.recommender.trim() !== "-" && !(eventConfig?.members || []).some(m => (m.name || "").trim().toLowerCase() === (r.name || "").trim().toLowerCase()));
    });

    allGuests.forEach(guest => {
      const rawInviter = guest.recommender || guest.recommenderName || guest.inviter || "";
      const cleanInviter = rawInviter.trim();
      if (!cleanInviter || cleanInviter === "-" || cleanInviter === "ไม่มี") return;

      const baseName = cleanInviter.replace(/\s*\(.*?\)\s*/g, "").trim();
      const member = findMemberInfo(baseName || cleanInviter);

      const key = member ? member.name : (baseName || cleanInviter);
      const displayName = member ? member.name : (baseName || cleanInviter);
      const nickname = member?.nickname || "";
      const club = member?.club || guest.club || "สงสพัท";

      if (activeClubTab !== "all" && !club.includes(activeClubTab)) return;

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

    let list = Array.from(map.values()).map(item => ({
      ...item,
      count: item.guests.length
    }));

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(item => {
        const matchInviter = item.inviterName.toLowerCase().includes(q) || item.inviterNickname.toLowerCase().includes(q);
        const matchGuest = item.guests.some(g => g.name.toLowerCase().includes(q) || g.nickname.toLowerCase().includes(q));
        return matchInviter || matchGuest;
      });
    }

    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.inviterName.localeCompare(b.inviterName, "th");
    });

    return list;
  }, [registrations, activeClubTab, searchQuery, eventConfig]);

  // 4. Statistics Summary for currently active club tab
  const clubStats = useMemo(() => {
    const attendeesInClub = registrations.filter(r => {
      if (activeClubTab === "all") return true;
      return (r.club || "สงสพัท").includes(activeClubTab);
    });

    const sponsorsInClub = consolidatedSponsors.filter(s => {
      if (activeClubTab === "all") return true;
      return (s.club || "สงสพัท").includes(activeClubTab);
    });

    const totalCash = sponsorsInClub
      .filter(s => s.sponsorType === "cash")
      .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

    const totalItems = sponsorsInClub
      .filter(s => s.sponsorType === "item").length;

    return {
      attendeesCount: attendeesInClub.length,
      sponsorsCount: sponsorsInClub.length,
      totalCash,
      totalItems
    };
  }, [registrations, consolidatedSponsors, activeClubTab]);

  // Helper to extract and format payment information
  // เงื่อนไข:
  // 1. ถ้ายอดโอนเกินค่าลงทะเบียน (เช่น 1,500 แต่ค่าลงทะเบียน 500) ให้แสดง 500 พอ
  // 2. 500 บาท: ตัวหนังสือสีน้ำเงิน ตัวหนา
  // 3. 250 บาท: ตัวหนังสือสีน้ำเงิน ตัวบาง
  // 4. ฟรี: ตัวหนังสือสีแดง ตัวบาง
  const getAttendeePaymentInfo = (row) => {
    const isFree = Boolean(
      row?.isFree === true ||
      row?.paymentStatus === "free" ||
      row?.status === "free"
    );

    const rawAmt =
      row?.paidAmount !== undefined && row?.paidAmount !== null && !isNaN(Number(row?.paidAmount))
        ? Number(row.paidAmount)
        : (row?.amount !== undefined && row?.amount !== null && !isNaN(Number(row?.amount))
            ? Number(row.amount)
            : null);

    if (isFree || rawAmt === 0) {
      return {
        isFree: true,
        text: "ฟรี",
        amount: 0,
        className: "text-red-400 font-normal print:text-red-600"
      };
    }

    const regFee = Number(row?.amount || 500);
    const finalAmount = rawAmt !== null ? Math.min(rawAmt, regFee) : 500;

    let className = "text-blue-400 font-normal font-mono print:text-blue-700";
    if (finalAmount === 500) {
      className = "text-blue-400 font-bold font-mono print:text-blue-700";
    } else if (finalAmount === 250) {
      className = "text-blue-400 font-normal font-mono print:text-blue-700";
    }

    return {
      isFree: false,
      text: finalAmount.toLocaleString(),
      amount: finalAmount,
      className
    };
  };

  // Helper หาข้อมูลผู้สนับสนุนที่เชื่อมโยงกับผู้ลงทะเบียน
  const normalize = (s) => (s ? String(s).replace(/[\u0e4c\s]/g, "").trim().toLowerCase() : "");

  const getAttendeeSponsorInfo = (row) => {
    const normRowName = normalize(row.name);
    const normRowPhone = (row.phone || "").replace(/\D/g, "");
    const rowTicket = (row.ticketNo || "").trim().toUpperCase();

    const match = consolidatedSponsors.find((s) => {
      const sId = String(s.id || "");
      if (rowTicket && sId.includes(rowTicket)) return true;

      const normSName = normalize(s.name);
      if (normRowName && normSName) {
        if (normRowName === normSName) return true;
        if (normRowName.length >= 4 && (normRowName.includes(normSName) || normSName.includes(normRowName))) {
          return true;
        }
      }

      const normSPhone = (s.phone || "").replace(/\D/g, "");
      if (normRowPhone && normSPhone && normRowPhone.length >= 9 && normRowPhone === normSPhone) {
        return true;
      }
      return false;
    });

    if (!match) return { type: "none" };

    if (match.sponsorType === "cash") {
      return {
        type: "cash",
        amount: Number(match.amount || 0),
        source: match.source
      };
    }

    return {
      type: "item",
      itemName: match.itemName || "",
      itemQuantity: match.itemQuantity || "",
      itemNote: match.itemNote || "",
      source: match.source
    };
  };

  const totalAttendeesPaid = useMemo(() => {
    return filteredAttendees.reduce((sum, r) => sum + getAttendeePaymentInfo(r).amount, 0);
  }, [filteredAttendees]);

  const totalAttendeesSponsorCash = useMemo(() => {
    return filteredAttendees.reduce((sum, r) => {
      const s = getAttendeeSponsorInfo(r);
      return sum + (s.type === "cash" ? s.amount : 0);
    }, 0);
  }, [filteredAttendees, consolidatedSponsors]);

  const totalGuestsPaid = useMemo(() => {
    return filteredGuests.reduce((sum, r) => sum + getAttendeePaymentInfo(r).amount, 0);
  }, [filteredGuests]);

  const totalGuestsSponsorCash = useMemo(() => {
    return filteredGuests.reduce((sum, r) => {
      const s = getAttendeeSponsorInfo(r);
      return sum + (s.type === "cash" ? s.amount : 0);
    }, 0);
  }, [filteredGuests, consolidatedSponsors]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn overflow-y-auto print:p-0 print:bg-white print:fixed print:inset-0">
      <div 
        className="relative w-full max-w-5xl bg-slate-900 border border-white/15 rounded-3xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh] print:max-h-none print:border-none print:shadow-none print:bg-white print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Glow */}
        <div className="h-1.5 bg-gradient-to-r from-amber-500 via-emerald-500 to-indigo-500 shrink-0 print:hidden" />

        {/* Modal Window Header */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-950/60 print:bg-white print:border-b-2 print:border-gray-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0 print:hidden">
              <FileSpreadsheet className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white print:text-gray-900">
                  ตารางสรุปข้อมูลงานสังสรรค์ปีใหม่ SME FAN 2026
                </h2>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 print:border-gray-400 print:text-gray-800">
                  A4 / Excel View
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 print:text-gray-600">
                รายชื่อผู้ลงทะเบียนออนไลน์ และรายชื่อผู้สนับสนุนกิจกรรม (Read-Only)
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 self-end sm:self-auto print:hidden">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
              title="พิมพ์เอกสารออกทางเครื่องพิมพ์"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์ (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* แถบหลัก (MAIN TABS): แบ่ง 3 ส่วนเท่ากัน สไตล์ตัวคั่นสมุดเว้า */}
        {/* ======================================================== */}
        <div className="px-3 sm:px-6 pt-3 bg-slate-950/90 border-b border-white/10 print:hidden">
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {/* แท็บที่ 1: รวมทุกสังกัด */}
            <button
              type="button"
              onClick={() => setActiveClubTab("all")}
              className={`relative py-2.5 sm:py-3 px-2 text-center rounded-t-2xl font-black text-xs sm:text-sm transition-all cursor-pointer border-t border-x ${
                activeClubTab === "all"
                  ? "bg-slate-900 text-white border-white/20 shadow-xl z-10"
                  : "bg-slate-950 text-slate-400 hover:text-slate-200 border-white/5 hover:bg-slate-900/40"
              }`}
            >
              <div className="flex items-center justify-center space-x-1.5">
                <span>📑</span>
                <span className="truncate">รวมทุกสังกัด</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  activeClubTab === "all" ? "bg-white/20 text-white" : "bg-white/5 text-slate-500"
                }`}>
                  {registrations.length}
                </span>
              </div>
              {/* Bottom Connector Notch when active */}
              {activeClubTab === "all" && (
                <div className="absolute -bottom-px left-0 right-0 h-1 bg-slate-900" />
              )}
            </button>

            {/* แท็บที่ 2: สงสพัท */}
            <button
              type="button"
              onClick={() => setActiveClubTab("สงสพัท")}
              className={`relative py-2.5 sm:py-3 px-2 text-center rounded-t-2xl font-black text-xs sm:text-sm transition-all cursor-pointer border-t border-x ${
                activeClubTab === "สงสพัท"
                  ? "bg-slate-900 text-indigo-300 border-indigo-500/40 shadow-xl z-10"
                  : "bg-slate-950 text-slate-400 hover:text-indigo-300 border-white/5 hover:bg-slate-900/40"
              }`}
            >
              <div className="flex items-center justify-center space-x-1.5">
                <span>⛳</span>
                <span className="truncate">สงสพัท</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  activeClubTab === "สงสพัท" ? "bg-indigo-500/30 text-indigo-200" : "bg-white/5 text-slate-500"
                }`}>
                  {registrations.filter(r => (r.club || "สงสพัท").includes("สงสพัท")).length}
                </span>
              </div>
              {activeClubTab === "สงสพัท" && (
                <div className="absolute -bottom-px left-0 right-0 h-1 bg-slate-900" />
              )}
            </button>

            {/* แท็บที่ 3: โรตารี่ */}
            <button
              type="button"
              onClick={() => setActiveClubTab("โรตารี่")}
              className={`relative py-2.5 sm:py-3 px-2 text-center rounded-t-2xl font-black text-xs sm:text-sm transition-all cursor-pointer border-t border-x ${
                activeClubTab === "โรตารี่"
                  ? "bg-slate-900 text-red-400 border-red-500/50 shadow-xl z-10"
                  : "bg-slate-950 text-slate-400 hover:text-red-400 border-white/5 hover:bg-slate-900/40"
              }`}
            >
              <div className="flex items-center justify-center space-x-1.5">
                <span>🏛️</span>
                <span className="truncate">โรตารี่</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  activeClubTab === "โรตารี่" ? "bg-red-500/30 text-red-200" : "bg-white/5 text-slate-500"
                }`}>
                  {registrations.filter(r => (r.club || "").includes("โรตารี่")).length}
                </span>
              </div>
              {activeClubTab === "โรตารี่" && (
                <div className="absolute -bottom-px left-0 right-0 h-1 bg-slate-900" />
              )}
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* แถบย่อย (SUB TABS): 4 หมวด                               */}
        {/* ======================================================== */}
        <div className="px-3 sm:px-6 py-2.5 bg-slate-900 border-b border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 print:hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 flex-1 max-w-2xl p-1 rounded-2xl bg-slate-950/80 border border-white/10 shadow-inner">
            {/* แถบย่อยที่ 1: รายชื่อลงทะเบียนทั้งหมด */}
            <button
              type="button"
              onClick={() => setActiveSubTab("attendees")}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                activeSubTab === "attendees"
                  ? "bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black shadow-md shadow-amber-500/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">1. ลงทะเบียน</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === "attendees" ? "bg-slate-950/30 text-slate-950 font-extrabold" : "bg-white/5 text-slate-400"
              }`}>
                {filteredAttendees.length}
              </span>
            </button>

            {/* แถบย่อยที่ 2: แขกรับเชิญ */}
            <button
              type="button"
              onClick={() => setActiveSubTab("guests")}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                activeSubTab === "guests"
                  ? "bg-gradient-to-r from-purple-500 to-violet-600 text-white font-black shadow-md shadow-purple-500/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">2. แขกรับเชิญ</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === "guests" ? "bg-white/20 text-white font-extrabold" : "bg-white/5 text-slate-400"
              }`}>
                {filteredGuests.length}
              </span>
            </button>

            {/* แถบย่อยที่ 3: สรุปผู้เชิญแขก */}
            <button
              type="button"
              onClick={() => setActiveSubTab("inviterSummary")}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                activeSubTab === "inviterSummary"
                  ? "bg-gradient-to-r from-indigo-500 to-blue-600 text-white font-black shadow-md shadow-indigo-500/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">3. สรุปผู้เชิญ</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === "inviterSummary" ? "bg-white/20 text-white font-extrabold" : "bg-white/5 text-slate-400"
              }`}>
                {inviterSummaryList.length}
              </span>
            </button>

            {/* แถบย่อยที่ 4: ผู้สนับสนุนกิจกรรม */}
            <button
              type="button"
              onClick={() => setActiveSubTab("sponsors")}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                activeSubTab === "sponsors"
                  ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-slate-950 font-black shadow-md shadow-emerald-500/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">4. ผู้สนับสนุน</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === "sponsors" ? "bg-slate-950/30 text-slate-950 font-extrabold" : "bg-white/5 text-slate-400"
              }`}>
                {filteredSponsors.length}
              </span>
            </button>
          </div>

          {/* Quick Search inside modal */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="ค้นหาชื่อ, สังกัด, เลขบัตร..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950/90 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-sans"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* เนื้อหาตาราง EXCEL SHEET (READ-ONLY)                     */}
        {/* ======================================================== */}
        <div className="p-3 sm:p-6 overflow-y-auto flex-1 print:p-0 print:overflow-visible">
          <div className="bg-slate-950/70 border border-white/10 rounded-2xl shadow-xl overflow-hidden print:bg-white print:border-gray-800">
            
            {/* Sheet Banner Info */}
            <div className="bg-slate-900/90 px-4 py-2 border-b border-white/10 flex items-center justify-between text-xs text-slate-300 print:bg-gray-100 print:text-gray-800 print:border-b-2">
              <div className="font-mono flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="font-bold">
                  {activeSubTab === "attendees"
                    ? "📋 รายชื่อผู้ลงทะเบียนออนไลน์"
                    : activeSubTab === "guests"
                    ? "✨ รายชื่อแขกรับเชิญและแขกผู้มีเกียรติ"
                    : activeSubTab === "inviterSummary"
                    ? "🏆 สรุปสมาชิกที่เชิญแขกรับเชิญ (จัดอันดับตามยอดเชิญ)"
                    : "🤝 รายชื่อผู้สนับสนุนกิจกรรม"}
                </span>
                <span className="text-slate-400">
                  (สังกัด: {activeClubTab === "all" ? "รวมทุกสังกัด" : activeClubTab})
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400 print:text-gray-600">
                แสดง {activeSubTab === "attendees" ? filteredAttendees.length : activeSubTab === "guests" ? filteredGuests.length : activeSubTab === "inviterSummary" ? inviterSummaryList.length : filteredSponsors.length} รายการ
              </div>
            </div>

            {/* TAB 1 CONTENT: ATTENDEES TABLE */}
            {activeSubTab === "attendees" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900/90 text-slate-400 font-semibold border-b border-white/10 sticky top-0 print:bg-gray-100 print:text-gray-900">
                    <tr>
                      <th className="py-2.5 px-3 w-14 text-center border-r border-white/5 print:border-gray-300">ลำดับ</th>
                      <th className="py-2.5 px-3.5 w-24 border-r border-white/5 print:border-gray-300">เลขที่บัตร</th>
                      <th className="py-2.5 px-4 min-w-[200px] border-r border-white/5 print:border-gray-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                      <th className="py-2.5 px-3.5 min-w-[130px] border-r border-white/5 print:border-gray-300">ประเภท / สังกัด</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[100px] border-r border-white/5 print:border-gray-300">สถานะ</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[70px] border-r border-white/5 print:border-gray-300">ชำระ</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[70px] print:border-gray-300">สนับสนุน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 print:divide-gray-300">
                    {filteredAttendees.length > 0 ? (
                      filteredAttendees.map((r, idx) => {
                        const paymentInfo = getAttendeePaymentInfo(r);
                        const sponsorInfo = getAttendeeSponsorInfo(r);

                        return (
                          <tr 
                            key={r.ticketNo || idx}
                            className="hover:bg-white/5 transition-colors print:hover:bg-transparent"
                          >
                            {/* ลำดับ */}
                            <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-r border-white/5 print:border-gray-300 print:text-gray-700 align-middle">
                              {idx + 1}
                            </td>

                            {/* เลขที่บัตร */}
                            <td className="py-2.5 px-3.5 font-mono font-bold text-amber-400 border-r border-white/5 print:border-gray-300 print:text-gray-900 whitespace-nowrap align-middle">
                              {r.ticketNo || `SME-${String(idx + 1).padStart(3, '0')}`}
                            </td>

                            {/* ชื่อ - นามสกุล */}
                            <td className="py-2.5 px-4 font-semibold text-white border-r border-white/5 print:border-gray-300 print:text-gray-900 align-middle whitespace-nowrap">
                              <div className="flex items-center space-x-1.5 whitespace-nowrap">
                                <span>{r.name}</span>
                                {r.nickname && (
                                  <span className="text-amber-300 font-normal text-[11px] print:text-gray-700">
                                    ({r.nickname})
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* ประเภท / สังกัด */}
                            <td className="py-2.5 px-3.5 border-r border-white/5 print:border-gray-300 whitespace-nowrap align-middle">
                              {r.regType === "member" ? (
                                (r.club || '').includes('โรตารี่') ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-red-500/20 text-red-300 border border-red-500/40 print:bg-red-100 print:text-red-900 print:border-red-300">
                                    สมาชิก{r.club}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 print:bg-indigo-100 print:text-indigo-900 print:border-indigo-300">
                                    สมาชิก{r.club || "สงสพัท"}
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 print:bg-emerald-100 print:text-emerald-900 print:border-emerald-300">
                                  แขกผู้มีเกียรติ {r.club && `(${r.club})`}
                                </span>
                              )}
                            </td>

                            {/* สถานะ */}
                            <td className="py-2.5 px-3.5 text-center whitespace-nowrap border-r border-white/5 print:border-gray-300 align-middle">
                              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 print:bg-green-100 print:text-green-800">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>ลงทะเบียนแล้ว</span>
                              </span>
                            </td>

                            {/* ชำระ */}
                            <td className="py-2.5 px-3.5 text-center align-middle whitespace-nowrap border-r border-white/5 print:border-gray-300">
                              <span className={paymentInfo.className}>
                                {paymentInfo.text}
                              </span>
                            </td>

                            {/* สนับสนุน */}
                            <td className="py-2.5 px-3.5 text-center align-middle whitespace-nowrap">
                              {sponsorInfo.type === "cash" ? (
                                <span className="font-bold font-mono text-emerald-400 print:text-emerald-700">
                                  {Number(sponsorInfo.amount).toLocaleString()}
                                </span>
                              ) : sponsorInfo.type === "item" ? (
                                <span className="font-bold text-teal-300 print:text-teal-800 text-[11px] leading-tight block">
                                  สิ่งของ
                                </span>
                              ) : (
                                <span className="text-slate-500 font-mono">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                          ไม่พบข้อมูลผู้ลงทะเบียนในหมวดนี้ครับ
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900/90 font-bold border-t-2 border-white/10 print:bg-gray-100 print:border-gray-400">
                    <tr>
                      <td colSpan={5} className="py-2.5 px-4 text-right text-slate-300 print:text-gray-800 font-bold border-r border-white/5 print:border-gray-300">
                        ยอดรวมทั้งสิ้น ({filteredAttendees.length} รายการ):
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-blue-400 print:text-blue-800 whitespace-nowrap border-r border-white/5 print:border-gray-300">
                        {totalAttendeesPaid.toLocaleString()} บาท
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-emerald-400 print:text-emerald-800 whitespace-nowrap">
                        {totalAttendeesSponsorCash > 0 ? `${totalAttendeesSponsorCash.toLocaleString()} บาท` : "-"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* TAB: GUESTS TABLE */}
            {activeSubTab === "guests" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900/90 text-slate-400 font-semibold border-b border-white/10 sticky top-0 print:bg-gray-100 print:text-gray-900">
                    <tr>
                      <th className="py-2.5 px-3 w-14 text-center border-r border-white/5 print:border-gray-300">ลำดับ</th>
                      <th className="py-2.5 px-3.5 w-24 border-r border-white/5 print:border-gray-300">เลขที่บัตร</th>
                      <th className="py-2.5 px-4 min-w-[200px] border-r border-white/5 print:border-gray-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                      <th className="py-2.5 px-4 min-w-[200px] border-r border-white/5 print:border-gray-300">ชื่อ - นามสกุล (ชื่อเล่น) (ผู้ชักชวน)</th>
                      <th className="py-2.5 px-3.5 min-w-[120px] text-center border-r border-white/5 print:border-gray-300">สังกัด</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[120px] border-r border-white/5 print:border-gray-300">โทร</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[70px] border-r border-white/5 print:border-gray-300">ชำระ</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[70px] print:border-gray-300">สนับสนุน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 print:divide-gray-300">
                    {filteredGuests.length > 0 ? (
                      filteredGuests.map((r, idx) => {
                        const paymentInfo = getAttendeePaymentInfo(r);
                        const sponsorInfo = getAttendeeSponsorInfo(r);

                        return (
                          <tr 
                            key={r.ticketNo || idx}
                            className="hover:bg-white/5 transition-colors print:hover:bg-transparent"
                          >
                            <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-r border-white/5 print:border-gray-300 print:text-gray-700 align-middle">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-purple-400 border-r border-white/5 print:border-gray-300 print:text-gray-900 whitespace-nowrap align-middle">
                              {r.ticketNo}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-white border-r border-white/5 print:border-gray-300 print:text-gray-900 align-middle whitespace-nowrap">
                              <div className="flex items-center space-x-1.5 whitespace-nowrap">
                                <span>{r.name}</span>
                                {r.nickname && (
                                  <span className="text-purple-300 font-normal text-[11px] print:text-gray-700">
                                    ({r.nickname})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-200 border-r border-white/5 print:border-gray-300 print:text-gray-900 align-middle whitespace-nowrap">
                              <span className="whitespace-nowrap">
                                {formatRecommenderDisplay(r.recommender || r.recommenderName || r.inviter)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-center border-r border-white/5 print:border-gray-300 whitespace-nowrap align-middle">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 print:bg-indigo-100 print:text-indigo-900 print:border-indigo-300">
                                {r.club || "สงสพัท"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-center font-mono text-slate-300 border-r border-white/5 print:text-gray-700 whitespace-nowrap align-middle">
                              {r.phone || "-"}
                            </td>
                            <td className="py-2.5 px-3.5 text-center align-middle whitespace-nowrap border-r border-white/5 print:border-gray-300">
                              <span className={paymentInfo.className}>
                                {paymentInfo.text}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-center align-middle whitespace-nowrap">
                              {sponsorInfo.type === "cash" ? (
                                <span className="font-bold font-mono text-emerald-400 print:text-emerald-700">
                                  {Number(sponsorInfo.amount).toLocaleString()}
                                </span>
                              ) : sponsorInfo.type === "item" ? (
                                <span className="font-bold text-teal-300 print:text-teal-800 text-[11px] leading-tight block">
                                  สิ่งของ
                                </span>
                              ) : (
                                <span className="text-slate-500 font-mono">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400 text-xs">
                          ไม่พบข้อมูลแขกรับเชิญในหมวดนี้ครับ
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900/90 font-bold border-t-2 border-white/10 print:bg-gray-100 print:border-gray-400">
                    <tr>
                      <td colSpan={6} className="py-2.5 px-4 text-right text-slate-300 print:text-gray-800 font-bold border-r border-white/5 print:border-gray-300">
                        ยอดรวมทั้งสิ้น ({filteredGuests.length} รายการ):
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-blue-400 print:text-blue-800 whitespace-nowrap border-r border-white/5 print:border-gray-300">
                        {totalGuestsPaid.toLocaleString()} บาท
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-emerald-400 print:text-emerald-800 whitespace-nowrap">
                        {totalGuestsSponsorCash > 0 ? `${totalGuestsSponsorCash.toLocaleString()} บาท` : "-"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* TAB: INVITER SUMMARY TABLE */}
            {activeSubTab === "inviterSummary" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900/90 text-slate-400 font-semibold border-b border-white/10 sticky top-0 print:bg-gray-100 print:text-gray-900">
                    <tr>
                      <th className="py-2.5 px-3 w-16 text-center border-r border-white/5 print:border-gray-300">อันดับ</th>
                      <th className="py-2.5 px-4 min-w-[200px] border-r border-white/5 print:border-gray-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                      <th className="py-2.5 px-3.5 min-w-[120px] text-center border-r border-white/5 print:border-gray-300">สังกัด</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[100px] border-r border-white/5 print:border-gray-300">จำนวน</th>
                      <th className="py-2.5 px-4 min-w-[280px] print:border-gray-300">รายชื่อแขกรับเชิญที่เชิญมา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 print:divide-gray-300">
                    {inviterSummaryList.length > 0 ? (
                      inviterSummaryList.map((row, idx) => (
                        <tr 
                          key={row.inviterName || idx}
                          className="hover:bg-white/5 transition-colors print:hover:bg-transparent"
                        >
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-300 text-xs border-r border-white/5 print:border-gray-300 print:text-gray-800 align-middle">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-white border-r border-white/5 print:border-gray-300 print:text-gray-900 align-top">
                            <div className="flex items-center space-x-1.5 pt-0.5">
                              <span>{row.inviterName}</span>
                              {row.inviterNickname && (
                                <span className="text-indigo-300 font-normal text-[11px] print:text-gray-700">
                                  ({row.inviterNickname})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 text-center border-r border-white/5 print:border-gray-300 whitespace-nowrap align-top">
                            <div className="pt-0.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 print:bg-indigo-100 print:text-indigo-900 print:border-indigo-300">
                                {row.club || "สงสพัท"}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 text-center border-r border-white/5 print:border-gray-300 whitespace-nowrap align-top">
                            <div className="pt-0.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold font-mono bg-indigo-500/30 text-indigo-200 border border-indigo-500/40">
                                {row.count} คน
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 align-top">
                            <div className="space-y-1 pt-0.5">
                              {row.guests.map((g, gIdx) => (
                                <div key={g.ticketNo || gIdx} className="flex items-center space-x-1.5 text-xs text-slate-200">
                                  <span className="font-mono text-slate-500 text-[11px] w-4 text-right shrink-0">{gIdx + 1}.</span>
                                  <span className="font-semibold text-white">{g.name}</span>
                                  {g.nickname && <span className="text-amber-300 text-[11px]">({g.nickname})</span>}
                                  {g.ticketNo && (
                                    <span className="text-[10px] font-mono px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                      {g.ticketNo}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                          ยังไม่มีข้อมูลสมาชิกที่เชิญแขกรับเชิญ
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 2 CONTENT: SPONSORS TABLE */}
            {activeSubTab === "sponsors" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900/90 text-slate-400 font-semibold border-b border-white/10 sticky top-0 print:bg-gray-100 print:text-gray-900">
                    <tr>
                      <th className="py-2.5 px-3 w-14 text-center border-r border-white/5 print:border-gray-300">ลำดับ</th>
                      <th className="py-2.5 px-4 min-w-[180px] border-r border-white/5 print:border-gray-300">ชื่อ - นามสกุล (ชื่อเล่น)</th>
                      <th className="py-2.5 px-3.5 min-w-[130px] border-r border-white/5 print:border-gray-300">สังกัด / องค์กร</th>
                      <th className="py-2.5 px-3.5 min-w-[120px] border-r border-white/5 print:border-gray-300">ประเภทการสนับสนุน</th>
                      <th className="py-2.5 px-4 min-w-[180px] border-r border-white/5 print:border-gray-300">รายละเอียดการสนับสนุน</th>
                      <th className="py-2.5 px-3.5 text-center min-w-[130px] print:border-gray-300">ที่มา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 print:divide-gray-300">
                    {filteredSponsors.length > 0 ? (
                      filteredSponsors.map((s, idx) => (
                        <tr 
                          key={s.id || idx}
                          className="hover:bg-white/5 transition-colors print:hover:bg-transparent"
                        >
                          {/* ลำดับ */}
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-r border-white/5 print:border-gray-300 print:text-gray-700">
                            {idx + 1}
                          </td>

                          {/* ชื่อ - นามสกุล */}
                          <td className="py-2.5 px-4 font-semibold text-white border-r border-white/5 print:border-gray-300 print:text-gray-900">
                            <div className="flex items-center space-x-1.5">
                              <span>{s.name}</span>
                              {s.nickname && (
                                <span className="text-amber-300 font-normal text-[11px] print:text-gray-700">
                                  ({s.nickname})
                                </span>
                              )}
                            </div>
                            {s.phone && (
                              <div className="text-[10px] text-slate-400 font-mono print:hidden">
                                {s.phone}
                              </div>
                            )}
                          </td>

                          {/* สังกัด / องค์กร */}
                          <td className="py-2.5 px-3.5 border-r border-white/5 print:border-gray-300 whitespace-nowrap">
                            {(s.club || '').includes('โรตารี่') ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-red-500/20 text-red-300 border border-red-500/40 print:bg-red-100 print:text-red-900 print:border-red-300">
                                {s.organization || `สมาชิก${s.club}`}
                              </span>
                            ) : (s.club || '').includes('สงสพัท') ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 print:bg-indigo-100 print:text-indigo-900 print:border-indigo-300">
                                {s.organization || `สมาชิก${s.club}`}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 print:bg-emerald-100 print:text-emerald-900 print:border-emerald-300">
                                {s.organization || 'ผู้สนับสนุนภายนอก'}
                              </span>
                            )}
                          </td>

                          {/* ประเภทการสนับสนุน */}
                          <td className="py-2.5 px-3.5 border-r border-white/5 print:border-gray-300 whitespace-nowrap">
                            {s.sponsorType === "cash" ? (
                              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-amber-500/15 text-amber-300 border border-amber-500/30 print:bg-yellow-100 print:text-yellow-900">
                                <DollarSign className="w-3 h-3 text-amber-400" />
                                <span>เงินสด</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-teal-500/15 text-teal-300 border border-teal-500/30 print:bg-teal-100 print:text-teal-900">
                                <Gift className="w-3 h-3 text-teal-400" />
                                <span>สิ่งของ / รางวัล</span>
                              </span>
                            )}
                          </td>

                          {/* รายละเอียดการสนับสนุน */}
                          <td className="py-2.5 px-4 font-mono font-bold text-white border-r border-white/5 print:border-gray-300 print:text-gray-900">
                            {s.sponsorType === "cash" ? (
                              <span className="text-amber-300 print:text-amber-900">
                                {Number(s.amount).toLocaleString()} บาท
                              </span>
                            ) : (
                              <div className="space-y-0.5 font-sans">
                                <div className="text-teal-300 font-bold print:text-teal-900">
                                  {s.itemName} {s.itemQuantity && `(${s.itemQuantity})`}
                                </div>
                                {s.itemNote && (
                                  <div className="text-[10px] text-slate-400 font-normal">
                                    หมายเหตุ: {s.itemNote}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {/* ที่มา */}
                          <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                            <span className="text-[10px] text-slate-400 print:text-gray-600">
                              {s.source}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                          ยังไม่มีรายการผู้สนับสนุนในหมวดนี้ครับ
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-slate-900/90 font-bold border-t-2 border-white/10 print:bg-gray-100 print:border-gray-400">
                    <tr>
                      <td
                        colSpan={4}
                        className="py-2.5 px-4 text-right text-slate-300 print:text-gray-800 font-bold border-r border-white/5 print:border-gray-300"
                      >
                        ยอดรวมผู้สนับสนุนทั้งหมด ({filteredSponsors.length} รายการ):
                      </td>
                      <td
                        colSpan={2}
                        className="py-2.5 px-4 text-left font-bold text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="text-emerald-400 print:text-emerald-700 font-mono font-bold">
                            💵 เงินสดรวม: ฿{filteredSponsors.filter(s => s.sponsorType === "cash").reduce((sum, s) => sum + (Number(s.amount) || 0), 0).toLocaleString()} บาท
                          </span>
                          {filteredSponsors.filter(s => s.sponsorType === "item").length > 0 && (
                            <span className="text-teal-300 print:text-teal-800 font-bold">
                              🎁 สิ่งของ / รางวัลรวม: {filteredSponsors.filter(s => s.sponsorType === "item").length} รายการ
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

          </div>
        </div>

        {/* ======================================================== */}
        {/* SUMMARY FOOTER BAR                                       */}
        {/* ======================================================== */}
        <div className="p-3 sm:p-4 px-6 bg-slate-950/80 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300 print:bg-gray-100 print:border-t-2 print:border-gray-800 print:text-gray-900">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div className="flex items-center space-x-1.5 font-bold">
              <Users className="w-4 h-4 text-amber-400" />
              <span>ผู้ลงทะเบียนในหมวดนี้:</span>
              <span className="font-mono text-amber-300 text-sm font-extrabold">{clubStats.attendeesCount}</span>
              <span>ท่าน</span>
            </div>

            <div className="flex items-center space-x-1.5 font-bold">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span>ยอดเงินสนับสนุนรวม:</span>
              <span className="font-mono text-emerald-400 text-sm font-extrabold">{clubStats.totalCash.toLocaleString()}</span>
              <span>บาท</span>
            </div>

            {clubStats.totalItems > 0 && (
              <div className="flex items-center space-x-1.5 font-bold">
                <Gift className="w-4 h-4 text-teal-400" />
                <span>ของสนับสนุน:</span>
                <span className="font-mono text-teal-300 text-sm font-extrabold">{clubStats.totalItems}</span>
                <span>รายการ</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-all ml-auto cursor-pointer print:hidden"
          >
            ปิดหน้าต่าง
          </button>
        </div>

      </div>

      {/* ======================================================= */}
      {/* A4 MULTI-PAGE PRINT & IMAGE EXPORT MODAL                */}
      {/* ======================================================= */}
      <EventA4PrintModal
        isOpen={isA4PrintModalOpen}
        onClose={() => setIsA4PrintModalOpen(false)}
        registrations={registrations}
        sponsors={consolidatedSponsors}
        eventConfig={eventConfig}
      />

    </div>
  );
}
