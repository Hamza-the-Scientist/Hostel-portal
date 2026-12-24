import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('published_merit_lists')
export class PublishedMeritList {
  @PrimaryGeneratedColumn({ name: 'PublishId' })
  publishId!: number;

  @Column({ name: 'RoundId', type: 'int' })
  roundId!: number;

  @Column({ name: 'Version', type: 'int', default: 1 })
  version!: number;

  @Column({ name: 'IsActive', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'MaskCnic', type: 'boolean', default: true })
  maskCnic!: boolean;

  @Column({ name: 'PublishedAt', type: 'datetime' })
  publishedAt!: Date;

  @Column({ name: 'PublishedBy', type: 'int', nullable: true })
  publishedBy!: number | null;

  @Column({ name: 'NeedsRepublish', type: 'boolean', default: false })
  needsRepublish!: boolean;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
