import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { StudentsModule } from './students/students.module';
import { AcademicsModule } from './academics/academics.module';
import { HostelModule } from './hostel/hostel.module';
import { CmsModule } from './cms/cms.module';
import { AdminModule } from './admin/admin.module';
import { ChatbotModule } from './chatbot/chatbot.module';
import { EnterpriseModule } from './enterprise/enterprise.module';
import { FacultyModule } from './faculty/faculty.module';
import { HodModule } from './hod/hod.module';
import { ReportsModule } from './reports/reports.module';
import { ComplaintsModule } from './complaints/complaints.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ManagementModule } from './management/management.module';
import { PrincipalModule } from './principal/principal.module';
import { TimetablesModule } from './timetables/timetables.module';
import { DocumentWorkflowModule } from './document-workflow/document-workflow.module';
import { CalendarNotesModule } from './calendar-notes/calendar-notes.module';
import { LaboratoryModule } from './laboratory/laboratory.module';
import { FacilitiesModule } from './facilities/facilities.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { AppController } from './app.controller';

import * as path from 'path';

/**
 * APNA NEXUS — Smart Campus Management & Intelligent Operations Platform (PS-01)
 *
 * Non-PS-01 modules unplugged from active API registration without modifying database schema/tables:
 * Admission, Marks, Fees, Canteen, Exams, Internship, Bonafide, Transport, ClassNotes, Security.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), 'backend', '.env'),
        path.resolve(__dirname, '..', '.env'),
        path.resolve(__dirname, '..', '..', '.env'),
      ],
    }),
    PrismaModule,
    AuthModule,
    StudentsModule,
    AcademicsModule,
    HostelModule,
    CmsModule,
    AdminModule,
    ChatbotModule,
    EnterpriseModule,
    FacultyModule,
    HodModule,
    ReportsModule,
    ComplaintsModule,
    NotificationsModule,
    ManagementModule,
    PrincipalModule,
    TimetablesModule,
    DocumentWorkflowModule,
    CalendarNotesModule,
    LaboratoryModule,
    FacilitiesModule,
    MaintenanceModule,
  ],
  controllers: [AppController],
})
export class AppModule { }
