import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { StudentsModule } from './students/students.module';
import { MarksModule } from './marks/marks.module';
import { AcademicsModule } from './academics/academics.module';
import { FeesModule } from './fees/fees.module';
import { HostelModule } from './hostel/hostel.module';
import { CanteenModule } from './canteen/canteen.module';
import { CmsModule } from './cms/cms.module';
import { AdminModule } from './admin/admin.module';
import { ChatbotModule } from './chatbot/chatbot.module';
import { EnterpriseModule } from './enterprise/enterprise.module';
import { ExamsModule } from './exams/exams.module';
import { FacultyModule } from './faculty/faculty.module';
import { HodModule } from './hod/hod.module';
import { ReportsModule } from './reports/reports.module';
import { AdmissionModule } from './admission/admission.module';
import { ComplaintsModule } from './complaints/complaints.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ManagementModule } from './management/management.module';
import { PrincipalModule } from './principal/principal.module';
import { TimetablesModule } from './timetables/timetables.module';
import { InternshipModule } from './internship/internship.module';
import { BonafideModule } from './bonafide/bonafide.module';
import { DocumentWorkflowModule } from './document-workflow/document-workflow.module';
import { CalendarNotesModule } from './calendar-notes/calendar-notes.module';
import { TransportModule } from './transport/transport.module';
import { ClassNotesModule } from './class-notes/class-notes.module';
import { SecurityModule } from './security/security.module';
import { LaboratoryModule } from './laboratory/laboratory.module';
import { FacilitiesModule } from './facilities/facilities.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { AppController } from './app.controller';

import * as path from 'path';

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
    AdmissionModule,
    StudentsModule,
    MarksModule,
    AcademicsModule,
    FeesModule,
    HostelModule,
    CanteenModule,
    CmsModule,
    AdminModule,
    ChatbotModule,
    EnterpriseModule,
    ExamsModule,
    FacultyModule,
    HodModule,
    ReportsModule,
    ComplaintsModule,
    NotificationsModule,
    ManagementModule,
    PrincipalModule,
    TimetablesModule,
    InternshipModule,
    BonafideModule,
    DocumentWorkflowModule,
    CalendarNotesModule,
    TransportModule,
    ClassNotesModule,
    SecurityModule,
    LaboratoryModule,
    FacilitiesModule,
    MaintenanceModule,
  ],
  controllers: [AppController],
})
export class AppModule { }
