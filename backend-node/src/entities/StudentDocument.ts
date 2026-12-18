import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Student } from './Student';

export type StudentDocumentType =
  | 'Photo'
  | 'CnicFront'
  | 'CnicBack'
  | 'AdmissionChallan'
  | 'StudentIdCard';

@Entity('student_documents')
@Unique('UQ_student_documents_student_type', ['studentId', 'type'])
export class StudentDocument {
  @PrimaryGeneratedColumn({ name: 'DocumentId' })
  documentId!: number;

  @Column({ name: 'StudentId', type: 'int' })
  studentId!: number;

  @Column({ name: 'Type', type: 'varchar', length: 30 })
  type!: StudentDocumentType;

  @Column({ name: 'OriginalName', type: 'varchar', length: 255 })
  originalName!: string;

  @Column({ name: 'StoredName', type: 'varchar', length: 255 })
  storedName!: string;

  @Column({ name: 'MimeType', type: 'varchar', length: 100 })
  mimeType!: string;

  @Column({ name: 'SizeBytes', type: 'int' })
  sizeBytes!: number;

  @Column({ name: 'HasThumbnail', type: 'boolean', default: false })
  hasThumbnail!: boolean;

  @Column({ name: 'ReviewStatus', type: 'varchar', length: 20, default: 'Pending' })
  reviewStatus!: 'Pending' | 'Accepted' | 'Rejected';

  @Column({ name: 'ReviewNote', type: 'varchar', length: 1000, nullable: true })
  reviewNote!: string | null;

  @Column({ name: 'ReviewedBy', type: 'int', nullable: true })
  reviewedBy!: number | null;

  @Column({ name: 'ReviewedAt', type: 'datetime', nullable: true })
  reviewedAt!: Date | null;

  @CreateDateColumn({ name: 'UploadedAt' })
  uploadedAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;

  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'StudentId' })
  student!: Student;
}
