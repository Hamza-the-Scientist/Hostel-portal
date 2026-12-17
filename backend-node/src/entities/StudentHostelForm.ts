import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Student } from './Student';

export type ApplicantType = 'Fresh' | 'ReAllotment';
export type HostelFormStatus = 'Draft' | 'Submitted';

@Entity('student_hostel_forms')
export class StudentHostelForm {
  @PrimaryGeneratedColumn({ name: 'FormId' })
  formId!: number;

  @Column({ name: 'StudentId', type: 'int', unique: true })
  studentId!: number;

  @Column({ name: 'ApplicantType', type: 'varchar', length: 20, default: 'Fresh' })
  applicantType!: ApplicantType;

  @Column({ name: 'FatherName', type: 'varchar', length: 150, nullable: true })
  fatherName!: string | null;

  @Column({ name: 'Surname', type: 'varchar', length: 100, nullable: true })
  surname!: string | null;

  @Column({ name: 'PassportNo', type: 'varchar', length: 50, nullable: true })
  passportNo!: string | null;

  @Column({ name: 'VisaValidUpto', type: 'date', nullable: true })
  visaValidUpto!: string | null;

  @Column({ name: 'DateOfBirth', type: 'date', nullable: true })
  dateOfBirth!: string | null;

  @Column({ name: 'Religion', type: 'varchar', length: 60, nullable: true })
  religion!: string | null;

  @Column({ name: 'Nationality', type: 'varchar', length: 60, nullable: true })
  nationality!: string | null;

  @Column({ name: 'CandidateContactNo', type: 'varchar', length: 20, nullable: true })
  candidateContactNo!: string | null;

  @Column({ name: 'GuardianName', type: 'varchar', length: 150, nullable: true })
  guardianName!: string | null;

  @Column({ name: 'GuardianProfession', type: 'varchar', length: 150, nullable: true })
  guardianProfession!: string | null;

  @Column({ name: 'GuardianNicNo', type: 'varchar', length: 20, nullable: true })
  guardianNicNo!: string | null;

  @Column({ name: 'PermanentAddress', type: 'text', nullable: true })
  permanentAddress!: string | null;

  @Column({ name: 'PostalAddress', type: 'text', nullable: true })
  postalAddress!: string | null;

  @Column({ name: 'HomeTelephoneNo', type: 'varchar', length: 20, nullable: true })
  homeTelephoneNo!: string | null;

  @Column({ name: 'GuardianMobileNo', type: 'varchar', length: 20, nullable: true })
  guardianMobileNo!: string | null;

  @Column({ name: 'DeclarationAccepted', type: 'boolean', default: false })
  declarationAccepted!: boolean;

  @Column({ name: 'DeclarationAcceptedAt', type: 'datetime', nullable: true })
  declarationAcceptedAt!: Date | null;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'Draft' })
  status!: HostelFormStatus;

  @Column({ name: 'SubmittedAt', type: 'datetime', nullable: true })
  submittedAt!: Date | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;

  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'StudentId' })
  student!: Student;
}
