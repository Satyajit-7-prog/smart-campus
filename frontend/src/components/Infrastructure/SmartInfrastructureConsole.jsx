import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  MapPin,
  Plus,
  RefreshCw,
  ClipboardCheck,
  Search,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ListChecks,
} from 'lucide-react';
import { api } from '../../services/api.js';
import './SmartInfrastructureConsole.css';

const CONDITION_META = {
  EXCELLENT: { label: 'Excellent', color: '#047857', bg: '#d1fae5', border: '#10b981' },
  GOOD: { label: 'Good', color: '#0369a1', bg: '#e0f2fe', border: '#0ea5e9' },
  NEEDS_REPAIR: { label: 'Needs Repair', color: '#b45309', bg: '#fef3c7', border: '#f59e0b' },
  UNDER_MAINTENANCE: { label: 'Under Maintenance', color: '#7c2d12', bg: '#ffedd5', border: '#f97316' },
  CRITICAL: { label: 'Critical', color: '#b91c1c', bg: '#fee2e2', border: '#ef4444' },
};

const BUILDING_CATEGORIES = [
  'ACADEMIC',
  'LAB_COMPLEX',
  'LIBRARY',
  'HOSTEL',
  'AUDITORIUM',
  'ADMIN',
  'CAFETERIA',
  'SPORTS',
  'OTHER',
];

const ROOM_TYPES = [
  'CLASSROOM',
  'SMART_CLASSROOM',
  'COMPUTER_LAB',
  'HARDWARE_LAB',
  'ELECTRONICS_LAB',
  'SEMINAR_HALL',
  'AUDITORIUM',
  'WORKSHOP',
  'LIBRARY',
  'HOSTEL',
  'CAFETERIA',
  'SPORTS_FACILITY',
  'OFFICE',
  'HEALTH_CENTER',
  'COMMON_AREA',
  'OTHER',
];

const AVAILABILITY_OPTIONS = ['AVAILABLE', 'PARTIALLY_OCCUPIED', 'OCCUPIED', 'MAINTENANCE', 'CLOSED'];
const ZONES = ['NORTH', 'SOUTH', 'EAST', 'WEST', 'CENTRAL'];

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

