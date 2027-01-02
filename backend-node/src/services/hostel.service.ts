import { AppDataSource } from '../config/database';
import { Hostel } from '../entities/Hostel';
import { Room } from '../entities/Room';
import { AdminSettings } from '../entities/AdminSettings';

export function isAllocationAccepting(settings: AdminSettings | null | undefined, now = new Date()): boolean {
  if (!settings || !settings.allocationOpen) return false;
  if (settings.allocationDeadline && now >= new Date(settings.allocationDeadline)) return false;
  return true;
}

export class HostelService {
  private hostelRepo = AppDataSource.getRepository(Hostel);
  private roomRepo = AppDataSource.getRepository(Room);
  private settingsRepo = AppDataSource.getRepository(AdminSettings);

  /**
   * Compute total rooms and total usable bed capacity per hostel from Rooms & Beds.
   */
  private async getTotalCapacityByHostel(hostelId?: number) {
    const qb = this.roomRepo
      .createQueryBuilder('room')
      .leftJoin('room.floor', 'floor')
      .leftJoin('floor.block', 'block')
      .leftJoin('room.beds', 'bed', 'bed.isDeleted = :bedDeleted', { bedDeleted: false })
      .select('block.hostelId', 'hostelId')
      .addSelect('COUNT(DISTINCT room.roomId)', 'totalRooms')
      .addSelect(
        'COUNT(DISTINCT CASE WHEN bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)',
        'usableBeds'
      )
      .where('room.isDeleted = :roomDeleted', { roomDeleted: false })
      .groupBy('block.hostelId');

    if (hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId });
    }

    const raw = await qb.getRawMany();
    const map = new Map<number, { totalRooms: number; totalCapacity: number }>();
    for (const r of raw) {
      const hId = Number(r.hostelId);
      map.set(hId, {
        totalRooms: Number(r.totalRooms) || 0,
        totalCapacity: Number(r.usableBeds) || 0,
      });
    }
    return map;
  }

  async getPublicHostels() {
    const [hostels, capMap] = await Promise.all([
      this.hostelRepo.find({
        where: { isActive: true, isDeleted: false },
        relations: ['images', 'amenities'],
        order: { name: 'ASC' },
      }),
      this.getTotalCapacityByHostel(),
    ]);

    return hostels.map((h) => {
      const sortedImgs = h.images
        ? [...h.images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId)
        : [];
      let mainImg = sortedImgs.find((i) => i.isPrimary)?.imageUrl || sortedImgs[0]?.imageUrl;
      if (!mainImg) {
        mainImg = h.gender === 'Female' ? '/images/hostel-1.svg' : '/images/hostel-2.svg';
      }

      const cap = capMap.get(h.hostelId) || { totalRooms: 0, totalCapacity: 0 };

      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        location: h.address || 'Main Campus, Jamshoro',
        mainImageUrl: mainImg,
        totalRooms: cap.totalRooms,
        totalCapacity: cap.totalCapacity,
        keyAmenities: h.amenities ? h.amenities.map((a) => a.amenityName).slice(0, 5) : [],
      };
    });
  }

  async getPublicHostelById(id: number) {
    const hostel = await this.hostelRepo.findOne({
      where: { hostelId: id, isActive: true, isDeleted: false },
      relations: ['images', 'amenities', 'eligibilityRules'],
    });

    if (!hostel) {
      throw { status: 404, message: 'Hostel not found.' };
    }

    const [capMap, settings] = await Promise.all([
      this.getTotalCapacityByHostel(id),
      this.settingsRepo.findOne({ where: {} }),
    ]);

    const cap = capMap.get(hostel.hostelId) || { totalRooms: 0, totalCapacity: 0 };

    const images = hostel.images
      ? [...hostel.images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId).map((i) => i.imageUrl)
      : [];
    if (images.length === 0) {
      images.push(hostel.gender === 'Female' ? '/images/hostel-3.svg' : '/images/hostel-4.svg');
    }

    const eligibilityList = hostel.eligibilityRules
      ? hostel.eligibilityRules.map((e) => `${e.mode} ${e.ruleType}: ${e.values ? e.values.join(', ') : ''}`)
      : [];
    if (eligibilityList.length === 0 && hostel.eligibilityRequirement) {
      eligibilityList.push(hostel.eligibilityRequirement);
    }

    return {
      hostelId: hostel.hostelId,
      name: hostel.name,
      gender: hostel.gender,
      location: hostel.address || 'Main Campus, Jamshoro',
      description: hostel.description || '',
      totalRooms: cap.totalRooms,
      totalCapacity: cap.totalCapacity,
      isAllocationOpen: isAllocationAccepting(settings),
      images,
      amenities: hostel.amenities ? hostel.amenities.map((a) => a.amenityName) : [],
      eligibilitySummary: eligibilityList,
    };
  }
}
