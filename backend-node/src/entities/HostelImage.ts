import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn
} from 'typeorm';
import { Hostel } from './Hostel';

@Entity('HostelImages')
export class HostelImage {
  @PrimaryGeneratedColumn({ name: 'ImageId' })
  imageId!: number;

  @Column({ name: 'HostelId', type: 'int' })
  hostelId!: number;

  @Column({ name: 'ImageUrl', type: 'varchar', length: 500 })
  imageUrl!: string;

  @Column({ name: 'IsPrimary', type: 'boolean', default: false })
  isPrimary!: boolean;

  @Column({ name: 'SortOrder', type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ name: 'StoredName', type: 'varchar', length: 255, nullable: true })
  storedName!: string | null;

  @Column({ name: 'ThumbName', type: 'varchar', length: 255, nullable: true })
  thumbName!: string | null;

  @Column({ name: 'MimeType', type: 'varchar', length: 64, nullable: true })
  mimeType!: string | null;

  @Column({ name: 'SizeBytes', type: 'int', nullable: true })
  sizeBytes!: number | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;

  @ManyToOne(() => Hostel, (h) => h.images, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'HostelId' })
  hostel!: Hostel;
}
