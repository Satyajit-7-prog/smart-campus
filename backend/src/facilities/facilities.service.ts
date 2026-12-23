import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBuildingDto,
  UpdateBuildingDto,
  CreateFacilityRoomDto,
  UpdateFacilityRoomDto,
  CreateFacilityInspectionDto,
} from './facilities.dto';
import { ComplaintStatus, RoomType } from '@prisma/client';

const ALLOWED_CONDITIONS = new Set([
  'EXCELLENT',
  'GOOD',
  'NEEDS_REPAIR',
  'UNDER_MAINTENANCE',
  'CRITICAL',
]);

const ALLOWED_AVAILABILITY = new Set([
  'AVAILABLE',
  'PARTIALLY_OCCUPIED',
  'OCCUPIED',
  'MAINTENANCE',
  'CLOSED',
]);

@Injectable()
export class FacilitiesService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeCondition(val?: string) {
    if (!val) return 'GOOD';
    const upper = val.trim().toUpperCase().replace(/\s+/g, '_');
    return ALLOWED_CONDITIONS.has(upper) ? upper : 'GOOD';
  }

  private normalizeAvailability(val?: string) {
    if (!val) return 'AVAILABLE';
    const upper = val.trim().toUpperCase().replace(/\s+/g, '_');
    return ALLOWED_AVAILABILITY.has(upper) ? upper : 'AVAILABLE';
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
      // Never fail primary facility operation because of audit logging
    }
  }

  async getSummary() {
    const [
      buildings,
      rooms,
      totalLaboratories,
      totalLabEquipment,
      totalHostels,
      totalHostelRooms,
      openStudentComplaints,
      openHostelComplaints,
      openLabComplaints,
      recentInspections,
    ] = await Promise.all([
      this.prisma.building.findMany({
        orderBy: { code: 'asc' },
        include: {
          _count: { select: { rooms: true, inspections: true } },
          rooms: {
            select: {
              id: true,
              capacity: true,
              roomType: true,
              condition: true,
              availabilityStatus: true,
            },
          },
        },
      }),
      this.prisma.room.findMany({
        select: {
          id: true,
          roomType: true,
          condition: true,
          availabilityStatus: true,
          capacity: true,
          buildingId: true,
        },
      }),
      this.prisma.laboratory.count().catch(() => 0),
      this.prisma.labEquipment.count().catch(() => 0),
      this.prisma.hostel.count().catch(() => 0),
      this.prisma.hostelRoom.count().catch(() => 0),
      this.prisma.studentComplaint
        .count({ where: { status: { not: ComplaintStatus.RESOLVED } } })
        .catch(() => 0),
      this.prisma.hostelComplaint
        .count({ where: { NOT: { status: { in: ['Resolved', 'RESOLVED', 'Closed', 'CLOSED'] } } } })
        .catch(() => 0),
      this.prisma.labComplaintWorkOrder
        .count({ where: { NOT: { status: { in: ['RESOLVED', 'CLOSED', 'Resolved', 'Closed'] } } } })
        .catch(() => 0),
      this.prisma.facilityInspection.findMany({
        take: 10,
        orderBy: { inspectedAt: 'desc' },
        include: {
          building: { select: { id: true, code: true, name: true } },
          room: { select: { id: true, roomNumber: true, building: true } },
        },
      }),
    ]);

    const conditionBreakdown: Record<string, number> = {
      EXCELLENT: 0,
      GOOD: 0,
      NEEDS_REPAIR: 0,
      UNDER_MAINTENANCE: 0,
      CRITICAL: 0,
    };
    const typeBreakdown: Record<string, number> = {};
    const availabilityBreakdown: Record<string, number> = {};
    let totalCapacity = 0;

    for (const r of rooms) {
      const cond = this.normalizeCondition(r.condition);
      conditionBreakdown[cond] = (conditionBreakdown[cond] || 0) + 1;
      typeBreakdown[r.roomType] = (typeBreakdown[r.roomType] || 0) + 1;
      const avail = this.normalizeAvailability(r.availabilityStatus);
      availabilityBreakdown[avail] = (availabilityBreakdown[avail] || 0) + 1;
      totalCapacity += r.capacity || 0;
    }

    const totalOpenIssues = openStudentComplaints + openHostelComplaints + openLabComplaints;
    const attentionRequiredCount =
      (conditionBreakdown.NEEDS_REPAIR || 0) +
      (conditionBreakdown.UNDER_MAINTENANCE || 0) +
      (conditionBreakdown.CRITICAL || 0);

    const mappedBuildings = buildings.map((b) => {
      const roomCount = b._count.rooms;
      const capacity = b.rooms.reduce((sum, r) => sum + (r.capacity || 0), 0);
      const needsAttention = b.rooms.filter((r) =>
        ['NEEDS_REPAIR', 'UNDER_MAINTENANCE', 'CRITICAL'].includes(this.normalizeCondition(r.condition)),
      ).length;
      return {
        id: b.id,
        code: b.code,
        name: b.name,
        category: b.category,
        floors: b.floors,
        primaryUse: b.primaryUse,
        location: b.location,
        zone: b.zone,
        mapX: b.mapX,
        mapY: b.mapY,
        mapWidth: b.mapWidth,
        mapHeight: b.mapHeight,
        condition: b.condition,
        availabilityStatus: b.availabilityStatus,
        lastInspectedAt: b.lastInspectedAt,
        notes: b.notes,
        roomCount,
        inspectionCount: b._count.inspections,
        totalCapacity: capacity,
        needsAttentionRooms: needsAttention,
      };
    });

    return {
      totals: {
        buildings: buildings.length,
        rooms: rooms.length,
        totalCapacity,
        attentionRequired: attentionRequiredCount,
        openIssues: totalOpenIssues,
        openIssuesBreakdown: {
          academic: openStudentComplaints,
          hostel: openHostelComplaints,
          laboratory: openLabComplaints,
        },
        laboratories: totalLaboratories,
        labEquipment: totalLabEquipment,
        hostels: totalHostels,
        hostelRooms: totalHostelRooms,
      },
      conditionBreakdown,
      typeBreakdown,
      availabilityBreakdown,
      buildings: mappedBuildings,
      recentInspections,
    };
  }

  // ---------------- BUILDINGS ----------------

  async listBuildings(filters?: { category?: string; zone?: string; condition?: string; search?: string }) {
    const where: any = {};
    if (filters?.category && filters.category !== 'ALL') {
      where.category = filters.category.toUpperCase();
    }
    if (filters?.zone && filters.zone !== 'ALL') {
      where.zone = filters.zone.toUpperCase();
    }
    if (filters?.condition && filters.condition !== 'ALL') {
      where.condition = filters.condition.toUpperCase();
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { primaryUse: { contains: q, mode: 'insensitive' } },
        { location: { contains: q, mode: 'insensitive' } },
      ];
    }

    const buildings = await this.prisma.building.findMany({
      where,
      orderBy: { code: 'asc' },
      include: {
        _count: { select: { rooms: true, inspections: true } },
        rooms: { select: { capacity: true, condition: true } },
      },
    });

    return buildings.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      category: b.category,
      floors: b.floors,
      primaryUse: b.primaryUse,
      location: b.location,
      zone: b.zone,
      mapX: b.mapX,
      mapY: b.mapY,
      mapWidth: b.mapWidth,
      mapHeight: b.mapHeight,
      condition: b.condition,
      availabilityStatus: b.availabilityStatus,
      lastInspectedAt: b.lastInspectedAt,
      notes: b.notes,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
      roomCount: b._count.rooms,
      inspectionCount: b._count.inspections,
      totalCapacity: b.rooms.reduce((sum, r) => sum + (r.capacity || 0), 0),
      needsAttentionRooms: b.rooms.filter((r) =>
        ['NEEDS_REPAIR', 'UNDER_MAINTENANCE', 'CRITICAL'].includes(this.normalizeCondition(r.condition)),
      ).length,
    }));
  }

  async getBuilding(id: string) {
    const building = await this.prisma.building.findUnique({
      where: { id },
      include: {
        rooms: { orderBy: { roomNumber: 'asc' } },
        inspections: { orderBy: { inspectedAt: 'desc' }, take: 20 },
      },
    });
    if (!building) {
      throw new NotFoundException(`Building with ID "${id}" not found.`);
    }
    return building;
  }

  async createBuilding(dto: CreateBuildingDto, actor: any) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.building.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException(`Building code "${code}" already exists.`);
    }

    const building = await this.prisma.building.create({
      data: {
        code,
        name: dto.name.trim(),
        category: (dto.category || 'ACADEMIC').toUpperCase(),
        floors: dto.floors ?? 1,
        primaryUse: dto.primaryUse?.trim() || null,
        location: dto.location?.trim() || null,
        zone: (dto.zone || 'CENTRAL').toUpperCase(),
        mapX: dto.mapX ?? 10,
        mapY: dto.mapY ?? 10,
        mapWidth: dto.mapWidth ?? 18,
        mapHeight: dto.mapHeight ?? 18,
        condition: this.normalizeCondition(dto.condition),
        availabilityStatus: this.normalizeAvailability(dto.availabilityStatus),
        notes: dto.notes?.trim() || null,
      },
    });

    await this.logAudit(actor, 'CREATE_BUILDING', `Building:${building.code}`, null, {
      code: building.code,
      name: building.name,
      category: building.category,
    });
    return building;
  }

  async updateBuilding(id: string, dto: UpdateBuildingDto, actor: any) {
    const existing = await this.prisma.building.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Building with ID "${id}" not found.`);
    }

    const updated = await this.prisma.building.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category.toUpperCase() } : {}),
        ...(dto.floors !== undefined ? { floors: dto.floors } : {}),
        ...(dto.primaryUse !== undefined ? { primaryUse: dto.primaryUse?.trim() || null } : {}),
        ...(dto.location !== undefined ? { location: dto.location?.trim() || null } : {}),
        ...(dto.zone !== undefined ? { zone: dto.zone.toUpperCase() } : {}),
        ...(dto.mapX !== undefined ? { mapX: dto.mapX } : {}),
        ...(dto.mapY !== undefined ? { mapY: dto.mapY } : {}),
        ...(dto.mapWidth !== undefined ? { mapWidth: dto.mapWidth } : {}),
        ...(dto.mapHeight !== undefined ? { mapHeight: dto.mapHeight } : {}),
        ...(dto.condition !== undefined ? { condition: this.normalizeCondition(dto.condition) } : {}),
        ...(dto.availabilityStatus !== undefined
          ? { availabilityStatus: this.normalizeAvailability(dto.availabilityStatus) }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });

    await this.logAudit(actor, 'UPDATE_BUILDING', `Building:${updated.code}`, {
      name: existing.name,
      condition: existing.condition,
      availabilityStatus: existing.availabilityStatus,
    }, {
      name: updated.name,
      condition: updated.condition,
      availabilityStatus: updated.availabilityStatus,
    });
    return updated;
  }

  async deleteBuilding(id: string, actor: any) {
    const existing = await this.prisma.building.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Building with ID "${id}" not found.`);
    }
    await this.prisma.building.delete({ where: { id } });
    await this.logAudit(actor, 'DELETE_BUILDING', `Building:${existing.code}`, { name: existing.name }, null);
    return { deleted: true, id, code: existing.code };
  }

  // ---------------- ROOMS / FACILITIES ----------------

  async listRooms(filters?: {
    buildingId?: string;
    roomType?: string;
    condition?: string;
    availabilityStatus?: string;
    department?: string;
    search?: string;
  }) {
    const where: any = {};
    if (filters?.buildingId && filters.buildingId !== 'ALL') {
      where.buildingId = filters.buildingId;
    }
    if (filters?.roomType && filters.roomType !== 'ALL') {
      if (Object.values(RoomType).includes(filters.roomType as RoomType)) {
        where.roomType = filters.roomType as RoomType;
      }
    }
    if (filters?.condition && filters.condition !== 'ALL') {
      where.condition = filters.condition.toUpperCase();
    }
    if (filters?.availabilityStatus && filters.availabilityStatus !== 'ALL') {
      where.availabilityStatus = filters.availabilityStatus.toUpperCase();
    }
    if (filters?.department && filters.department !== 'ALL') {
      where.department = { equals: filters.department, mode: 'insensitive' };
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { roomNumber: { contains: q, mode: 'insensitive' } },
        { building: { contains: q, mode: 'insensitive' } },
        { floor: { contains: q, mode: 'insensitive' } },
        { department: { contains: q, mode: 'insensitive' } },
        { locationDetails: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.room.findMany({
      where,
      orderBy: [{ building: 'asc' }, { roomNumber: 'asc' }],
      include: {
        buildingRef: { select: { id: true, code: true, name: true, zone: true, category: true } },
        _count: { select: { inspections: true, timetableEntries: true } },
      },
    });
  }

  async createRoom(dto: CreateFacilityRoomDto, actor: any) {
    const roomNumber = dto.roomNumber.trim().toUpperCase();
    const existing = await this.prisma.room.findUnique({ where: { roomNumber } });
    if (existing) {
      throw new ConflictException(`Facility / Room "${roomNumber}" already exists.`);
    }

    let buildingName = dto.building?.trim() || 'Main Academic Block';
    let validBuildingId: string | null = null;
    if (dto.buildingId) {
      const b = await this.prisma.building.findUnique({ where: { id: dto.buildingId } });
      if (!b) {
        throw new NotFoundException(`Building with ID "${dto.buildingId}" not found.`);
      }
      validBuildingId = b.id;
      buildingName = b.name;
    }

    const roomType = dto.roomType || RoomType.CLASSROOM;
    const labTypes: RoomType[] = [
      RoomType.COMPUTER_LAB,
      RoomType.HARDWARE_LAB,
      RoomType.ELECTRONICS_LAB,
      RoomType.WORKSHOP,
    ];
    const isLab = dto.isLab ?? labTypes.includes(roomType);

    const room = await this.prisma.room.create({
      data: {
        roomNumber,
        building: buildingName,
        buildingId: validBuildingId,
        floor: dto.floor?.trim() || '1st Floor',
        roomType,
        capacity: dto.capacity ?? 60,
        department: dto.department?.trim() || 'GENERAL',
        isLab,
        facilities: dto.facilities || [],
        status: dto.status || 'Active',
        condition: this.normalizeCondition(dto.condition),
        availabilityStatus: this.normalizeAvailability(dto.availabilityStatus),
        locationDetails: dto.locationDetails?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
      include: {
        buildingRef: { select: { id: true, code: true, name: true, zone: true, category: true } },
      },
    });

    await this.logAudit(actor, 'CREATE_FACILITY_ROOM', `Room:${room.roomNumber}`, null, {
      roomNumber: room.roomNumber,
      building: room.building,
      roomType: room.roomType,
      capacity: room.capacity,
    });
    return room;
  }

  async updateRoom(id: string, dto: UpdateFacilityRoomDto, actor: any) {
    const existing = await this.prisma.room.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Facility / Room with ID "${id}" not found.`);
    }

    let buildingUpdate: { buildingId?: string | null; building?: string } = {};
    if (dto.buildingId !== undefined) {
      if (dto.buildingId) {
        const b = await this.prisma.building.findUnique({ where: { id: dto.buildingId } });
        if (!b) {
          throw new NotFoundException(`Building with ID "${dto.buildingId}" not found.`);
        }
        buildingUpdate = { buildingId: b.id, building: b.name };
      } else {
        buildingUpdate = { buildingId: null };
      }
    } else if (dto.building !== undefined) {
      buildingUpdate = { building: dto.building.trim() };
    }

    const updated = await this.prisma.room.update({
      where: { id },
      data: {
        ...buildingUpdate,
        ...(dto.floor !== undefined ? { floor: dto.floor.trim() } : {}),
        ...(dto.roomType !== undefined ? { roomType: dto.roomType } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.department !== undefined ? { department: dto.department.trim() } : {}),
        ...(dto.isLab !== undefined ? { isLab: dto.isLab } : {}),
        ...(dto.facilities !== undefined ? { facilities: dto.facilities } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.condition !== undefined ? { condition: this.normalizeCondition(dto.condition) } : {}),
        ...(dto.availabilityStatus !== undefined
          ? { availabilityStatus: this.normalizeAvailability(dto.availabilityStatus) }
          : {}),
        ...(dto.locationDetails !== undefined ? { locationDetails: dto.locationDetails?.trim() || null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
      include: {
        buildingRef: { select: { id: true, code: true, name: true, zone: true, category: true } },
      },
    });

    await this.logAudit(
      actor,
      'UPDATE_FACILITY_ROOM',
      `Room:${updated.roomNumber}`,
      { condition: existing.condition, availabilityStatus: existing.availabilityStatus },
      { condition: updated.condition, availabilityStatus: updated.availabilityStatus },
    );
    return updated;
  }

  async deleteRoom(id: string, actor: any) {
    const existing = await this.prisma.room.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Facility / Room with ID "${id}" not found.`);
    }
    await this.prisma.room.delete({ where: { id } });
    await this.logAudit(actor, 'DELETE_FACILITY_ROOM', `Room:${existing.roomNumber}`, { building: existing.building }, null);
    return { deleted: true, id, roomNumber: existing.roomNumber };
  }

  // ---------------- INSPECTIONS ----------------

  async listInspections(filters?: { buildingId?: string; roomId?: string }) {
    const where: any = {};
    if (filters?.buildingId) where.buildingId = filters.buildingId;
    if (filters?.roomId) where.roomId = filters.roomId;

    return this.prisma.facilityInspection.findMany({
      where,
      orderBy: { inspectedAt: 'desc' },
      take: 100,
      include: {
        building: { select: { id: true, code: true, name: true } },
        room: { select: { id: true, roomNumber: true, building: true, floor: true } },
      },
    });
  }

  async createInspection(dto: CreateFacilityInspectionDto, actor: any) {
    if (!dto.buildingId && !dto.roomId) {
      throw new BadRequestException('Either buildingId or roomId must be specified for an inspection.');
    }

    const condition = this.normalizeCondition(dto.condition);
    let targetBuildingId = dto.buildingId || null;

    if (dto.roomId) {
      const room = await this.prisma.room.findUnique({ where: { id: dto.roomId } });
      if (!room) throw new NotFoundException(`Room with ID "${dto.roomId}" not found.`);
      if (!targetBuildingId && room.buildingId) targetBuildingId = room.buildingId;
    }

    if (targetBuildingId) {
      const b = await this.prisma.building.findUnique({ where: { id: targetBuildingId } });
      if (!b) throw new NotFoundException(`Building with ID "${targetBuildingId}" not found.`);
    }

    const now = new Date();
    const inspection = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.facilityInspection.create({
        data: {
          buildingId: targetBuildingId,
          roomId: dto.roomId || null,
          inspectorName: actor?.name || actor?.email || 'Inspector',
          inspectorId: actor?.id || null,
          condition,
          summary: dto.summary.trim(),
          findings: dto.findings?.trim() || null,
          inspectedAt: now,
        },
        include: {
          building: { select: { id: true, code: true, name: true } },
          room: { select: { id: true, roomNumber: true, building: true } },
        },
      });

      if (dto.roomId) {
        await tx.room.update({
          where: { id: dto.roomId },
          data: { condition, lastInspectedAt: now },
        });
      } else if (targetBuildingId) {
        await tx.building.update({
          where: { id: targetBuildingId },
          data: { condition, lastInspectedAt: now },
        });
      }

      return rec;
    });

    await this.logAudit(
      actor,
      'LOG_FACILITY_INSPECTION',
      dto.roomId ? `Room:${inspection.room?.roomNumber}` : `Building:${inspection.building?.code}`,
      null,
      { condition, summary: dto.summary },
    );
    return inspection;
  }
}
