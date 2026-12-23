import React, { useState, useEffect, useMemo } from 'react';
import {
  Wrench,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Calendar,
  TrendingUp,
  History,
  X,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '../../services/api.js';
import '../Infrastructure/SmartInfrastructureConsole.css';

const CATEGORIES = ['ELECTRICAL', 'PLUMBING', 'HVAC', 'CIVIL', 'FURNITURE', 'AV_IT', 'CLEANING', 'SAFETY', 'GENERAL', 'OTHER'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'];
const SEVERITIES = ['MINOR', 'MODERATE', 'MAJOR', 'EMERGENCY'];
const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'ESCALATED'];
const FREQUENCIES = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL'];

const MANAGER_ROLES = new Set([
  'super_admin',
  'admin',
  'principal',
  'management',
  'campus_operations',
  'maintenance',
  'hod',
  'hostel',
  'warden',
  'staff',
]);

function fmt(val) {
  return String(val || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusColors(s) {
  const k = String(s || 'OPEN').toUpperCase();
  if (k === 'RESOLVED' || k === 'CLOSED' || k === 'COMPLETED' || k === 'VALID') return { color: '#047857', bg: '#d1fae5' };
  if (k === 'IN_PROGRESS' || k === 'ASSIGNED' || k === 'SCHEDULED') return { color: '#0369a1', bg: '#e0f2fe' };
  if (k === 'ON_HOLD' || k === 'DUE_SOON' || k === 'EXPIRING_SOON' || k === 'PENDING') return { color: '#b45309', bg: '#fef3c7' };
  if (k === 'ESCALATED' || k === 'CRITICAL' || k === 'OVERDUE' || k === 'EXPIRED') return { color: '#b91c1c', bg: '#fee2e2' };
  return { color: '#475569', bg: '#f1f5f9' };
}

function priorityColors(p) {
  const k = String(p || 'NORMAL').toUpperCase();
  if (k === 'CRITICAL') return { color: '#b91c1c', bg: '#fee2e2' };
  if (k === 'HIGH') return { color: '#c2410c', bg: '#ffedd5' };
  if (k === 'LOW') return { color: '#475569', bg: '#f1f5f9' };
  return { color: '#0369a1', bg: '#e0f2fe' };
}

const EMPTY_COMPLAINT = {
  title: '',
  description: '',
  category: 'ELECTRICAL',
  priority: 'NORMAL',
  severity: 'MODERATE',
  buildingId: '',
  roomId: '',
  locationText: '',
  assignedTeam: '',
  assignedToName: '',
  photoUrl: '',
};

const EMPTY_PM = {
  asset: '',
  facility: '',
  buildingId: '',
  category: 'ELECTRICAL',
  frequency: 'MONTHLY',
  assignedTeam: '',
  nextDueDate: '',
  notes: '',
};

const EMPTY_SAFETY = {
  title: '',
  authority: '',
  certificateNo: '',
  facility: '',
  buildingId: '',
  issueDate: '',
  expiryDate: '',
  status: 'VALID',
  notes: '',
};

export default function MaintenanceConsole({ account, initialTab = 'tickets' }) {
  const roleKey = String(account?.role || account?.roleEnum || '').toLowerCase();
  const canManage = MANAGER_ROLES.has(roleKey);

  const [subTab, setSubTab] = useState(initialTab); // 'tickets' | 'hotspots' | 'preventive' | 'safety'
  const [analytics, setAnalytics] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [preventive, setPreventive] = useState([]);
  const [safety, setSafety] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterPriority, setFilterPriority] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_COMPLAINT);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [updateForm, setUpdateForm] = useState({ status: 'OPEN', assignedTeam: '', assignedToName: '', note: '', resolutionNotes: '' });
  const [pmOpen, setPmOpen] = useState(false);
  const [pmForm, setPmForm] = useState(EMPTY_PM);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyForm, setSafetyForm] = useState(EMPTY_SAFETY);
  const [saving, setSaving] = useState(false);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [anaRes, tktRes, bldRes, roomRes, pmRes, safRes] = await Promise.all([
        api.getMaintenanceAnalytics(),
        api.getMaintenanceComplaints(),
        api.getBuildings(),
        api.getFacilityRooms(),
        api.getPreventiveSchedules(),
        api.getSafetyInspectionsList(),
      ]);
      setAnalytics(anaRes?.data || null);
      setTickets(tktRes?.data || []);
      setBuildings(bldRes?.data || []);
      setRooms(roomRes?.data || []);
      setPreventive(pmRes?.data || []);
      setSafety(safRes?.data || []);
    } catch (err) {
      setError(err?.message || 'Unable to load maintenance records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
      if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;
      if (filterCategory !== 'ALL' && t.category !== filterCategory) return false;
      if (q) {
        const hay = `${t.ticketNumber} ${t.title} ${t.description} ${t.locationText || ''} ${t.assignedTeam || ''} ${t.reportedByName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, filterStatus, filterPriority, filterCategory]);

  const roomsForBuilding = useMemo(
    () => (form.buildingId ? rooms.filter((r) => r.buildingId === form.buildingId) : rooms),
    [rooms, form.buildingId],
  );

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      showToast('Photo must be under 3 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((prev) => ({ ...prev, photoUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        buildingId: form.buildingId || undefined,
        roomId: form.roomId || undefined,
        photoUrl: form.photoUrl || undefined,
      };
      const res = await api.createMaintenanceComplaint(payload);
      showToast(`Ticket ${res?.data?.ticketNumber || ''} submitted.`);
      setCreateOpen(false);
      setForm(EMPTY_COMPLAINT);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to submit complaint.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openManageTicket = (t) => {
    setSelectedTicket(t);
    setUpdateForm({
      status: t.status,
      assignedTeam: t.assignedTeam || '',
      assignedToName: t.assignedToName || '',
      note: '',
      resolutionNotes: t.resolutionNotes || '',
    });
  };

  const handleUpdateTicket = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setSaving(true);
    try {
      await api.updateMaintenanceComplaint(selectedTicket.id, updateForm);
      showToast(`Ticket ${selectedTicket.ticketNumber} updated.`);
      setSelectedTicket(null);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to update ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePm = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createPreventiveSchedule({
        ...pmForm,
        buildingId: pmForm.buildingId || undefined,
      });
      showToast('Preventive maintenance schedule saved.');
      setPmOpen(false);
      setPmForm(EMPTY_PM);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to create schedule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCompletePm = async (pm) => {
    try {
      await api.updatePreventiveSchedule(pm.id, {
        status: 'COMPLETED',
        lastServiceDate: new Date().toISOString(),
      });
      showToast(`Marked "${pm.asset}" completed.`);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to update schedule.', 'error');
    }
  };

  const handleDeletePm = async (pm) => {
    if (!window.confirm(`Delete schedule "${pm.asset}"?`)) return;
    try {
      await api.deletePreventiveSchedule(pm.id);
      showToast('Schedule deleted.');
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to delete schedule.', 'error');
    }
  };

  const handleCreateSafety = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createSafetyInspectionRecord({
        ...safetyForm,
        buildingId: safetyForm.buildingId || undefined,
      });
      showToast('Safety certificate saved.');
      setSafetyOpen(false);
      setSafetyForm(EMPTY_SAFETY);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to save certificate.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSafety = async (saf) => {
    if (!window.confirm(`Delete certificate "${saf.certificateNo}"?`)) return;
    try {
      await api.deleteSafetyInspectionRecord(saf.id);
      showToast('Certificate deleted.');
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to delete certificate.', 'error');
    }
  };

  const totals = analytics?.totals || {
    openTickets: 0,
    inProgress: 0,
    overdueSla: 0,
    avgResolutionHours: 0,
    recurringHotspotsCount: 0,
  };

  return (
    <div className="sic-root">
      {toast && (
        <div className={`sic-toast ${toast.type === 'error' ? 'error' : ''}`}>
          {toast.type === 'error' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} color="#10b981" />}
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="sic-header">
        <div>
          <span className="sic-eyebrow">
            <Wrench size={13} /> Live PostgreSQL · Module 2
          </span>
          <h2 className="sic-title">Unified Complaint &amp; Maintenance Operations</h2>
          <p className="sic-subtitle">
            Infrastructure issue reporting with photo &amp; location, SLA tracking, team assignment, recurring hotspots, preventive schedules &amp; safety NOCs
          </p>
        </div>
        <div className="sic-actions">
          <button type="button" className="sic-btn" onClick={loadAll} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
          {canManage && subTab === 'preventive' && (
            <button type="button" className="sic-btn primary" onClick={() => setPmOpen(true)}>
              <Plus size={14} /> Add Schedule
            </button>
          )}
          {canManage && subTab === 'safety' && (
            <button type="button" className="sic-btn primary" onClick={() => setSafetyOpen(true)}>
              <Plus size={14} /> Add Safety NOC
            </button>
          )}
          <button type="button" className="sic-btn primary" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> Report Issue / Work Order
          </button>
        </div>
      </div>

      {error && (
        <div className="sic-card" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b', fontSize: '0.86rem' }}>
          <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="sic-kpi-grid">
        <div className="sic-kpi" style={{ borderLeftColor: '#0284c7' }}>
          <div className="sic-kpi-label">Open Tickets</div>
          <div className="sic-kpi-value">{totals.openTickets}</div>
          <div className="sic-kpi-sub">{totals.inProgress} currently in progress</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#ef4444' }}>
          <div className="sic-kpi-label">SLA Overdue</div>
          <div className="sic-kpi-value">{totals.overdueSla}</div>
          <div className="sic-kpi-sub">Past target resolution window</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#10b981' }}>
          <div className="sic-kpi-label">Avg Resolution (MTTR)</div>
          <div className="sic-kpi-value">{totals.avgResolutionHours}h</div>
          <div className="sic-kpi-sub">{totals.resolvedTickets || 0} tickets resolved</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#f59e0b' }}>
          <div className="sic-kpi-label">Recurring Hotspots</div>
          <div className="sic-kpi-value">{totals.recurringHotspotsCount}</div>
          <div className="sic-kpi-sub">Repeat issues (90 days)</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#6366f1' }}>
          <div className="sic-kpi-label">Preventive &amp; NOCs</div>
          <div className="sic-kpi-value">{preventive.length + safety.length}</div>
          <div className="sic-kpi-sub">{preventive.length} PM · {safety.length} NOC</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="sic-tabs">
        <button type="button" className={`sic-tab ${subTab === 'tickets' ? 'active' : ''}`} onClick={() => setSubTab('tickets')}>
          <Wrench size={15} /> Complaints &amp; Work Orders ({tickets.length})
        </button>
        <button type="button" className={`sic-tab ${subTab === 'hotspots' ? 'active' : ''}`} onClick={() => setSubTab('hotspots')}>
          <TrendingUp size={15} /> Recurring Hotspots ({totals.recurringHotspotsCount})
        </button>
        <button type="button" className={`sic-tab ${subTab === 'preventive' ? 'active' : ''}`} onClick={() => setSubTab('preventive')}>
          <Calendar size={15} /> Preventive Maintenance ({preventive.length})
        </button>
        <button type="button" className={`sic-tab ${subTab === 'safety' ? 'active' : ''}`} onClick={() => setSubTab('safety')}>
          <ShieldCheck size={15} /> Safety &amp; NOCs ({safety.length})
        </button>
      </div>

      {/* TAB 1: TICKETS */}
      {subTab === 'tickets' && (
        <div className="sic-card">
          <div className="sic-filters">
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                className="sic-input search"
                style={{ width: '100%', paddingLeft: 32 }}
                placeholder="Search ticket ID, issue, location, reporter, team..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="sic-select" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="ALL">All Statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{fmt(s)}</option>)}
            </select>
            <select className="sic-select" value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)}>
              <option value="ALL">All Priorities</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{fmt(p)}</option>)}
            </select>
            <select className="sic-select" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{fmt(c)}</option>)}
            </select>
          </div>

          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Issue &amp; Category</th>
                  <th>Location</th>
                  <th>Priority</th>
                  <th>Assigned Team</th>
                  <th>Status &amp; SLA</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="sic-empty">
                      {tickets.length === 0
                        ? 'No complaints or work orders logged yet. Click "Report Issue / Work Order" to create the first ticket in Neon DB.'
                        : 'No tickets match your current filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredTickets.map((t) => {
                    const sc = statusColors(t.status);
                    const pc = priorityColors(t.priority);
                    const overdue =
                      !['RESOLVED', 'CLOSED'].includes(t.status) &&
                      t.slaDueAt &&
                      new Date(t.slaDueAt) < new Date();
                    return (
                      <tr key={t.id}>
                        <td>
                          <code style={{ fontWeight: 700, color: '#0284c7', fontSize: '0.76rem' }}>{t.ticketNumber}</code>
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                            {new Date(t.createdAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td>
                          <strong>{t.title}</strong>
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                            {fmt(t.category)} · by {t.reportedByName}
                          </div>
                          {t.photoUrl && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', color: '#0284c7', marginTop: 2 }}>
                              <ImageIcon size={11} /> Photo attached
                            </span>
                          )}
                        </td>
                        <td>
                          <div>{t.building ? `${t.building.code} - ${t.building.name}` : t.locationText}</div>
                          {t.room && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>Room: {t.room.roomNumber}</div>}
                        </td>
                        <td>
                          <span className="sic-badge" style={{ color: pc.color, background: pc.bg }}>{t.priority}</span>
                        </td>
                        <td>
                          <div>{t.assignedTeam || 'Unassigned'}</div>
                          {t.assignedToName && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{t.assignedToName}</div>}
                        </td>
                        <td>
                          <span className="sic-badge" style={{ color: sc.color, background: sc.bg }}>{fmt(t.status)}</span>
                          {overdue && (
                            <div style={{ fontSize: '0.68rem', color: '#dc2626', fontWeight: 700, marginTop: 3 }}>
                              <Clock size={10} style={{ verticalAlign: 'middle' }} /> SLA Overdue
                            </div>
                          )}
                          {t.resolutionMinutes && (
                            <div style={{ fontSize: '0.69rem', color: '#047857', marginTop: 2 }}>
                              Resolved in {(t.resolutionMinutes / 60).toFixed(1)}h
                            </div>
                          )}
                        </td>
                        <td>
                          <button type="button" className="sic-btn sm" onClick={() => openManageTicket(t)}>
                            <History size={13} /> {canManage ? 'Manage' : 'Details'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: RECURRING HOTSPOTS */}
      {subTab === 'hotspots' && (
        <div className="sic-card">
          <div style={{ marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Recurring Infrastructure Hotspots (Last 90 Days)</h3>
            <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              Locations with 2 or more complaints in the same category — non-AI baseline preparing clean training data for Phase 2 ML clustering.
            </p>
          </div>
          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Building Code</th>
                  <th>Category</th>
                  <th>Total Tickets</th>
                  <th>Currently Open</th>
                  <th>Last Reported</th>
                </tr>
              </thead>
              <tbody>
                {(analytics?.recurringHotspots || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="sic-empty">No recurring hotspots detected yet (triggers when a location has ≥ 2 complaints in the same category).</td>
                  </tr>
                ) : (
                  analytics.recurringHotspots.map((h, i) => (
                    <tr key={`${h.location}-${h.category}-${i}`}>
                      <td><strong>{h.location}</strong></td>
                      <td><code>{h.buildingCode}</code></td>
                      <td>{fmt(h.category)}</td>
                      <td><strong>{h.count}</strong></td>
                      <td>{h.openCount > 0 ? <span style={{ color: '#dc2626', fontWeight: 700 }}>{h.openCount} open</span> : '0'}</td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b' }}>{new Date(h.lastReportedAt).toLocaleDateString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PREVENTIVE MAINTENANCE */}
      {subTab === 'preventive' && (
        <div className="sic-card">
          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Asset / System</th>
                  <th>Facility</th>
                  <th>Frequency</th>
                  <th>Assigned Team</th>
                  <th>Next Due</th>
                  <th>Status</th>
                  {canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {preventive.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} className="sic-empty">No preventive maintenance schedules yet.</td>
                  </tr>
                ) : (
                  preventive.map((pm) => {
                    const sc = statusColors(pm.status);
                    return (
                      <tr key={pm.id}>
                        <td><strong>{pm.asset}</strong><div style={{ fontSize: '0.73rem', color: '#64748b' }}>{fmt(pm.category)}</div></td>
                        <td>{pm.facility}</td>
                        <td>{fmt(pm.frequency)}</td>
                        <td>{pm.assignedTeam}</td>
                        <td style={{ fontSize: '0.8rem' }}>{new Date(pm.nextDueDate).toLocaleDateString()}</td>
                        <td><span className="sic-badge" style={{ color: sc.color, background: sc.bg }}>{fmt(pm.status)}</span></td>
                        {canManage && (
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {pm.status !== 'COMPLETED' && (
                                <button type="button" className="sic-btn sm primary" onClick={() => handleCompletePm(pm)}>
                                  Done
                                </button>
                              )}
                              <button type="button" className="sic-btn sm danger" onClick={() => handleDeletePm(pm)}>
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SAFETY & NOCs */}
      {subTab === 'safety' && (
        <div className="sic-card">
          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Certificate No</th>
                  <th>Title &amp; Authority</th>
                  <th>Facility</th>
                  <th>Issued / Expiry</th>
                  <th>Status</th>
                  {canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {safety.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 6 : 5} className="sic-empty">No safety inspection certificates or NOCs recorded yet.</td>
                  </tr>
                ) : (
                  safety.map((saf) => {
                    const sc = statusColors(saf.status);
                    return (
                      <tr key={saf.id}>
                        <td><code style={{ fontWeight: 700, color: '#0284c7' }}>{saf.certificateNo}</code></td>
                        <td><strong>{saf.title}</strong><div style={{ fontSize: '0.73rem', color: '#64748b' }}>{saf.authority}</div></td>
                        <td>{saf.facility}</td>
                        <td style={{ fontSize: '0.78rem' }}>
                          {new Date(saf.issueDate).toLocaleDateString()} → {new Date(saf.expiryDate).toLocaleDateString()}
                        </td>
                        <td><span className="sic-badge" style={{ color: sc.color, background: sc.bg }}>{fmt(saf.status)}</span></td>
                        {canManage && (
                          <td>
                            <button type="button" className="sic-btn sm danger" onClick={() => handleDeleteSafety(saf)}>
                              <Trash2 size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: CREATE COMPLAINT / WORK ORDER */}
      {createOpen && (
        <div className="sic-modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>Report Infrastructure Issue / Log Work Order</h3>
              <button type="button" className="sic-btn sm" onClick={() => setCreateOpen(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateTicket}>
              <div className="sic-form-grid">
                <div className="sic-field full">
                  <label>Issue Title *</label>
                  <input className="sic-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Projector power failure in Room CS-101" />
                </div>
                <div className="sic-field">
                  <label>Category</label>
                  <select className="sic-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{fmt(c)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Priority</label>
                  <select className="sic-select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{fmt(p)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Severity</label>
                  <select className="sic-select" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                    {SEVERITIES.map((s) => <option key={s} value={s}>{fmt(s)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Building</label>
                  <select className="sic-select" value={form.buildingId} onChange={(e) => setForm({ ...form, buildingId: e.target.value, roomId: '' })}>
                    <option value="">-- Optional --</option>
                    {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Room / Facility</label>
                  <select className="sic-select" value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })}>
                    <option value="">-- Optional --</option>
                    {roomsForBuilding.map((r) => <option key={r.id} value={r.id}>{r.roomNumber} ({r.building})</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Location Details</label>
                  <input className="sic-input" value={form.locationText} onChange={(e) => setForm({ ...form, locationText: e.target.value })} placeholder="Near north corridor, 2nd floor" />
                </div>
                {canManage && (
                  <>
                    <div className="sic-field">
                      <label>Assign Team</label>
                      <input className="sic-input" value={form.assignedTeam} onChange={(e) => setForm({ ...form, assignedTeam: e.target.value })} placeholder="Electrical Unit" />
                    </div>
                    <div className="sic-field">
                      <label>Assign Technician</label>
                      <input className="sic-input" value={form.assignedToName} onChange={(e) => setForm({ ...form, assignedToName: e.target.value })} placeholder="Technician name" />
                    </div>
                  </>
                )}
                <div className="sic-field full">
                  <label>Description *</label>
                  <textarea className="sic-textarea" required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe the issue clearly..." />
                </div>
                <div className="sic-field full">
                  <label>Attach Photograph (optional, max 3 MB)</label>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} />
                  {form.photoUrl && (
                    <img src={form.photoUrl} alt="Issue preview" style={{ marginTop: 8, maxHeight: 140, borderRadius: 8, objectFit: 'cover' }} />
                  )}
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setCreateOpen(false)}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Submitting...' : 'Submit Ticket'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MANAGE / VIEW TICKET */}
      {selectedTicket && (
        <div className="sic-modal-backdrop" onClick={() => setSelectedTicket(null)}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>{selectedTicket.ticketNumber} — {selectedTicket.title}</h3>
              <button type="button" className="sic-btn sm" onClick={() => setSelectedTicket(null)}><X size={14} /></button>
            </div>
            <div style={{ fontSize: '0.84rem', marginBottom: '0.9rem', background: '#f8fafc', padding: 10, borderRadius: 8 }}>
              <div><strong>Description:</strong> {selectedTicket.description}</div>
              <div style={{ marginTop: 4, color: '#64748b' }}>
                Reported by {selectedTicket.reportedByName} ({selectedTicket.reportedByRole}) · {selectedTicket.locationText}
              </div>
              {selectedTicket.photoUrl && (
                <img src={selectedTicket.photoUrl} alt="Ticket attachment" style={{ marginTop: 8, maxHeight: 180, borderRadius: 8, maxWidth: '100%' }} />
              )}
            </div>

            {canManage && (
              <form onSubmit={handleUpdateTicket} style={{ marginBottom: '1rem' }}>
                <div className="sic-form-grid">
                  <div className="sic-field">
                    <label>Status</label>
                    <select className="sic-select" value={updateForm.status} onChange={(e) => setUpdateForm({ ...updateForm, status: e.target.value })}>
                      {STATUSES.map((s) => <option key={s} value={s}>{fmt(s)}</option>)}
                    </select>
                  </div>
                  <div className="sic-field">
                    <label>Assigned Team</label>
                    <input className="sic-input" value={updateForm.assignedTeam} onChange={(e) => setUpdateForm({ ...updateForm, assignedTeam: e.target.value })} />
                  </div>
                  <div className="sic-field full">
                    <label>Assigned Technician Name</label>
                    <input className="sic-input" value={updateForm.assignedToName} onChange={(e) => setUpdateForm({ ...updateForm, assignedToName: e.target.value })} />
                  </div>
                  <div className="sic-field full">
                    <label>Status Update Note</label>
                    <input className="sic-input" value={updateForm.note} onChange={(e) => setUpdateForm({ ...updateForm, note: e.target.value })} placeholder="e.g., Replaced faulty MCB and tested load" />
                  </div>
                  <div className="sic-field full">
                    <label>Resolution Notes</label>
                    <textarea className="sic-textarea" rows={2} value={updateForm.resolutionNotes} onChange={(e) => setUpdateForm({ ...updateForm, resolutionNotes: e.target.value })} />
                  </div>
                </div>
                <div className="sic-modal-footer">
                  <button type="button" className="sic-btn" onClick={() => setSelectedTicket(null)}>Close</button>
                  <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Update Ticket'}</button>
                </div>
              </form>
            )}

            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
              Status Timeline
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
              {(selectedTicket.history || []).length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>No history entries recorded.</div>
              ) : (
                selectedTicket.history.map((h) => (
                  <div key={h.id} style={{ padding: '7px 9px', borderLeft: '3px solid #0284c7', background: '#f8fafc', borderRadius: 6, fontSize: '0.78rem' }}>
                    <strong>{fmt(h.toStatus)}</strong> · {h.actorName} ({new Date(h.createdAt).toLocaleString()})
                    {h.note && <div style={{ color: '#475569', marginTop: 2 }}>{h.note}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PREVENTIVE SCHEDULE */}
      {pmOpen && (
        <div className="sic-modal-backdrop" onClick={() => setPmOpen(false)}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>Add Preventive Maintenance Schedule</h3>
              <button type="button" className="sic-btn sm" onClick={() => setPmOpen(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreatePm}>
              <div className="sic-form-grid">
                <div className="sic-field full">
                  <label>Asset / Equipment *</label>
                  <input className="sic-input" required value={pmForm.asset} onChange={(e) => setPmForm({ ...pmForm, asset: e.target.value })} placeholder="Central HVAC Chiller Unit 1" />
                </div>
                <div className="sic-field">
                  <label>Facility *</label>
                  <input className="sic-input" required value={pmForm.facility} onChange={(e) => setPmForm({ ...pmForm, facility: e.target.value })} placeholder="Main Academic Block" />
                </div>
                <div className="sic-field">
                  <label>Frequency</label>
                  <select className="sic-select" value={pmForm.frequency} onChange={(e) => setPmForm({ ...pmForm, frequency: e.target.value })}>
                    {FREQUENCIES.map((f) => <option key={f} value={f}>{fmt(f)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Category</label>
                  <select className="sic-select" value={pmForm.category} onChange={(e) => setPmForm({ ...pmForm, category: e.target.value })}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{fmt(c)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Assigned Team *</label>
                  <input className="sic-input" required value={pmForm.assignedTeam} onChange={(e) => setPmForm({ ...pmForm, assignedTeam: e.target.value })} placeholder="HVAC Servicing Team" />
                </div>
                <div className="sic-field full">
                  <label>Next Due Date *</label>
                  <input className="sic-input" required type="date" value={pmForm.nextDueDate} onChange={(e) => setPmForm({ ...pmForm, nextDueDate: e.target.value })} />
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setPmOpen(false)}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Save Schedule'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SAFETY NOC */}
      {safetyOpen && (
        <div className="sic-modal-backdrop" onClick={() => setSafetyOpen(false)}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>Add Safety Inspection / Statutory NOC</h3>
              <button type="button" className="sic-btn sm" onClick={() => setSafetyOpen(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateSafety}>
              <div className="sic-form-grid">
                <div className="sic-field full">
                  <label>Inspection / NOC Title *</label>
                  <input className="sic-input" required value={safetyForm.title} onChange={(e) => setSafetyForm({ ...safetyForm, title: e.target.value })} placeholder="Annual Fire Safety Clearance" />
                </div>
                <div className="sic-field">
                  <label>Issuing Authority *</label>
                  <input className="sic-input" required value={safetyForm.authority} onChange={(e) => setSafetyForm({ ...safetyForm, authority: e.target.value })} placeholder="State Fire Directorate" />
                </div>
                <div className="sic-field">
                  <label>Certificate No *</label>
                  <input className="sic-input" required value={safetyForm.certificateNo} onChange={(e) => setSafetyForm({ ...safetyForm, certificateNo: e.target.value })} placeholder="FIRE-NOC-2026-01" />
                </div>
                <div className="sic-field full">
                  <label>Facility *</label>
                  <input className="sic-input" required value={safetyForm.facility} onChange={(e) => setSafetyForm({ ...safetyForm, facility: e.target.value })} placeholder="Entire Campus" />
                </div>
                <div className="sic-field">
                  <label>Issue Date *</label>
                  <input className="sic-input" required type="date" value={safetyForm.issueDate} onChange={(e) => setSafetyForm({ ...safetyForm, issueDate: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Expiry Date *</label>
                  <input className="sic-input" required type="date" value={safetyForm.expiryDate} onChange={(e) => setSafetyForm({ ...safetyForm, expiryDate: e.target.value })} />
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setSafetyOpen(false)}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Save NOC'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
