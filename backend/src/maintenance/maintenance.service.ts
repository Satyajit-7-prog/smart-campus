import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateMaintenanceComplaintDto,
  UpdateMaintenanceComplaintDto,
  CreatePreventiveScheduleDto,
  UpdatePreventiveScheduleDto,
  CreateSafetyInspectionDto,
} from './maintenance.dto';

const SLA_HOURS_BY_PRIORITY: Record<string, number> = {
  CRITICAL: 4,
  HIGH: 24,
  NORMAL: 72,
  LOW: 120,
};

const VALID_CATEGORIES = new Set([
  'ELECTRICAL',
  'PLUMBING',
  'HVAC',
  'CIVIL',
  'FURNITURE',
  'AV_IT',
  'CLEANING',
  'SAFETY',
  'GENERAL',
  'OTHER',
]);

const VALID_PRIORITIES = new Set(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']);
const VALID_SEVERITIES = new Set(['MINOR', 'MODERATE', 'MAJOR', 'EMERGENCY']);
const VALID_STATUSES = new Set([
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
  'ESCALATED',
]);

@Injectable()
export class MaintenanceService {
  constructor(private readonly prisma: PrismaService) {}

  private norm(val: string | undefined, allowed: Set<string>, fallback: string): string {
    const up = String(val || '').trim().toUpperCase().replace(/[\s&-]+/g, '_');
    return allowed.has(up) ? up : fallback;
  }

  private async logAudit(actor: any, action: string, target: string, oldValue?: any, newValue?: any) {
    try {
      await this.prisma.auditLog.create({
        data: {
          user: actor?.name || actor?.email || actor?.identifier || 'System',
          role: String(actor?.role || 'UNKNOWN'),
          action,
          target,
          oldValue: oldValue !== undefined ? JSON.stringify(oldValue) : null,
          newValue: newValue !== undefined ? JSON.stringify(newValue) : null,
          changedAt: new Date().toISOString(),
          reason: `${action} on ${target}`,
          status: 'Success',
        },
      });
    } catch {
      // Do not fail core maintenance workflow if audit logging throws
    }
  }

  private async generateTicketNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.maintenanceComplaint.count();
    const seq = String(count + 1).padStart(4, '0');
    const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `CMP-${year}-${seq}-${suffix}`;
  }

  // ---------------- COMPLAINTS & WORK ORDERS ----------------

  async listComplaints(filters: {
    status?: string;
    priority?: string;
    category?: string;
    buildingId?: string;
    roomId?: string;
    search?: string;
    mineOnly?: boolean;
    actorId?: string;
  }) {
    const where: any = {};
    if (filters.status && filters.status !== 'ALL') {
      where.status = filters.status.toUpperCase();
    }
    if (filters.priority && filters.priority !== 'ALL') {
      where.priority = filters.priority.toUpperCase();
    }
    if (filters.category && filters.category !== 'ALL') {
      where.category = filters.category.toUpperCase();
    }
    if (filters.buildingId && filters.buildingId !== 'ALL') {
      where.buildingId = filters.buildingId;
    }
    if (filters.roomId && filters.roomId !== 'ALL') {
      where.roomId = filters.roomId;
    }
    if (filters.mineOnly && filters.actorId) {
      where.reportedById = filters.actorId;
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { locationText: { contains: q, mode: 'insensitive' } },
        { assignedTeam: { contains: q, mode: 'insensitive' } },
        { assignedToName: { contains: q, mode: 'insensitive' } },
        { reportedByName: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.maintenanceComplaint.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        building: { select: { id: true, code: true, name: true, zone: true } },
        room: { select: { id: true, roomNumber: true, floor: true, roomType: true } },
        history: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
  }

  async getComplaint(id: string) {
    const item = await this.prisma.maintenanceComplaint.findFirst({
      where: { OR: [{ id }, { ticketNumber: id }] },
      include: {
        building: { select: { id: true, code: true, name: true, zone: true } },
        room: { select: { id: true, roomNumber: true, floor: true, roomType: true } },
        history: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!item) {
      throw new NotFoundException(`Maintenance ticket "${id}" not found.`);
    }
    return item;
  }

  async createComplaint(dto: CreateMaintenanceComplaintDto, actor: any) {
    const category = this.norm(dto.category, VALID_CATEGORIES, 'OTHER');
    const priority = this.norm(dto.priority, VALID_PRIORITIES, 'NORMAL');
    const severity = this.norm(dto.severity, VALID_SEVERITIES, 'MODERATE');

    let buildingId: string | null = null;
    let roomId: string | null = null;
    let locationText = dto.locationText?.trim() || '';

    if (dto.buildingId) {
      const b = await this.prisma.building.findUnique({ where: { id: dto.buildingId } });
      if (!b) throw new NotFoundException(`Building "${dto.buildingId}" not found.`);
      buildingId = b.id;
      if (!locationText) locationText = `${b.code} - ${b.name}`;
    }

    if (dto.roomId) {
      const r = await this.prisma.room.findUnique({ where: { id: dto.roomId } });
      if (!r) throw new NotFoundException(`Room "${dto.roomId}" not found.`);
      roomId = r.id;
      if (!buildingId && r.buildingId) buildingId = r.buildingId;
      if (!locationText) locationText = `${r.building} · ${r.roomNumber}`;
    }

    const now = new Date();
    const slaHours = SLA_HOURS_BY_PRIORITY[priority] ?? 72;
    const slaDueAt = new Date(now.getTime() + slaHours * 3600 * 1000);
    const initialStatus = dto.assignedTeam || dto.assignedToName || dto.assignedToId ? 'ASSIGNED' : 'OPEN';
    const ticketNumber = await this.generateTicketNumber();

    const created = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.maintenanceComplaint.create({
        data: {
          ticketNumber,
          title: dto.title.trim(),
          description: dto.description.trim(),
          category,
          priority,
          severity,
          status: initialStatus,
          locationText: locationText || 'General Campus',
          buildingId,
          roomId,
          photoUrl: dto.photoUrl || null,
          reportedById: actor?.id || null,
          reportedByName: actor?.name || actor?.email || 'Campus User',
          reportedByRole: String(actor?.role || 'STUDENT'),
          assignedTeam: dto.assignedTeam?.trim() || null,
          assignedToId: dto.assignedToId || null,
          assignedToName: dto.assignedToName?.trim() || null,
          targetDate: dto.targetDate ? new Date(dto.targetDate) : slaDueAt,
          slaDueAt,
        },
        include: {
          building: { select: { id: true, code: true, name: true, zone: true } },
          room: { select: { id: true, roomNumber: true, floor: true, roomType: true } },
        },
      });

      await tx.maintenanceStatusHistory.create({
        data: {
          complaintId: rec.id,
          fromStatus: null,
          toStatus: initialStatus,
          note: initialStatus === 'ASSIGNED'
            ? `Created and assigned to ${dto.assignedToName || dto.assignedTeam}`
            : 'Ticket submitted for review and assignment.',
          actorId: actor?.id || null,
          actorName: actor?.name || actor?.email || 'Campus User',
          actorRole: String(actor?.role || 'STUDENT'),
        },
      });

      return rec;
    });

    await this.logAudit(actor, 'CREATE_MAINTENANCE_COMPLAINT', created.ticketNumber, null, {
      title: created.title,
      category: created.category,
      priority: created.priority,
      status: created.status,
    });

    return created;
  }

  async updateComplaint(id: string, dto: UpdateMaintenanceComplaintDto, actor: any) {
    const existing = await this.prisma.maintenanceComplaint.findFirst({
      where: { OR: [{ id }, { ticketNumber: id }] },
    });
    if (!existing) {
      throw new NotFoundException(`Maintenance ticket "${id}" not found.`);
    }

    const nextStatus = dto.status ? this.norm(dto.status, VALID_STATUSES, existing.status) : existing.status;
    const isNowResolved = ['RESOLVED', 'CLOSED'].includes(nextStatus) && !existing.resolvedAt;
    const now = new Date();
    const resolutionMinutes = isNowResolved
      ? Math.max(1, Math.round((now.getTime() - existing.createdAt.getTime()) / 60000))
      : existing.resolutionMinutes;

    const updated = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.maintenanceComplaint.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          ...(dto.priority ? { priority: this.norm(dto.priority, VALID_PRIORITIES, existing.priority) } : {}),
          ...(dto.severity ? { severity: this.norm(dto.severity, VALID_SEVERITIES, existing.severity) } : {}),
          ...(dto.category ? { category: this.norm(dto.category, VALID_CATEGORIES, existing.category) } : {}),
          ...(dto.assignedTeam !== undefined ? { assignedTeam: dto.assignedTeam?.trim() || null } : {}),
          ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId || null } : {}),
          ...(dto.assignedToName !== undefined ? { assignedToName: dto.assignedToName?.trim() || null } : {}),
          ...(dto.targetDate ? { targetDate: new Date(dto.targetDate) } : {}),
          ...(dto.resolutionNotes !== undefined ? { resolutionNotes: dto.resolutionNotes?.trim() || null } : {}),
          ...(isNowResolved ? { resolvedAt: now, resolutionMinutes } : {}),
        },
        include: {
          building: { select: { id: true, code: true, name: true, zone: true } },
          room: { select: { id: true, roomNumber: true, floor: true, roomType: true } },
          history: { orderBy: { createdAt: 'desc' }, take: 20 },
        },
      });

      const historyNote =
        dto.note?.trim() ||
        dto.resolutionNotes?.trim() ||
        (nextStatus !== existing.status
          ? `Status changed from ${existing.status} to ${nextStatus}`
          : dto.assignedToName || dto.assignedTeam
            ? `Assigned to ${dto.assignedToName || dto.assignedTeam}`
            : 'Ticket updated.');

      await tx.maintenanceStatusHistory.create({
        data: {
          complaintId: existing.id,
          fromStatus: existing.status,
          toStatus: nextStatus,
          note: historyNote,
          actorId: actor?.id || null,
          actorName: actor?.name || actor?.email || 'Maintenance Staff',
          actorRole: String(actor?.role || 'STAFF'),
        },
      });

      return rec;
    });

    await this.logAudit(
      actor,
      'UPDATE_MAINTENANCE_COMPLAINT',
      updated.ticketNumber,
      { status: existing.status, assignedTeam: existing.assignedTeam },
      { status: updated.status, assignedTeam: updated.assignedTeam, resolutionMinutes: updated.resolutionMinutes },
    );

    return updated;
  }

  // ---------------- ANALYTICS & RECURRING HOTSPOTS ----------------

  async getAnalytics() {
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 86400 * 1000);

    const [all, preventiveAll, safetyAll] = await Promise.all([
      this.prisma.maintenanceComplaint.findMany({
        include: {
          building: { select: { id: true, code: true, name: true } },
          room: { select: { id: true, roomNumber: true } },
        },
      }),
      this.prisma.preventiveMaintenanceSchedule.findMany(),
      this.prisma.safetyInspection.findMany(),
    ]);

    const byStatus: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    let overdueCount = 0;
    let resolvedMinutesTotal = 0;
    let resolvedWithDuration = 0;

    // Group recurring issues (building/location + category over last 90 days)
    const hotspotMap = new Map<string, {
      location: string;
      buildingCode: string;
      category: string;
      count: number;
      openCount: number;
      lastReportedAt: Date;
    }>();

    for (const c of all) {
      byStatus[c.status] = (byStatus[c.status] || 0) + 1;
      byCategory[c.category] = (byCategory[c.category] || 0) + 1;
      byPriority[c.priority] = (byPriority[c.priority] || 0) + 1;

      const isClosed = ['RESOLVED', 'CLOSED'].includes(c.status);
      if (!isClosed && c.slaDueAt && new Date(c.slaDueAt) < now) {
        overdueCount += 1;
      }
      if (c.resolutionMinutes && c.resolutionMinutes > 0) {
        resolvedMinutesTotal += c.resolutionMinutes;
        resolvedWithDuration += 1;
      }

      if (c.createdAt >= ninetyDaysAgo) {
        const loc = c.room?.roomNumber
          ? `${c.building?.code || ''} ${c.room.roomNumber}`.trim()
          : c.building?.name || c.locationText || 'General Campus';
        const key = `${loc}||${c.category}`;
        const prev = hotspotMap.get(key);
        if (prev) {
          prev.count += 1;
          if (!isClosed) prev.openCount += 1;
          if (c.createdAt > prev.lastReportedAt) prev.lastReportedAt = c.createdAt;
        } else {
          hotspotMap.set(key, {
            location: loc,
            buildingCode: c.building?.code || 'CAMPUS',
            category: c.category,
            count: 1,
            openCount: isClosed ? 0 : 1,
            lastReportedAt: c.createdAt,
          });
        }
      }
    }

    const recurringHotspots = Array.from(hotspotMap.values())
      .filter((h) => h.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    const openTotal =
      (byStatus.OPEN || 0) +
      (byStatus.ASSIGNED || 0) +
      (byStatus.IN_PROGRESS || 0) +
      (byStatus.ON_HOLD || 0) +
      (byStatus.ESCALATED || 0);

    const avgResolutionHours =
      resolvedWithDuration > 0
        ? Number((resolvedMinutesTotal / resolvedWithDuration / 60).toFixed(1))
        : 0;

    return {
      totals: {
        totalTickets: all.length,
        openTickets: openTotal,
        inProgress: byStatus.IN_PROGRESS || 0,
        resolvedTickets: (byStatus.RESOLVED || 0) + (byStatus.CLOSED || 0),
        overdueSla: overdueCount,
        avgResolutionHours,
        recurringHotspotsCount: recurringHotspots.length,
        preventiveSchedules: preventiveAll.length,
        safetyCertificates: safetyAll.length,
      },
      byStatus,
      byCategory,
      byPriority,
      recurringHotspots,
    };
  }

  // ---------------- PREVENTIVE MAINTENANCE ----------------

  async listPreventiveSchedules() {
    return this.prisma.preventiveMaintenanceSchedule.findMany({
      orderBy: { nextDueDate: 'asc' },
      include: {
        building: { select: { id: true, code: true, name: true } },
        room: { select: { id: true, roomNumber: true } },
      },
    });
  }

  async createPreventiveSchedule(dto: CreatePreventiveScheduleDto, actor: any) {
    const rec = await this.prisma.preventiveMaintenanceSchedule.create({
      data: {
        asset: dto.asset.trim(),
        facility: dto.facility.trim(),
        buildingId: dto.buildingId || null,
        roomId: dto.roomId || null,
        category: (dto.category || 'GENERAL').toUpperCase(),
        frequency: (dto.frequency || 'MONTHLY').toUpperCase(),
        assignedTeam: dto.assignedTeam.trim(),
        nextDueDate: new Date(dto.nextDueDate),
        status: 'SCHEDULED',
        notes: dto.notes?.trim() || null,
      },
    });
    await this.logAudit(actor, 'CREATE_PREVENTIVE_SCHEDULE', rec.asset, null, {
      facility: rec.facility,
      nextDueDate: dto.nextDueDate,
    });
    return rec;
  }

  async updatePreventiveSchedule(id: string, dto: UpdatePreventiveScheduleDto, actor: any) {
    const existing = await this.prisma.preventiveMaintenanceSchedule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Preventive schedule "${id}" not found.`);
    const updated = await this.prisma.preventiveMaintenanceSchedule.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status.toUpperCase() } : {}),
        ...(dto.assignedTeam ? { assignedTeam: dto.assignedTeam.trim() } : {}),
        ...(dto.lastServiceDate ? { lastServiceDate: new Date(dto.lastServiceDate) } : {}),
        ...(dto.nextDueDate ? { nextDueDate: new Date(dto.nextDueDate) } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });
    await this.logAudit(actor, 'UPDATE_PREVENTIVE_SCHEDULE', updated.asset, { status: existing.status }, { status: updated.status });
    return updated;
  }

  async deletePreventiveSchedule(id: string, actor: any) {
    const existing = await this.prisma.preventiveMaintenanceSchedule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Preventive schedule "${id}" not found.`);
    await this.prisma.preventiveMaintenanceSchedule.delete({ where: { id } });
    await this.logAudit(actor, 'DELETE_PREVENTIVE_SCHEDULE', existing.asset, null, null);
    return { deleted: true, id };
  }

  // ---------------- SAFETY INSPECTIONS / NOC ----------------

  async listSafetyInspections() {
    return this.prisma.safetyInspection.findMany({
      orderBy: { expiryDate: 'asc' },
      include: { building: { select: { id: true, code: true, name: true } } },
    });
  }

  async createSafetyInspection(dto: CreateSafetyInspectionDto, actor: any) {
    const cert = dto.certificateNo.trim().toUpperCase();
    const dup = await this.prisma.safetyInspection.findUnique({ where: { certificateNo: cert } });
    if (dup) throw new ConflictException(`Certificate "${cert}" already exists.`);

    const rec = await this.prisma.safetyInspection.create({
      data: {
        title: dto.title.trim(),
        authority: dto.authority.trim(),
        certificateNo: cert,
        facility: dto.facility.trim(),
        buildingId: dto.buildingId || null,
        issueDate: new Date(dto.issueDate),
        expiryDate: new Date(dto.expiryDate),
        status: (dto.status || 'VALID').toUpperCase(),
        notes: dto.notes?.trim() || null,
      },
    });
    await this.logAudit(actor, 'CREATE_SAFETY_INSPECTION', rec.certificateNo, null, { title: rec.title, authority: rec.authority });
    return rec;
  }

  async deleteSafetyInspection(id: string, actor: any) {
    const existing = await this.prisma.safetyInspection.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Safety inspection "${id}" not found.`);
    await this.prisma.safetyInspection.delete({ where: { id } });
    await this.logAudit(actor, 'DELETE_SAFETY_INSPECTION', existing.certificateNo, null, null);
    return { deleted: true, id };
  }
}
