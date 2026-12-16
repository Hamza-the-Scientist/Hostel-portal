import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Application } from './Application';

@Entity('ApplicationStatusHistory')
export class ApplicationStatusHistory {
  @PrimaryGeneratedColumn({ name: 'HistoryId' })
  historyId!: number;

  @Column({ name: 'ApplicationId', type: 'int' })
  applicationId!: number;

  @Column({ name: 'AdminUserId', type: 'int', nullable: true })
  adminUserId!: number | null;

  @Column({ name: 'AdminName', type: 'varchar', length: 150, nullable: true })
  adminName!: string | null;

  @Column({ name: 'OldStatus', type: 'varchar', length: 50, nullable: true })
  oldStatus!: string | null;

  @Column({ name: 'NewStatus', type: 'varchar', length: 50 })
  newStatus!: string;

  @Column({ name: 'Reason', type: 'varchar', length: 1000, nullable: true })
  reason!: string | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @ManyToOne(() => Application, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ApplicationId' })
  application!: Application;
}
