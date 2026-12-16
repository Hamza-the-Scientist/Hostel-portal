import { AppDataSource } from '../config/database';
import { Hostel } from '../entities/Hostel';
import { Room } from '../entities/Room';
import { AdminSettings } from '../entities/AdminSettings';

export class HostelService {
  private hostelRepo = AppDataSource.getRepository(Hostel);
  private roomRepo = AppDataSource.getRepository(Room);
  private settingsRepo = AppDataSource.getRepository(AdminSettings);

  /**
   * Compute live bed capacity, occupied beds, and available beds per hostel
   * from Rooms, Beds, and active Allocations using LEFT JOINs.
   */
  private async getLiveOccupancyByHostel(hostelId?: number) {
    const qb = this.roomRepo
      .createQueryBuilder('room')
      .leftJoin('room.floor', 'floor')
      .leftJoin('floor.block', 'block')
      .leftJoin('room.beds', 'bed', 'bed.isDeleted = :bedDeleted', { bedDeleted: false })
      .leftJoin(
        'bed.allocations',
        'alloc',
        'alloc.isActive = :allocActive AND alloc.isDeleted = :allocDeleted',
        { allocActive: true, allocDeleted: false }
      )
      .select('block.hostelId', 'hostelId')
      .addSelect('COUNT(DISTINCT room.roomId)', 'totalRooms')
      .addSelect(
        'COUNT(DISTINCT CASE WHEN bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)',
        'usableBeds'
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN alloc.allocationId IS NOT NULL AND bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)',
        'occupiedBeds'
      )
      .where('room.isDeleted = :roomDeleted', { roomDeleted: false })
      .groupBy('block.hostelId');

    if (hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId });
    }

    const raw = await qb.getRawMany();
    const map = new Map<number, { totalRooms: number; totalCapacity: number; occupiedBeds: number; availableBeds: number }>();
    for (const r of raw) {
      const hId = Number(r.hostelId);
      const totalRooms = Number(r.totalRooms) || 0;
      const totalCapacity = Number(r.usableBeds) || 0;
      const occupiedBeds = Number(r.occupiedBeds) || 0;
      map.set(hId, {
        totalRooms,
        totalCapacity,
        occupiedBeds,
        availableBeds: Math.max(0, totalCapacity - occupiedBeds),
      });
    }
    return map;
  }

  async getPublicHostels() {
    const hostels = await this.hostelRepo.find({
      where: { isActive: true, isDeleted: false },
      relations: ['images', 'amenities', 'reviews'],
      order: { name: 'ASC' },
    });

    const occMap = await this.getLiveOccupancyByHostel();

    return hostels.map((h) => {
      let rating = 4.3;
      if (h.reviews && h.reviews.length > 0) {
        const sum = h.reviews.reduce((acc, r) => acc + r.overallRating, 0);
        rating = Math.round((sum / h.reviews.length) * 10) / 10;
      }

      let mainImg = h.images && h.images.find((i) => i.isPrimary)?.imageUrl;
      if (!mainImg && h.images && h.images.length > 0) {
        mainImg = h.images[0].imageUrl;
      }
      if (!mainImg) {
        mainImg =
          h.gender === 'Female'
            ? 'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1200&q=80'
            : 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80';
      }

      const occ = occMap.get(h.hostelId) || {
        totalRooms: 0,
        totalCapacity: 0,
        occupiedBeds: 0,
        availableBeds: 0,
      };

      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        location: h.address || 'Main Campus, Jamshoro',
        mainImageUrl: mainImg,
        totalRooms: occ.totalRooms,
        totalCapacity: occ.totalCapacity,
        occupiedBeds: occ.occupiedBeds,
        availableBeds: occ.availableBeds,
        rating,
        keyAmenities: h.amenities ? h.amenities.map((a) => a.amenityName).slice(0, 5) : [],
      };
    });
  }

  async getPublicHostelById(id: number) {
    const hostel = await this.hostelRepo.findOne({
      where: { hostelId: id, isActive: true, isDeleted: false },
      relations: ['images', 'amenities', 'reviews', 'eligibilityRules'],
    });

    if (!hostel) {
      throw { status: 404, message: 'Hostel not found.' };
    }

    const [occMap, settings] = await Promise.all([
      this.getLiveOccupancyByHostel(id),
      this.settingsRepo.findOne({ where: {} }),
    ]);

    const occ = occMap.get(hostel.hostelId) || {
      totalRooms: 0,
      totalCapacity: 0,
      occupiedBeds: 0,
      availableBeds: 0,
    };

    let rating = 4.3;
    if (hostel.reviews && hostel.reviews.length > 0) {
      const sum = hostel.reviews.reduce((acc, r) => acc + r.overallRating, 0);
      rating = Math.round((sum / hostel.reviews.length) * 10) / 10;
    }

    const images = hostel.images ? hostel.images.map((i) => i.imageUrl) : [];
    if (images.length === 0) {
      images.push(
        hostel.gender === 'Female'
          ? 'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1200&q=80'
          : 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80'
      );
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
      warden: hostel.warden || 'Prof. Dr. Provost Office',
      wardenPhone: hostel.wardenPhone || '+92 300 0000000',
      totalRooms: occ.totalRooms,
      totalCapacity: occ.totalCapacity,
      occupiedBeds: occ.occupiedBeds,
      availableBeds: occ.availableBeds,
      rating,
      reviewCount: hostel.reviews ? hostel.reviews.length : 12,
      isAllocationOpen: settings ? settings.allocationOpen : true,
      images,
      amenities: hostel.amenities ? hostel.amenities.map((a) => a.amenityName) : [],
      eligibilitySummary: eligibilityList,
    };
  }
}
