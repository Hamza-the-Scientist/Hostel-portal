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

  @Column({ name: 'District', type: 'varchar', length: 100 })
  district!: string;

  @Column({ name: 'Seats', type: 'int', default: 0 })
  seats!: number;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
