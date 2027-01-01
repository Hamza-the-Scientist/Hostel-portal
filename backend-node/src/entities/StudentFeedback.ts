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
import { Hostel } from './Hostel';

export type FeedbackType = 'Hostel' | 'Portal';
export type FeedbackStatus = 'New' | 'Read' | 'Archived';

@Entity('student_feedback')
export class StudentFeedback {
  @PrimaryGeneratedColumn({ name: 'FeedbackId' })
  feedbackId!: number;

  @Column({ name: 'StudentId', type: 'int' })
  studentId!: number;

  @Column({ name: 'Type', type: 'varchar', length: 20, default: 'Portal' })
  type!: FeedbackType;

  @Column({ name: 'HostelId', type: 'int', nullable: true })
  hostelId!: number | null;

  @Column({ name: 'Rating', type: 'int', nullable: true })
  rating!: number | null;

  @Column({ name: 'Message', type: 'text' })
  message!: string;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'New' })
  status!: FeedbackStatus;

  @Column({ name: 'ReadAt', type: 'datetime', nullable: true })
  readAt!: Date | null;

  @Column({ name: 'ArchivedAt', type: 'datetime', nullable: true })
  archivedAt!: Date | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;

  @ManyToOne(() => Student)
  @JoinColumn({ name: 'StudentId' })
  student!: Student;

  @ManyToOne(() => Hostel, { nullable: true })
  @JoinColumn({ name: 'HostelId' })
  hostel!: Hostel | null;
}
