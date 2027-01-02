import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { AppDataSource } from '../config/database';
import { Hostel } from '../entities/Hostel';
import { HostelImage } from '../entities/HostelImage';
import { AuditLog } from '../entities/AuditLog';

export const HOSTEL_UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads', 'hostel-images');

export function validateImageMagicBytes(buf: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

function unlinkSafe(filePath: string) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failure
  }
}

export class HostelImageService {
  static getHostelDir(hostelId: number): string {
    return path.join(HOSTEL_UPLOADS_ROOT, String(hostelId));
  }

  static async listImages(hostelId: number) {
    const rows = await AppDataSource.getRepository(HostelImage).find({
      where: { hostelId },
      order: { sortOrder: 'ASC', imageId: 'ASC' },
    });
    return rows.map((r) => ({
      imageId: r.imageId,
      imageUrl: r.imageUrl,
      thumbUrl: r.thumbName
        ? `/api/public/hostel-images/${hostelId}/${r.thumbName}`
        : r.imageUrl,
      isPrimary: Boolean(r.isPrimary),
      sortOrder: r.sortOrder ?? 0,
    }));
  }

  static async uploadImages(
    hostelId: number,
    files: Express.Multer.File[],
    actor: { userId: number; ipAddress?: string | null }
  ) {
    if (!files || files.length === 0) {
      throw { status: 400, code: 'NO_FILES', message: 'Please select at least one image file to upload.' };
    }
    if (files.length > 10) {
      throw { status: 400, code: 'TOO_MANY_FILES', message: 'Maximum 10 images can be uploaded at a time.' };
    }

    const hostel = await AppDataSource.getRepository(Hostel).findOne({
      where: { hostelId, isDeleted: false },
    });
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found.' };
    }

    // Validate magic bytes on every file before writing anything
    for (const f of files) {
      const detected = validateImageMagicBytes(f.buffer);
      if (!detected) {
        throw {
          status: 400,
          code: 'INVALID_IMAGE_TYPE',
          message: `File "${f.originalname}" is not a valid JPG, PNG, or WebP image.`,
        };
      }
    }

    const dir = this.getHostelDir(hostelId);
    fs.mkdirSync(dir, { recursive: true });

    const writtenPaths: string[] = [];
    try {
      const prepared: Array<{
        storedName: string;
        thumbName: string;
        sizeBytes: number;
        imageUrl: string;
      }> = [];

      const version = Date.now();
      for (const f of files) {
        const id = crypto.randomUUID();
        const storedName = `${id}.webp`;
        const thumbName = `${id}-thumb.webp`;
        const fullPath = path.join(dir, storedName);
        const thumbPath = path.join(dir, thumbName);

        const mainBuf = await sharp(f.buffer)
          .rotate()
          .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();

        const thumbBuf = await sharp(f.buffer)
          .rotate()
          .resize(480, 480, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 78 })
          .toBuffer();

        fs.writeFileSync(fullPath, mainBuf);
        writtenPaths.push(fullPath);
        fs.writeFileSync(thumbPath, thumbBuf);
        writtenPaths.push(thumbPath);

        prepared.push({
          storedName,
          thumbName,
          sizeBytes: mainBuf.length,
          imageUrl: `/api/public/hostel-images/${hostelId}/${storedName}?v=${version}`,
        });
      }

      await AppDataSource.transaction(async (manager) => {
        const imgRepo = manager.getRepository(HostelImage);
        const auditRepo = manager.getRepository(AuditLog);
        const existing = await imgRepo.find({
          where: { hostelId },
          order: { sortOrder: 'ASC', imageId: 'ASC' },
        });
        let nextOrder = existing.length > 0 ? Math.max(...existing.map((e) => e.sortOrder || 0)) + 1 : 0;
        const hasPrimary = existing.some((e) => e.isPrimary);

        for (let i = 0; i < prepared.length; i++) {
          const item = prepared[i];
          await imgRepo.save(
            imgRepo.create({
              hostelId,
              imageUrl: item.imageUrl,
              isPrimary: !hasPrimary && i === 0,
              sortOrder: nextOrder++,
              storedName: item.storedName,
              thumbName: item.thumbName,
              mimeType: 'image/webp',
              sizeBytes: item.sizeBytes,
            })
          );
        }

        await auditRepo.save(
          auditRepo.create({
            tableName: 'HostelImages',
            recordId: String(hostelId),
            action: 'CREATE',
            newValues: { action: 'UPLOAD_HOSTEL_IMAGES', hostelId, count: prepared.length },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );
      });

      return this.listImages(hostelId);
    } catch (err) {
      for (const p of writtenPaths) unlinkSafe(p);
      throw err;
    }
  }

  static async deleteImage(
    hostelId: number,
    imageId: number,
    actor: { userId: number; ipAddress?: string | null }
  ) {
    const imgRepo = AppDataSource.getRepository(HostelImage);
    const img = await imgRepo.findOne({ where: { imageId, hostelId } });
    if (!img) {
      throw { status: 404, message: 'Hostel image not found.' };
    }

    const storedName = img.storedName;
    const thumbName = img.thumbName;
    const wasPrimary = img.isPrimary;

    await AppDataSource.transaction(async (manager) => {
      const txImgRepo = manager.getRepository(HostelImage);
      const auditRepo = manager.getRepository(AuditLog);
      await txImgRepo.delete({ imageId, hostelId });

      if (wasPrimary) {
        const next = await txImgRepo.findOne({
          where: { hostelId },
          order: { sortOrder: 'ASC', imageId: 'ASC' },
        });
        if (next) {
          next.isPrimary = true;
          await txImgRepo.save(next);
        }
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'HostelImages',
          recordId: String(imageId),
          action: 'DELETE',
          oldValues: { hostelId, imageId, imageUrl: img.imageUrl },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    const dir = this.getHostelDir(hostelId);
    if (storedName) unlinkSafe(path.join(dir, storedName));
    if (thumbName) unlinkSafe(path.join(dir, thumbName));

    return this.listImages(hostelId);
  }

  static async reorderImages(
    hostelId: number,
    imageIds: number[],
    actor: { userId: number; ipAddress?: string | null }
  ) {
    if (!Array.isArray(imageIds) || imageIds.length === 0) {
      throw { status: 400, message: 'imageIds array is required.' };
    }

    await AppDataSource.transaction(async (manager) => {
      const imgRepo = manager.getRepository(HostelImage);
      const auditRepo = manager.getRepository(AuditLog);
      const existing = await imgRepo.find({ where: { hostelId } });
      const byId = new Map(existing.map((e) => [e.imageId, e]));

      let order = 0;
      for (const id of imageIds) {
        const row = byId.get(Number(id));
        if (!row) continue;
        row.sortOrder = order;
        row.isPrimary = order === 0;
        await imgRepo.save(row);
        order++;
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'HostelImages',
          recordId: String(hostelId),
          action: 'UPDATE',
          newValues: { action: 'REORDER_HOSTEL_IMAGES', imageIds },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return this.listImages(hostelId);
  }
}
