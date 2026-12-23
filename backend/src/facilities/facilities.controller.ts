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
import { FacilitiesService } from './facilities.service';
import {
  CreateBuildingDto,
  UpdateBuildingDto,
  CreateFacilityRoomDto,
  UpdateFacilityRoomDto,
  CreateFacilityInspectionDto,
} from './facilities.dto';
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

@ApiTags('Smart Infrastructure & Facilities')
@Controller('facilities')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class FacilitiesController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  private assertManager(user: any) {
    const role = normalizeRole(user?.role || '');
    if (!MANAGE_ROLES.has(role)) {
      throw new ForbiddenException(
        'Access denied. Only authorized infrastructure/admin personnel can modify campus facilities.',
      );
    }
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get live campus infrastructure KPIs, condition breakdown & interactive map data' })
  async getSummary() {
    const data = await this.facilitiesService.getSummary();
    return { success: true, data };
  }

  // ---------------- BUILDINGS ----------------

  @Get('buildings')
  @ApiOperation({ summary: 'List campus buildings with room counts and map coordinates' })
  async listBuildings(
    @Query('category') category?: string,
    @Query('zone') zone?: string,
    @Query('condition') condition?: string,
    @Query('search') search?: string,
  ) {
    const data = await this.facilitiesService.listBuildings({ category, zone, condition, search });
    return { success: true, count: data.length, data };
  }

  @Get('buildings/:id')
  @ApiOperation({ summary: 'Get building details including its rooms and inspection history' })
  async getBuilding(@Param('id') id: string) {
    const data = await this.facilitiesService.getBuilding(id);
    return { success: true, data };
  }

  @Post('buildings')
  @ApiOperation({ summary: 'Register a new campus building' })
  async createBuilding(@Body() dto: CreateBuildingDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.createBuilding(dto, user);
    return { success: true, message: `Building "${data.name}" registered.`, data };
  }

  @Patch('buildings/:id')
  @ApiOperation({ summary: 'Update building details, condition, availability or map placement' })
  async updateBuilding(@Param('id') id: string, @Body() dto: UpdateBuildingDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.updateBuilding(id, dto, user);
    return { success: true, message: `Building "${data.name}" updated.`, data };
  }

  @Delete('buildings/:id')
  @ApiOperation({ summary: 'Delete a campus building' })
  async deleteBuilding(@Param('id') id: string, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.deleteBuilding(id, user);
    return { success: true, message: `Building deleted.`, data };
  }

  // ---------------- ROOMS / FACILITIES ----------------

  @Get('rooms')
  @ApiOperation({ summary: 'List & search campus rooms/facilities (classrooms, labs, halls, hostels, etc.)' })
  async listRooms(
    @Query('buildingId') buildingId?: string,
    @Query('roomType') roomType?: string,
    @Query('condition') condition?: string,
    @Query('availabilityStatus') availabilityStatus?: string,
    @Query('department') department?: string,
    @Query('search') search?: string,
  ) {
    const data = await this.facilitiesService.listRooms({
      buildingId,
      roomType,
      condition,
      availabilityStatus,
      department,
      search,
    });
    return { success: true, count: data.length, data };
  }

  @Post('rooms')
  @ApiOperation({ summary: 'Add a new classroom, lab, seminar hall, library, or other facility' })
  async createRoom(@Body() dto: CreateFacilityRoomDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.createRoom(dto, user);
    return { success: true, message: `Facility "${data.roomNumber}" added.`, data };
  }

  @Patch('rooms/:id')
  @ApiOperation({ summary: 'Update facility room details, condition or availability' })
  async updateRoom(@Param('id') id: string, @Body() dto: UpdateFacilityRoomDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.updateRoom(id, dto, user);
    return { success: true, message: `Facility "${data.roomNumber}" updated.`, data };
  }

  @Delete('rooms/:id')
  @ApiOperation({ summary: 'Delete a facility room' })
  async deleteRoom(@Param('id') id: string, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.deleteRoom(id, user);
    return { success: true, message: `Facility deleted.`, data };
  }

  // ---------------- INSPECTIONS ----------------

  @Get('inspections')
  @ApiOperation({ summary: 'Get facility inspection logs' })
  async listInspections(@Query('buildingId') buildingId?: string, @Query('roomId') roomId?: string) {
    const data = await this.facilitiesService.listInspections({ buildingId, roomId });
    return { success: true, count: data.length, data };
  }

  @Post('inspections')
  @ApiOperation({ summary: 'Record a facility inspection and update condition & lastInspectedAt' })
  async createInspection(@Body() dto: CreateFacilityInspectionDto, @CurrentUser() user: any) {
    this.assertManager(user);
    const data = await this.facilitiesService.createInspection(dto, user);
    return { success: true, message: 'Inspection logged and facility condition updated.', data };
  }
}