function formatLabel(val) {
  return String(val || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getConditionMeta(cond) {
  const key = String(cond || 'GOOD').toUpperCase().replace(/\s+/g, '_');
  return CONDITION_META[key] || CONDITION_META.GOOD;
}

const EMPTY_BUILDING = {
  code: '',
  name: '',
  category: 'ACADEMIC',
  floors: 3,
  primaryUse: '',
  location: '',
  zone: 'CENTRAL',
  mapX: 10,
  mapY: 16,
  mapWidth: 20,
  mapHeight: 20,
  condition: 'GOOD',
  availabilityStatus: 'AVAILABLE',
  notes: '',
};

const EMPTY_ROOM = {
  roomNumber: '',
  buildingId: '',
  building: '',
  floor: '1st Floor',
  roomType: 'CLASSROOM',
  capacity: 60,
  department: 'CSE',
  facilitiesText: '',
  condition: 'GOOD',
  availabilityStatus: 'AVAILABLE',
  locationDetails: '',
  notes: '',
};

export default function SmartInfrastructureConsole({ account }) {
  const roleKey = String(account?.role || account?.roleEnum || '').toLowerCase();
  const canManage = MANAGER_ROLES.has(roleKey);

  const [subTab, setSubTab] = useState('map'); // 'map' | 'directory' | 'buildings' | 'inspections'
  const [summary, setSummary] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [inspections, setInspections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Interactive map selection
  const [selectedBuildingId, setSelectedBuildingId] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterBuilding, setFilterBuilding] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [filterCondition, setFilterCondition] = useState('ALL');

  // Modals
  const [buildingModal, setBuildingModal] = useState({ open: false, editing: null });
  const [buildingForm, setBuildingForm] = useState(EMPTY_BUILDING);
  const [roomModal, setRoomModal] = useState({ open: false, editing: null });
  const [roomForm, setRoomForm] = useState(EMPTY_ROOM);
  const [inspectionModal, setInspectionModal] = useState({ open: false, buildingId: '', roomId: '', label: '' });
  const [inspectionForm, setInspectionForm] = useState({ condition: 'GOOD', summary: '', findings: '' });
  const [saving, setSaving] = useState(false);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, bldRes, roomRes, insRes] = await Promise.all([
        api.getFacilitiesSummary(),
        api.getBuildings(),
        api.getFacilityRooms(),
        api.getFacilityInspections(),
      ]);
      const nextBuildings = bldRes?.data || [];
      setSummary(sumRes?.data || null);
      setBuildings(nextBuildings);
      setRooms(roomRes?.data || []);
      setInspections(insRes?.data || []);
      if (nextBuildings.length > 0 && !selectedBuildingId) {
        setSelectedBuildingId(nextBuildings[0].id);
      } else if (selectedBuildingId && !nextBuildings.some((b) => b.id === selectedBuildingId)) {
        setSelectedBuildingId(nextBuildings[0]?.id || null);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load campus infrastructure data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectedBuilding = useMemo(
    () => buildings.find((b) => b.id === selectedBuildingId) || null,
    [buildings, selectedBuildingId],
  );

  const selectedBuildingRooms = useMemo(
    () => (selectedBuildingId ? rooms.filter((r) => r.buildingId === selectedBuildingId) : []),
    [rooms, selectedBuildingId],
  );

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rooms.filter((r) => {
      if (filterBuilding !== 'ALL' && r.buildingId !== filterBuilding) return false;
      if (filterType !== 'ALL' && r.roomType !== filterType) return false;
      if (filterCondition !== 'ALL' && String(r.condition || '').toUpperCase() !== filterCondition) return false;
      if (q) {
        const hay = `${r.roomNumber} ${r.building} ${r.floor} ${r.department} ${r.roomType} ${r.locationDetails || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, search, filterBuilding, filterType, filterCondition]);

  // ---------------- Building CRUD ----------------
  const openCreateBuilding = () => {
    const idx = buildings.length;
    setBuildingForm({
      ...EMPTY_BUILDING,
      code: `BLD-${String(idx + 1).padStart(2, '0')}`,
      mapX: Math.min(72, 6 + (idx % 3) * 30),
      mapY: Math.min(68, 12 + Math.floor(idx / 3) * 32),
    });
    setBuildingModal({ open: true, editing: null });
  };

  const openEditBuilding = (b) => {
    setBuildingForm({
      code: b.code,
      name: b.name,
      category: b.category || 'ACADEMIC',
      floors: b.floors || 1,
      primaryUse: b.primaryUse || '',
      location: b.location || '',
      zone: b.zone || 'CENTRAL',
      mapX: b.mapX ?? 10,
      mapY: b.mapY ?? 10,
      mapWidth: b.mapWidth ?? 20,
      mapHeight: b.mapHeight ?? 20,
      condition: b.condition || 'GOOD',
      availabilityStatus: b.availabilityStatus || 'AVAILABLE',
      notes: b.notes || '',
    });
    setBuildingModal({ open: true, editing: b });
  };

  const handleSaveBuilding = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...buildingForm,
        floors: Number(buildingForm.floors) || 1,
        mapX: Number(buildingForm.mapX) || 0,
        mapY: Number(buildingForm.mapY) || 0,
        mapWidth: Number(buildingForm.mapWidth) || 18,
        mapHeight: Number(buildingForm.mapHeight) || 18,
      };
      if (buildingModal.editing) {
        const { code: _omit, ...updatePayload } = payload;
        await api.updateBuilding(buildingModal.editing.id, updatePayload);
        showToast(`Building "${payload.name}" updated.`);
      } else {
        await api.createBuilding(payload);
        showToast(`Building "${payload.name}" added to Neon DB.`);
      }
      setBuildingModal({ open: false, editing: null });
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to save building.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBuilding = async (b) => {
    if (!window.confirm(`Delete building "${b.name}" (${b.code})? Linked rooms will stay intact without a building reference.`)) return;
    try {
      await api.deleteBuilding(b.id);
      showToast(`Deleted building "${b.code}".`);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to delete building.', 'error');
    }
  };

  // ---------------- Room / Facility CRUD ----------------
  const openCreateRoom = (presetBuildingId = '') => {
    const b = buildings.find((item) => item.id === presetBuildingId);
    setRoomForm({
      ...EMPTY_ROOM,
      buildingId: presetBuildingId || '',
      building: b?.name || '',
    });
    setRoomModal({ open: true, editing: null });
  };

  const openEditRoom = (r) => {
    setRoomForm({
      roomNumber: r.roomNumber,
      buildingId: r.buildingId || '',
      building: r.building || '',
      floor: r.floor || '1st Floor',
      roomType: r.roomType || 'CLASSROOM',
      capacity: r.capacity || 60,
      department: r.department || 'GENERAL',
      facilitiesText: Array.isArray(r.facilities) ? r.facilities.join(', ') : '',
      condition: r.condition || 'GOOD',
      availabilityStatus: r.availabilityStatus || 'AVAILABLE',
      locationDetails: r.locationDetails || '',
      notes: r.notes || '',
    });
    setRoomModal({ open: true, editing: r });
  };

  const handleSaveRoom = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const facilities = roomForm.facilitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const selectedB = buildings.find((b) => b.id === roomForm.buildingId);
      const payload = {
        roomNumber: roomForm.roomNumber,
        buildingId: roomForm.buildingId || undefined,
        building: selectedB?.name || roomForm.building || 'Main Campus',
        floor: roomForm.floor,
        roomType: roomForm.roomType,
        capacity: Number(roomForm.capacity) || 60,
        department: roomForm.department,
        facilities,
        condition: roomForm.condition,
        availabilityStatus: roomForm.availabilityStatus,
        locationDetails: roomForm.locationDetails,
        notes: roomForm.notes,
      };
      if (roomModal.editing) {
        const { roomNumber: _omit, ...updatePayload } = payload;
        await api.updateFacilityRoom(roomModal.editing.id, updatePayload);
        showToast(`Facility "${roomForm.roomNumber}" updated.`);
      } else {
        await api.createFacilityRoom(payload);
        showToast(`Facility "${roomForm.roomNumber}" added to Neon DB.`);
      }
      setRoomModal({ open: false, editing: null });
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to save facility.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async (r) => {
    if (!window.confirm(`Delete facility "${r.roomNumber}"?`)) return;
    try {
      await api.deleteFacilityRoom(r.id);
      showToast(`Deleted facility "${r.roomNumber}".`);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to delete facility.', 'error');
    }
  };

  // ---------------- Inspection ----------------
  const openInspection = ({ buildingId = '', roomId = '', label = '', condition = 'GOOD' }) => {
    setInspectionForm({ condition: condition || 'GOOD', summary: '', findings: '' });
    setInspectionModal({ open: true, buildingId, roomId, label });
  };

  const handleSaveInspection = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createFacilityInspection({
        buildingId: inspectionModal.buildingId || undefined,
        roomId: inspectionModal.roomId || undefined,
        condition: inspectionForm.condition,
        summary: inspectionForm.summary,
        findings: inspectionForm.findings,
      });
      showToast(`Inspection logged for ${inspectionModal.label}.`);
      setInspectionModal({ open: false, buildingId: '', roomId: '', label: '' });
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Failed to log inspection.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const totals = summary?.totals || {
    buildings: 0,
    rooms: 0,
    totalCapacity: 0,
    attentionRequired: 0,
    openIssues: 0,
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
            <Building2 size={13} /> Live PostgreSQL · Module 1
          </span>
          <h2 className="sic-title">Smart Infrastructure &amp; Facility Directory</h2>
          <p className="sic-subtitle">
            Centralized campus buildings, classrooms, labs, libraries, hostels, seminar halls, interactive map &amp; inspections
          </p>
        </div>
        <div className="sic-actions">
          <button type="button" className="sic-btn" onClick={loadAll} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
          {canManage && (
            <>
              <button type="button" className="sic-btn" onClick={() => openCreateRoom(selectedBuildingId || '')}>
                <Plus size={14} /> Add Room / Facility
              </button>
              <button type="button" className="sic-btn primary" onClick={openCreateBuilding}>
                <Plus size={14} /> Add Building
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="sic-card" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b', fontSize: '0.86rem' }}>
          <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          {error}
        </div>
      )}

      {/* Live KPI Strip */}
      <div className="sic-kpi-grid">
        <div className="sic-kpi" style={{ borderLeftColor: '#0284c7' }}>
          <div className="sic-kpi-label">Campus Buildings</div>
          <div className="sic-kpi-value">{totals.buildings}</div>
          <div className="sic-kpi-sub">Registered in database</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#10b981' }}>
          <div className="sic-kpi-label">Rooms &amp; Facilities</div>
          <div className="sic-kpi-value">{totals.rooms}</div>
          <div className="sic-kpi-sub">Classrooms, labs, halls &amp; more</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#6366f1' }}>
          <div className="sic-kpi-label">Total Seating Capacity</div>
          <div className="sic-kpi-value">{totals.totalCapacity}</div>
          <div className="sic-kpi-sub">Across all registered rooms</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#f59e0b' }}>
          <div className="sic-kpi-label">Needs Attention</div>
          <div className="sic-kpi-value">{totals.attentionRequired}</div>
          <div className="sic-kpi-sub">Repair / Maintenance / Critical</div>
        </div>
        <div className="sic-kpi" style={{ borderLeftColor: '#ef4444' }}>
          <div className="sic-kpi-label">Open Campus Issues</div>
          <div className="sic-kpi-value">{totals.openIssues}</div>
          <div className="sic-kpi-sub">Academic, hostel &amp; lab complaints</div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="sic-tabs">
        <button type="button" className={`sic-tab ${subTab === 'map' ? 'active' : ''}`} onClick={() => setSubTab('map')}>
          <MapPin size={15} /> Interactive Campus Map
        </button>
        <button type="button" className={`sic-tab ${subTab === 'directory' ? 'active' : ''}`} onClick={() => setSubTab('directory')}>
          <Layers size={15} /> Facility Directory ({rooms.length})
        </button>
        <button type="button" className={`sic-tab ${subTab === 'buildings' ? 'active' : ''}`} onClick={() => setSubTab('buildings')}>
          <Building2 size={15} /> Buildings ({buildings.length})
        </button>
        <button type="button" className={`sic-tab ${subTab === 'inspections' ? 'active' : ''}`} onClick={() => setSubTab('inspections')}>
          <ListChecks size={15} /> Inspections ({inspections.length})
        </button>
      </div>

      {/* TAB 1: INTERACTIVE CAMPUS MAP */}
      {subTab === 'map' && (
        <div className="sic-map-layout">
          <div className="sic-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <strong style={{ fontSize: '0.92rem' }}>Campus Block Blueprint (Click a building to inspect)</strong>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Live condition overlay</span>
            </div>
            <div className="sic-map-canvas">
              <span className="sic-map-zone-label" style={{ top: 8, left: '50%', transform: 'translateX(-50%)' }}>North Zone</span>
              <span className="sic-map-zone-label" style={{ bottom: 8, left: '50%', transform: 'translateX(-50%)' }}>South Zone</span>
              <span className="sic-map-zone-label" style={{ top: '50%', left: 8, transform: 'translateY(-50%) rotate(-90deg)' }}>West</span>
              <span className="sic-map-zone-label" style={{ top: '50%', right: 8, transform: 'translateY(-50%) rotate(90deg)' }}>East</span>

              {buildings.length === 0 ? (
                <div className="sic-empty" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <Building2 size={34} color="#94a3b8" style={{ marginBottom: 8 }} />
                  <div><strong>No buildings registered yet.</strong></div>
                  <div style={{ marginTop: 4, fontSize: '0.8rem' }}>
                    {canManage ? 'Click "Add Building" to place your first campus block on the map.' : 'Administrators have not added buildings yet.'}
                  </div>
                </div>
              ) : (
                buildings.map((b) => {
                  const meta = getConditionMeta(b.condition);
                  const isSelected = b.id === selectedBuildingId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`sic-map-block ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedBuildingId(b.id)}
                      style={{
                        left: `${Math.max(2, Math.min(82, b.mapX ?? 10))}%`,
                        top: `${Math.max(4, Math.min(78, b.mapY ?? 10))}%`,
                        width: `${Math.max(12, Math.min(45, b.mapWidth ?? 20))}%`,
                        height: `${Math.max(12, Math.min(45, b.mapHeight ?? 20))}%`,
                        borderColor: meta.border,
                        background: isSelected ? meta.bg : 'rgba(255,255,255,0.96)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 4 }}>
                        <code style={{ fontSize: '0.68rem', fontWeight: 800, color: meta.color }}>{b.code}</code>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#475569' }}>{b.floors}F</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                        {b.name}
                      </div>
                      <div style={{ fontSize: '0.67rem', color: '#475569' }}>
                        {b.roomCount || 0} rooms · {b.totalCapacity || 0} seats
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            <div className="sic-legend">
              {Object.entries(CONDITION_META).map(([key, meta]) => (
                <span key={key}>
                  <span className="sic-legend-dot" style={{ background: meta.border }} />
                  {meta.label}
                </span>
              ))}
            </div>
          </div>

          {/* Right detail panel */}
          <div className="sic-card">
            {!selectedBuilding ? (
              <div className="sic-empty">Select a building on the map to inspect details, capacity, rooms &amp; condition.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <code style={{ fontWeight: 800, color: '#0284c7', fontSize: '0.8rem' }}>{selectedBuilding.code}</code>
                  <span
                    className="sic-badge"
                    style={{
                      color: getConditionMeta(selectedBuilding.condition).color,
                      background: getConditionMeta(selectedBuilding.condition).bg,
                    }}
                  >
                    {getConditionMeta(selectedBuilding.condition).label}
                  </span>
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>{selectedBuilding.name}</h3>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                    {formatLabel(selectedBuilding.category)} · {formatLabel(selectedBuilding.zone)} Zone · {selectedBuilding.floors} Floors
                  </div>
                </div>

                {selectedBuilding.primaryUse && (
                  <div style={{ fontSize: '0.82rem', background: '#f8fafc', padding: '8px 10px', borderRadius: 8 }}>
                    <strong>Primary Use:</strong> {selectedBuilding.primaryUse}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: '0.8rem' }}>
                  <div style={{ background: '#f8fafc', padding: 8, borderRadius: 8 }}>
                    <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700 }}>ROOMS</div>
                    <strong style={{ fontSize: '1.05rem' }}>{selectedBuilding.roomCount || 0}</strong>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 8, borderRadius: 8 }}>
                    <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700 }}>CAPACITY</div>
                    <strong style={{ fontSize: '1.05rem' }}>{selectedBuilding.totalCapacity || 0}</strong>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 8, borderRadius: 8 }}>
                    <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700 }}>STATUS</div>
                    <strong>{formatLabel(selectedBuilding.availabilityStatus)}</strong>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 8, borderRadius: 8 }}>
                    <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 700 }}>LAST INSPECTED</div>
                    <strong>
                      {selectedBuilding.lastInspectedAt
                        ? new Date(selectedBuilding.lastInspectedAt).toLocaleDateString()
                        : 'Not yet'}
                    </strong>
                  </div>
                </div>

                {canManage && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button type="button" className="sic-btn sm primary" onClick={() => openCreateRoom(selectedBuilding.id)}>
                      <Plus size={13} /> Add Room
                    </button>
                    <button
                      type="button"
                      className="sic-btn sm"
                      onClick={() =>
                        openInspection({
                          buildingId: selectedBuilding.id,
                          label: `${selectedBuilding.code} - ${selectedBuilding.name}`,
                          condition: selectedBuilding.condition,
                        })
                      }
                    >
                      <ClipboardCheck size={13} /> Log Inspection
                    </button>
                    <button type="button" className="sic-btn sm" onClick={() => openEditBuilding(selectedBuilding)}>
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                )}

                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                    Rooms in this building ({selectedBuildingRooms.length})
                  </div>
                  {selectedBuildingRooms.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>No rooms linked to this building yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                      {selectedBuildingRooms.map((r) => {
                        const meta = getConditionMeta(r.condition);
                        return (
                          <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: '0.78rem' }}>
                            <div>
                              <strong>{r.roomNumber}</strong> · {formatLabel(r.roomType)}
                              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{r.floor} · {r.capacity} seats</div>
                            </div>
                            <span className="sic-badge" style={{ color: meta.color, background: meta.bg }}>{meta.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DIGITAL FACILITY DIRECTORY */}
      {subTab === 'directory' && (
        <div className="sic-card">
          <div className="sic-filters">
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                className="sic-input search"
                style={{ width: '100%', paddingLeft: 32 }}
                placeholder="Search room number, building, floor, department..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="sic-select" value={filterBuilding} onChange={(e) => setFilterBuilding(e.target.value)}>
              <option value="ALL">All Buildings</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
              ))}
            </select>
            <select className="sic-select" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="ALL">All Types</option>
              {ROOM_TYPES.map((t) => (
                <option key={t} value={t}>{formatLabel(t)}</option>
              ))}
            </select>
            <select className="sic-select" value={filterCondition} onChange={(e) => setFilterCondition(e.target.value)}>
              <option value="ALL">All Conditions</option>
              {Object.keys(CONDITION_META).map((c) => (
                <option key={c} value={c}>{CONDITION_META[c].label}</option>
              ))}
            </select>
          </div>

          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Facility / Room</th>
                  <th>Building &amp; Floor</th>
                  <th>Type &amp; Dept</th>
                  <th>Capacity</th>
                  <th>Condition</th>
                  <th>Availability</th>
                  <th>Last Inspected</th>
                  {canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} className="sic-empty">
                      {rooms.length === 0
                        ? 'No facilities registered in Neon yet. Click "Add Room / Facility" to add classrooms, labs, seminar halls, or libraries.'
                        : 'No facilities match your current filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((r) => {
                    const meta = getConditionMeta(r.condition);
                    return (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.roomNumber}</strong>
                          {r.locationDetails && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{r.locationDetails}</div>}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.buildingRef?.name || r.building}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{r.floor}</div>
                        </td>
                        <td>
                          <div>{formatLabel(r.roomType)}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{r.department}</div>
                        </td>
                        <td><strong>{r.capacity}</strong> seats</td>
                        <td>
                          <span className="sic-badge" style={{ color: meta.color, background: meta.bg }}>{meta.label}</span>
                        </td>
                        <td>{formatLabel(r.availabilityStatus)}</td>
                        <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {r.lastInspectedAt ? new Date(r.lastInspectedAt).toLocaleDateString() : 'Never'}
                        </td>
                        {canManage && (
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="sic-btn sm"
                                title="Log Inspection"
                                onClick={() => openInspection({ roomId: r.id, buildingId: r.buildingId || '', label: r.roomNumber, condition: r.condition })}
                              >
                                <ClipboardCheck size={13} />
                              </button>
                              <button type="button" className="sic-btn sm" title="Edit" onClick={() => openEditRoom(r)}>
                                <Edit3 size={13} />
                              </button>
                              <button type="button" className="sic-btn sm danger" title="Delete" onClick={() => handleDeleteRoom(r)}>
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

      {/* TAB 3: BUILDINGS */}
      {subTab === 'buildings' && (
        <div className="sic-card">
          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Building Name</th>
                  <th>Category &amp; Zone</th>
                  <th>Floors / Rooms</th>
                  <th>Capacity</th>
                  <th>Condition</th>
                  <th>Availability</th>
                  {canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {buildings.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} className="sic-empty">
                      No buildings added yet. Click &ldquo;Add Building&rdquo; to create your campus infrastructure inventory.
                    </td>
                  </tr>
                ) : (
                  buildings.map((b) => {
                    const meta = getConditionMeta(b.condition);
                    return (
                      <tr key={b.id}>
                        <td><code style={{ fontWeight: 700, color: '#0284c7' }}>{b.code}</code></td>
                        <td>
                          <strong>{b.name}</strong>
                          {b.primaryUse && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{b.primaryUse}</div>}
                        </td>
                        <td>{formatLabel(b.category)} · {formatLabel(b.zone)}</td>
                        <td>{b.floors} floors / <strong>{b.roomCount || 0}</strong> rooms</td>
                        <td>{b.totalCapacity || 0} seats</td>
                        <td><span className="sic-badge" style={{ color: meta.color, background: meta.bg }}>{meta.label}</span></td>
                        <td>{formatLabel(b.availabilityStatus)}</td>
                        {canManage && (
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="sic-btn sm"
                                title="Log Inspection"
                                onClick={() => openInspection({ buildingId: b.id, label: `${b.code} - ${b.name}`, condition: b.condition })}
                              >
                                <ClipboardCheck size={13} />
                              </button>
                              <button type="button" className="sic-btn sm" title="Edit" onClick={() => openEditBuilding(b)}>
                                <Edit3 size={13} />
                              </button>
                              <button type="button" className="sic-btn sm danger" title="Delete" onClick={() => handleDeleteBuilding(b)}>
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

      {/* TAB 4: INSPECTION LOG */}
      {subTab === 'inspections' && (
        <div className="sic-card">
          <div className="sic-table-wrap">
            <table className="sic-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Target</th>
                  <th>Condition Recorded</th>
                  <th>Inspector</th>
                  <th>Summary &amp; Findings</th>
                </tr>
              </thead>
              <tbody>
                {inspections.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="sic-empty">No inspections logged yet. Use the inspection icon on any building or room.</td>
                  </tr>
                ) : (
                  inspections.map((ins) => {
                    const meta = getConditionMeta(ins.condition);
                    return (
                      <tr key={ins.id}>
                        <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                          {new Date(ins.inspectedAt).toLocaleString()}
                        </td>
                        <td>
                          {ins.room ? (
                            <><strong>{ins.room.roomNumber}</strong><div style={{ fontSize: '0.73rem', color: '#64748b' }}>{ins.room.building}</div></>
                          ) : (
                            <><strong>{ins.building?.code}</strong><div style={{ fontSize: '0.73rem', color: '#64748b' }}>{ins.building?.name}</div></>
                          )}
                        </td>
                        <td><span className="sic-badge" style={{ color: meta.color, background: meta.bg }}>{meta.label}</span></td>
                        <td>{ins.inspectorName}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{ins.summary}</div>
                          {ins.findings && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{ins.findings}</div>}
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

      {/* MODAL: ADD / EDIT BUILDING */}
      {buildingModal.open && (
        <div className="sic-modal-backdrop" onClick={() => setBuildingModal({ open: false, editing: null })}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>{buildingModal.editing ? 'Edit Building' : 'Add Campus Building'}</h3>
              <button type="button" className="sic-btn sm" onClick={() => setBuildingModal({ open: false, editing: null })}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveBuilding}>
              <div className="sic-form-grid">
                <div className="sic-field">
                  <label>Building Code *</label>
                  <input className="sic-input" required disabled={!!buildingModal.editing} value={buildingForm.code} onChange={(e) => setBuildingForm({ ...buildingForm, code: e.target.value })} placeholder="BLD-01" />
                </div>
                <div className="sic-field">
                  <label>Category</label>
                  <select className="sic-select" value={buildingForm.category} onChange={(e) => setBuildingForm({ ...buildingForm, category: e.target.value })}>
                    {BUILDING_CATEGORIES.map((c) => <option key={c} value={c}>{formatLabel(c)}</option>)}
                  </select>
                </div>
                <div className="sic-field full">
                  <label>Building Name *</label>
                  <input className="sic-input" required value={buildingForm.name} onChange={(e) => setBuildingForm({ ...buildingForm, name: e.target.value })} placeholder="Main Academic Block" />
                </div>
                <div className="sic-field">
                  <label>Floors</label>
                  <input className="sic-input" type="number" min="1" max="50" value={buildingForm.floors} onChange={(e) => setBuildingForm({ ...buildingForm, floors: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Campus Zone</label>
                  <select className="sic-select" value={buildingForm.zone} onChange={(e) => setBuildingForm({ ...buildingForm, zone: e.target.value })}>
                    {ZONES.map((z) => <option key={z} value={z}>{formatLabel(z)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Condition</label>
                  <select className="sic-select" value={buildingForm.condition} onChange={(e) => setBuildingForm({ ...buildingForm, condition: e.target.value })}>
                    {Object.keys(CONDITION_META).map((c) => <option key={c} value={c}>{CONDITION_META[c].label}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Availability</label>
                  <select className="sic-select" value={buildingForm.availabilityStatus} onChange={(e) => setBuildingForm({ ...buildingForm, availabilityStatus: e.target.value })}>
                    {AVAILABILITY_OPTIONS.map((a) => <option key={a} value={a}>{formatLabel(a)}</option>)}
                  </select>
                </div>
                <div className="sic-field full">
                  <label>Primary Use / Departments</label>
                  <input className="sic-input" value={buildingForm.primaryUse} onChange={(e) => setBuildingForm({ ...buildingForm, primaryUse: e.target.value })} placeholder="Classrooms, Computer Labs, Faculty Rooms" />
                </div>
                <div className="sic-field">
                  <label>Map X (%) [0-90]</label>
                  <input className="sic-input" type="number" min="0" max="90" value={buildingForm.mapX} onChange={(e) => setBuildingForm({ ...buildingForm, mapX: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Map Y (%) [0-90]</label>
                  <input className="sic-input" type="number" min="0" max="90" value={buildingForm.mapY} onChange={(e) => setBuildingForm({ ...buildingForm, mapY: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Map Width (%) [12-45]</label>
                  <input className="sic-input" type="number" min="12" max="45" value={buildingForm.mapWidth} onChange={(e) => setBuildingForm({ ...buildingForm, mapWidth: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Map Height (%) [12-45]</label>
                  <input className="sic-input" type="number" min="12" max="45" value={buildingForm.mapHeight} onChange={(e) => setBuildingForm({ ...buildingForm, mapHeight: e.target.value })} />
                </div>
                <div className="sic-field full">
                  <label>Location / Notes</label>
                  <textarea className="sic-textarea" rows={2} value={buildingForm.notes} onChange={(e) => setBuildingForm({ ...buildingForm, notes: e.target.value })} />
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setBuildingModal({ open: false, editing: null })}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Save Building'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT ROOM / FACILITY */}
      {roomModal.open && (
        <div className="sic-modal-backdrop" onClick={() => setRoomModal({ open: false, editing: null })}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>{roomModal.editing ? 'Edit Facility / Room' : 'Add Facility / Room'}</h3>
              <button type="button" className="sic-btn sm" onClick={() => setRoomModal({ open: false, editing: null })}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveRoom}>
              <div className="sic-form-grid">
                <div className="sic-field">
                  <label>Room / Facility Code *</label>
                  <input className="sic-input" required disabled={!!roomModal.editing} value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} placeholder="CS-101 or SEM-HALL-A" />
                </div>
                <div className="sic-field">
                  <label>Type</label>
                  <select className="sic-select" value={roomForm.roomType} onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value })}>
                    {ROOM_TYPES.map((t) => <option key={t} value={t}>{formatLabel(t)}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Building</label>
                  <select
                    className="sic-select"
                    value={roomForm.buildingId}
                    onChange={(e) => {
                      const b = buildings.find((item) => item.id === e.target.value);
                      setRoomForm({ ...roomForm, buildingId: e.target.value, building: b?.name || roomForm.building });
                    }}
                  >
                    <option value="">-- Select Building --</option>
                    {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Floor</label>
                  <input className="sic-input" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} placeholder="1st Floor" />
                </div>
                <div className="sic-field">
                  <label>Capacity (seats)</label>
                  <input className="sic-input" type="number" min="1" max="5000" value={roomForm.capacity} onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })} />
                </div>
                <div className="sic-field">
                  <label>Department</label>
                  <input className="sic-input" value={roomForm.department} onChange={(e) => setRoomForm({ ...roomForm, department: e.target.value })} placeholder="CSE" />
                </div>
                <div className="sic-field">
                  <label>Condition</label>
                  <select className="sic-select" value={roomForm.condition} onChange={(e) => setRoomForm({ ...roomForm, condition: e.target.value })}>
                    {Object.keys(CONDITION_META).map((c) => <option key={c} value={c}>{CONDITION_META[c].label}</option>)}
                  </select>
                </div>
                <div className="sic-field">
                  <label>Availability</label>
                  <select className="sic-select" value={roomForm.availabilityStatus} onChange={(e) => setRoomForm({ ...roomForm, availabilityStatus: e.target.value })}>
                    {AVAILABILITY_OPTIONS.map((a) => <option key={a} value={a}>{formatLabel(a)}</option>)}
                  </select>
                </div>
                <div className="sic-field full">
                  <label>Equipment / Amenities (comma-separated)</label>
                  <input className="sic-input" value={roomForm.facilitiesText} onChange={(e) => setRoomForm({ ...roomForm, facilitiesText: e.target.value })} placeholder="Projector, Smart Board, AC, 60 Systems" />
                </div>
                <div className="sic-field full">
                  <label>Location Details / Wing</label>
                  <input className="sic-input" value={roomForm.locationDetails} onChange={(e) => setRoomForm({ ...roomForm, locationDetails: e.target.value })} placeholder="East Wing, near Staircase B" />
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setRoomModal({ open: false, editing: null })}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Saving...' : 'Save Facility'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOG INSPECTION */}
      {inspectionModal.open && (
        <div className="sic-modal-backdrop" onClick={() => setInspectionModal({ open: false, buildingId: '', roomId: '', label: '' })}>
          <div className="sic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sic-modal-header">
              <h3 style={{ margin: 0 }}>Log Inspection — {inspectionModal.label}</h3>
              <button type="button" className="sic-btn sm" onClick={() => setInspectionModal({ open: false, buildingId: '', roomId: '', label: '' })}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveInspection}>
              <div className="sic-form-grid">
                <div className="sic-field full">
                  <label>Observed Condition *</label>
                  <select className="sic-select" value={inspectionForm.condition} onChange={(e) => setInspectionForm({ ...inspectionForm, condition: e.target.value })}>
                    {Object.keys(CONDITION_META).map((c) => <option key={c} value={c}>{CONDITION_META[c].label}</option>)}
                  </select>
                </div>
                <div className="sic-field full">
                  <label>Inspection Summary *</label>
                  <input className="sic-input" required value={inspectionForm.summary} onChange={(e) => setInspectionForm({ ...inspectionForm, summary: e.target.value })} placeholder="e.g., Projector mount loose, seating intact" />
                </div>
                <div className="sic-field full">
                  <label>Detailed Findings / Action Needed</label>
                  <textarea className="sic-textarea" rows={3} value={inspectionForm.findings} onChange={(e) => setInspectionForm({ ...inspectionForm, findings: e.target.value })} />
                </div>
              </div>
              <div className="sic-modal-footer">
                <button type="button" className="sic-btn" onClick={() => setInspectionModal({ open: false, buildingId: '', roomId: '', label: '' })}>Cancel</button>
                <button type="submit" className="sic-btn primary" disabled={saving}>{saving ? 'Logging...' : 'Save Inspection'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
