import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('hostel_district_quotas')
export class HostelDistrictQuota {
  @PrimaryGeneratedColumn({ name: 'QuotaId' })
  quotaId!: number;

  @Column({ name: 'HostelId', type: 'int' })
  hostelId!: number;

  @Column({ name: 'AcademicYear', type: 'varchar', length: 20, default: '2025-2026' })
  academicYear!: string;

  @Column({ name: 'RoundNumber', type: 'int', default: 1 })
  roundNumber!: number;

  @Column({ name: 'DistrictId', type: 'int', nullable: true })
  districtId!: number | null;

  @Column({ name: 'District', type: 'varchar', length: 100 })
  district!: string;

  @Column({ name: 'ApplicantCount', type: 'int', default: 0 })
  applicantCount!: number;

  @Column({ name: 'SharePercent', type: 'decimal', precision: 6, scale: 2, default: 0 })
  sharePercent!: number;

  @Column({ name: 'RawSeats', type: 'decimal', precision: 8, scale: 2, default: 0 })
  rawSeats!: number;

  @Column({ name: 'RoundedSeats', type: 'int', default: 0 })
  roundedSeats!: number;

  @Column({ name: 'Adjustment', type: 'int', default: 0 })
  adjustment!: number;

  @Column({ name: 'Seats', type: 'int', default: 0 })
  seats!: number;

  @Column({ name: 'SeatsAllocated', type: 'int', default: 0 })
  seatsAllocated!: number;

  @Column({ name: 'DistributedAt', type: 'datetime', nullable: true })
  distributedAt!: Date | null;

  @Column({ name: 'DistributedBy', type: 'int', nullable: true })
  distributedBy!: number | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
