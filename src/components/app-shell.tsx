"use client";

import { Activity, BarChart3, Bell, CheckCheck, ChevronDown, ClipboardCheck, Clock3, KeyRound, LayoutDashboard, LogOut, Menu, Settings, Shield, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/modal";
import { formatTimestamp } from "@/lib/format";
import { labelSource } from "@/lib/labels";
import { useApiResult } from "@/lib/use-api-result";
import type { ApprovalRequest, SecurityOverview } from "@/types/security";

const navigation = [
  { href: "/dashboard", label: "Dasbor", icon: LayoutDashboard },
  { href: "/threat-logs", label: "Log Ancaman", icon: Shield },
  { href: "/active-tarpit", label: "Tarpit Aktif", icon: ShieldCheck },
  { href: "/approvals", label: "Pusat Persetujuan", icon: ClipboardCheck },
  { href: "/ml-performance", label: "Performa ML", icon: BarChart3 },
  { href: "/settings", label: "Pengaturan", icon: Settings },
];

const pageMeta: Record<string, [string, string]> = {
  "/dashboard": ["Ringkasan Jaringan", "Pantau trafik, deteksi, dan postur keamanan jaringan"],
  "/threat-logs": ["Log Ancaman", "Tinjau dan selidiki insiden reconnaissance"],
  "/active-tarpit": ["Tarpit Aktif", "Kelola alamat dalam daftar mitigasi dinamis"],
  "/approvals": ["Pusat Persetujuan", "Tinjau permintaan mitigasi pada mode manual"],
  "/ml-performance": ["Performa ML", "Tinjau evaluasi penelitian Random Forest"],
  "/settings": ["Kontrol Sistem", "Atur kebijakan mitigasi dan status integrasi"],
};

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const menusRef = useRef<HTMLDivElement>(null);
  const { result: overview } = useApiResult<SecurityOverview>("/api/overview", { refreshMs: 10_000 });
  const { result: approvals } = useApiResult<ApprovalRequest[]>("/api/approvals?status=pending", { refreshMs: 10_000 });
  const tarpitCount = overview?.data.tarpit.length ?? 0;
  const services = overview?.data.services ?? [];
  const pendingApprovals = approvals?.data.length ?? 0;
  const recentDetections = (overview?.data.detections ?? []).slice(0, 2);
  const notificationCount = recentDetections.length + (pendingApprovals > 0 ? 1 : 0);
  const allOnline = services.length > 0 && services.every((service) => service.status === "Online");
  const sidebarStatus = !overview
    ? ["Memeriksa layanan", "Membaca sumber data terkonfigurasi"]
    : overview.source === "mock"
      ? ["Layanan pratinjau online", "Kondisi pratinjau, bukan konektivitas langsung"]
      : overview.source === "mixed"
        ? ["Sumber langsung · campuran", "Sebagian panel memakai data pratinjau"]
        : allOnline
          ? ["Layanan online", `Sumber langsung · ${labelSource(overview.source)}`]
          : ["Layanan terganggu", `Sumber langsung · ${labelSource(overview.source)}`];
  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    function closeMenus(event: PointerEvent) {
      if (event.target instanceof Node && !menusRef.current?.contains(event.target)) {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeMenus);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenus);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  function closePasswordModal() {
    if (pwSaving) return;
    setPasswordOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPwError(null);
    setPwMessage(null);
  }
  async function submitPasswordChange() {
    if (pwSaving) return;
    setPwError(null);
    setPwMessage(null);
    if (newPassword.length < 10) {
      setPwError("Password baru minimal 10 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("Konfirmasi password tidak cocok.");
      return;
    }
    setPwSaving(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!response.ok) {
        setPwError(body.error ?? "Gagal mengganti password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMessage(body.message ?? "Password diperbarui. Mengalihkan ke halaman masuk...");
      window.setTimeout(() => {
        window.location.href = "/login";
      }, 1500);
    } catch {
      setPwError("Tidak dapat menghubungi server.");
    } finally {
      setPwSaving(false);
    }
  }
  const current = pageMeta[pathname] ?? pageMeta["/dashboard"];

  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
      <div className="brand"><div className="brand-mark"><ShieldCheck size={25} /><span /></div><div><strong>ReconShield</strong><small>Platform Pertahanan Jaringan</small></div><button className="mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Tutup navigasi"><X size={20} /></button></div>
      <nav aria-label="Navigasi utama">
        <span className="nav-label">PEMANTAUAN</span>
        {navigation.slice(0, 5).map((item) => <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : ""} onClick={() => setSidebarOpen(false)}><item.icon size={19} /><span>{item.label}</span>{item.href === "/active-tarpit" && tarpitCount > 0 && <b>{tarpitCount}</b>}</Link>)}
        <span className="nav-label control">KONTROL</span>
        {navigation.slice(5).map((item) => <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : ""} onClick={() => setSidebarOpen(false)}><item.icon size={19} /><span>{item.label}</span></Link>)}
      </nav>
      <div className="sidebar-bottom"><div className="system-online"><span className="pulse-dot" /><div><strong>{sidebarStatus[0]}</strong><small>{sidebarStatus[1]}</small></div></div><div className="profile-summary"><div className="avatar">AD</div><div><strong>Administrator</strong><small>Sesi aktif</small></div></div></div>
    </aside>
    {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
    <main>
      <header className="topbar"><button className="menu-button" onClick={() => setSidebarOpen(true)} aria-label="Buka navigasi"><Menu size={20} /></button><div><h1>{current[0]}</h1><p>{current[1]}</p></div><div className="topbar-right" ref={menusRef}><div className="environment-pill"><Activity size={13} /> Lingkungan demo</div><div className="date-time"><Clock3 size={18} /><div><b>{now?.toLocaleDateString("id-ID", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }) ?? "—"}</b><span>{now?.toLocaleTimeString("id-ID") ?? "—"} WIB</span></div></div>
        <div className="topbar-menu"><button className={`notification ${notificationsOpen ? "active" : ""}`} aria-label="Notifikasi" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false); }}>{notificationsRead || notificationCount === 0 ? <Bell size={19} /> : <><Bell size={19} /><i /></>}</button>{notificationsOpen && <div className="popover notification-popover"><div className="popover-header"><div><strong>Notifikasi</strong><span>{notificationsRead || notificationCount === 0 ? "Tidak ada notifikasi baru" : `${notificationCount} notifikasi belum dibaca`}</span></div><button onClick={() => setNotificationsRead(true)} title="Tandai semua telah dibaca"><CheckCheck size={17} /></button></div><div className="notification-list">{recentDetections.map((row) => <Link key={row.id} href="/threat-logs" onClick={() => setNotificationsOpen(false)}><span className="notification-icon danger"><Shield size={16} /></span><span><b>Deteksi {row.id}</b><small>{row.sourceIp} · keyakinan {row.confidence.toFixed(1)}%</small><time>{formatTimestamp(row.timestamp)}</time></span>{!notificationsRead && <i />}</Link>)}{pendingApprovals > 0 && <Link href="/approvals" onClick={() => setNotificationsOpen(false)}><span className="notification-icon purple"><ShieldCheck size={16} /></span><span><b>{pendingApprovals} persetujuan menunggu</b><small>Mode manual memerlukan keputusan admin</small><time>Sekarang</time></span>{!notificationsRead && <i />}</Link>}{notificationCount === 0 && <div className="empty-table">Tidak ada notifikasi baru.</div>}</div><Link className="popover-footer" href="/threat-logs" onClick={() => setNotificationsOpen(false)}>Lihat semua log ancaman</Link></div>}</div>
        <div className="topbar-menu"><button className={`account-trigger ${profileOpen ? "active" : ""}`} aria-label="Menu akun administrator" aria-expanded={profileOpen} onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false); }}><span className="avatar">AD</span><span className="account-trigger-copy"><b>Administrator</b><small>Admin Sistem</small></span><ChevronDown size={15} /></button>{profileOpen && <div className="popover account-popover"><div className="account-card"><span className="avatar large">AD</span><div><strong>Administrator</strong><span>Sesi administrator</span></div></div><div className="account-links"><Link href="/settings" onClick={() => setProfileOpen(false)}><Settings size={16} /><span><b>Kontrol sistem</b><small>Mitigasi dan koneksi</small></span></Link><button type="button" onClick={() => { setProfileOpen(false); setPasswordOpen(true); }}><KeyRound size={16} /><span><b>Ganti password</b><small>Ubah kata sandi administrator</small></span></button></div><button className="sign-out" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}><LogOut size={16} />Keluar</button></div>}</div>
      </div></header>
      <div className="content">{children}</div>
      <footer><span>ReconShield · Sistem Penelitian Tugas Akhir</span><span>NetFlow/IPFIX · Random Forest · Dynamic Tarpit</span></footer>
    </main>
    {passwordOpen && <Modal title="Ganti Password" confirmText={pwSaving ? "Menyimpan..." : "Ganti Password"} onCancel={closePasswordModal} onConfirm={submitPasswordChange}>
      <p>Masukkan password saat ini, lalu password baru minimal 10 karakter.</p>
      <label className="field"><span>Password saat ini</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
      <label className="field"><span>Password baru</span><input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
      <label className="field"><span>Konfirmasi password baru</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
      {pwError && <p className="form-error">{pwError}</p>}
      {pwMessage && <p className="form-success">{pwMessage}</p>}
      <div className="modal-info"><Shield size={17} />Setelah password diganti, sesi ini diakhiri dan kamu harus masuk lagi.</div>
    </Modal>}
  </div>;
}
