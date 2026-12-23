import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MaintenanceService } from './maintenance.service';
import {
  CreateMaintenanceComplaintDto,
  UpdateMaintenanceComplaintDto,
  CreatePreventiveScheduleDto,
  UpdatePreventiveScheduleDto,
  CreateSafetyInspectionDto,
} from './maintenance.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { normalizeRole } from '../rbac/rbac';

const MANAGE_ROLES = new Set([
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

@ApiTags('Maintenance & Infrastructure Complaints')
@Controller('maintenance')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MaintenanceController {
  constructor(private readonly maintenanceService: MaintenanceService) {}

  private isManager(user: any) {
    return MANAGE_ROLES.has(normalizeRole(user?.role || ''));
  }

  private assertManager(user: any) {
    if (!this.isManager(user)) {
      throw new ForbiddenException('Access denied. Only authorized maintenance or admin staff can perform this action.');
    }
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Live complaint/work-order KPIs, MTTR & recurring issue hotspots' })
  async getAnalytics() {
    const data = await this.maintenanceService.getAnalytics();
    return { success: true, data };
  }

  @Get('complaints')
  @ApiOperation({ summary: 'List infrastructure complaints and maintenance work orders' })
  async listComplaints(
    @CurrentUser() user: any,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('buildingId') buildingId?: string,
    @Query('roomId') roomId?: string,
    @Query('search') search?: string,
    @Query('mine') mine?: string,
  ) {
    // Non-managers automatically only see their own submitted complaints
    const mineOnly = mine === 'true' || !this.isManager(user);
    const data = await this.maintenanceService.listComplaints({
      status,
      priority,
      category,
      buildingId,
      roomId,
      search,
      mineOnly,
      actorId: user?.id,
    });
    return { success: true, count: data.length, data };
  }

  @Get('complaints/:id')
  @ApiOperation({ summary: 'Get single maintenance ticket with full status history' })
  async getComplaint(@Param('id') id: string, @CurrentUser() user: any) {
    const data = await this.maintenanceService.getComplaint(id);
    if (!this.isManager(user) && data.reportedById !== user?.id) {
      throw new ForbiddenException('You can only view complaints you reported.');
    }
    return { success: true, data };
  }

  @Post('complaints')
  @ApiOperation({ summary: 'Submit an infrastructure complaint or maintenance work order' })
  async createComplaint(@Body() dto: CreateMaintenanceComplaintDto, @CurrentUser() user: any) {
    const data = await this.maintenanceService.createComplaint(dto, user);
    return { success: true, message: `Ticket ${data.ticketNumber} created.`, data };
  }

  @Patch('complaints/:id')
  @ApiOperation({ summary: 'Assign team/technician, update status, or resolve a ticket' })
  async updateComplaint(
    @Param('id') id: string,
    @Body() dto: UpdateMaintenanceComplaintDto,
    @CurrentUser() user: any,
  ) {
    this.assertManager(user);
    const data = await this.maintenanceService.updateComplaint(id, dto, user);
    return { success: true, message: `Ticket ${data.ticketNumber} updated.`, data };
  }

  // ---------------- PREVENTIVE MAINTENANCE ----------------

  @Get('preventive')
  @ApiOperation({ summary: 'List preventive maintenance schedules' })
  async listPreventive() {
    const data = await this.maintenanceService.listPreventiveSchedules();
    return { success: true, count: data.length, data };
  }

  @Post('preventive')
  @ApiOperation({ summary: 'Create a preventive maintenance schedule' })
  async createPreventive(@Body() dto: CreatePreventiveScheduleDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.maintenanceService.createPreventiveSchedule(dto, user);
    return { success: true, message: 'Preventive maintenance schedule created.', data };
  }

  @Patch('preventive/:id')
  @ApiOperation({ summary: 'Update a preventive maintenance schedule' })
  async updatePreventive(
    @Param('id') id: string,
    @Body() dto: UpdatePreventiveScheduleDto,
    @CurrentUser() user: any,
  ) {
    this.assertManager(user);
    const data = await this.maintenanceService.updatePreventiveSchedule(id, dto, user);
    return { success: true, message: 'Preventive schedule updated.', data };
  }

  @Delete('preventive/:id')
  @ApiOperation({ summary: 'Delete a preventive maintenance schedule' })
  async deletePreventive(@Param('id') id: string, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.maintenanceService.deletePreventiveSchedule(id, user);
    return { success: true, message: 'Preventive schedule deleted.', data };
  }

  // ---------------- SAFETY INSPECTIONS / NOC ----------------

  @Get('safety')
  @ApiOperation({ summary: 'List safety inspections and statutory NOCs' })
  async listSafety() {
    const data = await this.maintenanceService.listSafetyInspections();
    return { success: true, count: data.length, data };
  }

  @Post('safety')
  @ApiOperation({ summary: 'Record a safety inspection or statutory NOC' })
  async createSafety(@Body() dto: CreateSafetyInspectionDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.maintenanceService.createSafetyInspection(dto, user);
    return { success: true, message: 'Safety inspection certificate saved.', data };
  }

  @Delete('safety/:id')
  @ApiOperation({ summary: 'Delete a safety inspection record' })
  async deleteSafety(@Param('id') id: string, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.maintenanceService.deleteSafetyInspection(id, user);
    return { success: true, message: 'Safety inspection deleted.', data };
  }
}
