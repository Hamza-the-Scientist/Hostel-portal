import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('Complaints')
export class Complaint {
  @PrimaryGeneratedColumn({ name: 'ComplaintId' })
  complaintId!: number;

  @Column({ name: 'ResidentId', type: 'int' })
  residentId!: number;

  @Column({ name: 'Category', type: 'varchar', length: 20 })
  category!: string;

  @Column({ name: 'Description', type: 'varchar', length: 2000 })
  description!: string;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'Submitted' })
  status!: string;

  @Column({ name: 'AdminNote', type: 'text', nullable: true })
  adminNote!: string | null;

  @Column({ name: 'StatusHistory', type: 'json', nullable: true })
  statusHistory!: Array<{ from: string | null; to: string; note: string | null; by: string; at: string }> | null;

  @Column({ name: 'AttachmentStoredName', type: 'varchar', length: 255, nullable: true })
  attachmentStoredName!: string | null;

  @Column({ name: 'AttachmentOriginalName', type: 'varchar', length: 255, nullable: true })
  attachmentOriginalName!: string | null;

  @Column({ name: 'AttachmentMimeType', type: 'varchar', length: 100, nullable: true })
  attachmentMimeType!: string | null;

  @Column({ name: 'IsDeleted', type: 'boolean', default: false })
  isDeleted!: boolean;

  @Column({ name: 'DeletedAt', type: 'datetime', nullable: true })
  deletedAt!: Date | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
