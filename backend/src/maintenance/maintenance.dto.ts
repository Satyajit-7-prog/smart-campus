import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

export class CreateMaintenanceComplaintDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  severity?: string;

  @IsOptional()
  @IsString()
  locationText?: string;

  @IsOptional()
  @IsString()
  buildingId?: string;

  @IsOptional()
  @IsString()
  roomId?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  assignedTeam?: string;

  @IsOptional()
  @IsString()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  assignedToName?: string;

  @IsOptional()
  @IsString()
  targetDate?: string;
}

export class UpdateMaintenanceComplaintDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  severity?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  assignedTeam?: string;

  @IsOptional()
  @IsString()
  assignedToId?: string;

  @IsOptional()
  @IsString()
  assignedToName?: string;

  @IsOptional()
  @IsString()
  targetDate?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  resolutionNotes?: string;
}

export class CreatePreventiveScheduleDto {
  @IsString()
  @IsNotEmpty()
  asset!: string;

  @IsString()
  @IsNotEmpty()
  facility!: string;

  @IsOptional()
  @IsString()
  buildingId?: string;

  @IsOptional()
  @IsString()
  roomId?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  frequency?: string;

  @IsString()
  @IsNotEmpty()
  assignedTeam!: string;

  @IsString()
  @IsNotEmpty()
  nextDueDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdatePreventiveScheduleDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  assignedTeam?: string;

  @IsOptional()
  @IsString()
  lastServiceDate?: string;

  @IsOptional()
  @IsString()
  nextDueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateSafetyInspectionDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  authority!: string;

  @IsString()
  @IsNotEmpty()
  certificateNo!: string;

  @IsString()
  @IsNotEmpty()
  facility!: string;

  @IsOptional()
  @IsString()
  buildingId?: string;

  @IsString()
  @IsNotEmpty()
  issueDate!: string;

  @IsString()
  @IsNotEmpty()
  expiryDate!: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
